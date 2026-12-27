import { ValidateFunction } from 'ajv'
import isPlainObject from 'lodash/isPlainObject'
import { Information, TaxYear, TaxYears } from 'ustaxes/core/data'
import * as validators from 'ustaxes/core/data/validate'
import { Either, enumKeys, left, right } from 'ustaxes/core/util'
import { blankYearTaxesState, YearsTaxesState } from '..'
import { migrateAgeAndBlindness, migrateEachYear } from '../migration'
import { blankState } from '../reducer'
import {
  dateKey,
  deserializeTransform,
  serializeTransform,
  USTState
} from '../store'

/**
 * Reads a file that "Save data to file" wrote (by this or an older version)
 * and returns the tax data in it, or the reasons it can't be loaded.
 * It never throws: a file a user picks may hold anything.
 */

type JsonRecord = Record<string, unknown>

const isRecord = (x: unknown): x is JsonRecord => isPlainObject(x)

const taxYears: TaxYear[] = enumKeys(TaxYears)

const isValidDateString = (x: unknown): boolean =>
  typeof x === 'string' && !Number.isNaN(new Date(x).getTime())

// Every value under a date key is turned into a Date on load, and back into
// an ISO string on save, so each one has to be a string that parses as a date.
const invalidDates = (value: unknown, path: string): string[] => {
  if (Array.isArray(value)) {
    return value.flatMap((v, i) => invalidDates(v, `${path}/${i}`))
  }
  if (isRecord(value)) {
    return Object.entries(value).flatMap(([k, v]) => {
      const p = `${path}/${k}`
      if (dateKey.test(k)) {
        return isValidDateString(v) ? [] : [`${p}: must be a date`]
      }
      return invalidDates(v, p)
    })
  }
  return []
}

const expectRecord = (x: unknown, path: string): string[] =>
  x === undefined || isRecord(x) ? [] : [`${path}: must be an object`]

const expectRecords = (x: unknown, path: string): string[] => {
  if (x === undefined) {
    return []
  }
  if (!Array.isArray(x)) {
    return [`${path}: must be a list`]
  }
  return x.flatMap((v, i) => expectRecord(v, `${path}/${i}`))
}

// Files saved before dates of birth existed give a dependent's birth year
// instead; the migration turns it into January 1st of that year, so it has to
// be a year a date can hold.
const birthYearErrors = (qualifyingInfo: unknown, path: string): string[] => {
  if (!isRecord(qualifyingInfo) || !('birthYear' in qualifyingInfo)) {
    return []
  }
  const year = qualifyingInfo.birthYear
  return typeof year === 'number' &&
    Number.isInteger(year) &&
    year >= 1 &&
    year <= 9999
    ? []
    : [`${path}/birthYear: must be a year from 1 to 9999`]
}

const dependentErrors = (dependents: unknown, path: string): string[] => {
  if (!Array.isArray(dependents)) {
    return expectRecords(dependents, path)
  }
  const items: unknown[] = dependents
  return items.flatMap((d, i) =>
    isRecord(d)
      ? [
          ...expectRecord(d.qualifyingInfo, `${path}/${i}/qualifyingInfo`),
          ...birthYearErrors(d.qualifyingInfo, `${path}/${i}/qualifyingInfo`)
        ]
      : [`${path}/${i}: must be an object`]
  )
}

const taxPayerErrors = (taxPayer: unknown, path: string): string[] => {
  if (!isRecord(taxPayer)) {
    return expectRecord(taxPayer, path)
  }
  return [
    ...expectRecord(taxPayer.primaryPerson, `${path}/primaryPerson`),
    ...expectRecord(taxPayer.spouse, `${path}/spouse`),
    ...dependentErrors(taxPayer.dependents, `${path}/dependents`)
  ]
}

// The migrations walk these parts of each year, so they have to have the
// right shape before the migrations run. Everything else is checked against
// the schema afterwards.
const yearShapeErrors = (year: unknown, path: string): string[] => {
  if (!isRecord(year)) {
    return [`${path}: must be an object`]
  }
  return [
    ...expectRecords(year.w2s, `${path}/w2s`),
    ...expectRecords(year.scheduleK1Form1065s, `${path}/scheduleK1Form1065s`),
    ...taxPayerErrors(year.taxPayer, `${path}/taxPayer`)
  ]
}

const withDefaults = (year: unknown): JsonRecord => {
  const given = isRecord(year) ? year : {}
  const taxPayer = isRecord(given.taxPayer) ? given.taxPayer : {}
  return {
    ...blankState,
    ...given,
    taxPayer: {
      dependents: [],
      ...taxPayer
    }
  }
}

const schemaErrors = <A>(
  validate: ValidateFunction<A>,
  data: unknown,
  path: string
): string[] => {
  if (validate(data)) {
    return []
  }
  return (validate.errors ?? []).map(
    (e) => `${path}${e.instancePath}: ${e.message ?? 'is not valid'}`
  )
}

export const parseStateFile = (
  contents: string
): Either<string[], YearsTaxesState> => {
  let json: unknown
  try {
    json = JSON.parse(contents)
  } catch (e) {
    const reason = e instanceof Error ? e.message : 'it could not be read'
    return left([`The file is not valid JSON: ${reason}`])
  }

  if (!isRecord(json)) {
    return left(['The file must hold a JSON object'])
  }
  const root: JsonRecord = json

  const shapeErrors = [
    ...taxYears.flatMap((year) =>
      root[year] === undefined ? [] : yearShapeErrors(root[year], `/${year}`)
    ),
    ...expectRecords(root.assets, '/assets'),
    ...invalidDates(root, '')
  ]
  if (shapeErrors.length > 0) {
    return left(shapeErrors)
  }

  const filled: JsonRecord = {
    ...root,
    ...Object.fromEntries(
      taxYears.map((year) => [year, withDefaults(root[year])])
    ),
    assets: root.assets ?? []
  }

  /* eslint-disable @typescript-eslint/no-unsafe-assignment */
  const deserialized: USTState = deserializeTransform(filled)
  const migrated: USTState = migrateAgeAndBlindness(
    migrateEachYear(deserialized)
  )
  const serialized = serializeTransform(migrated)
  /* eslint-enable @typescript-eslint/no-unsafe-assignment */

  // Files saved before the year picker existed have no activeYear.
  const activeYear = (migrated as Partial<YearsTaxesState>).activeYear

  const errors = [
    ...taxYears.flatMap((year) =>
      schemaErrors(
        validators.information,
        (serialized as JsonRecord)[year],
        `/${year}`
      )
    ),
    ...migrated.assets.flatMap((_asset, i) =>
      schemaErrors(
        validators.assetString,
        (serialized as { assets: unknown[] }).assets[i],
        `/assets/${i}`
      )
    ),
    ...(activeYear === undefined
      ? []
      : schemaErrors(validators.taxYear, activeYear, '/activeYear'))
  ]
  if (errors.length > 0) {
    return left(errors)
  }

  const years = Object.fromEntries(
    taxYears.map((year): [TaxYear, Information] => [year, migrated[year]])
  ) as { [K in TaxYear]: Information }

  return right({
    ...years,
    assets: migrated.assets,
    activeYear: activeYear ?? blankYearTaxesState.activeYear
  })
}
