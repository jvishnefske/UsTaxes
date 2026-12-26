import * as fc from 'fast-check'
import * as arbitraries from 'ustaxes/core/tests/arbitraries'
import { isLeft, isRight, right } from 'ustaxes/core/util'
import { stateToString } from 'ustaxes/redux/fs'
import { parseStateFile } from 'ustaxes/redux/fs/parseStateFile'
import { corpus, fuzzParameters, fuzzTimeout } from './fuzzConfig'

/**
 * Fuzz target: loading a saved data file ("Load data" in User Settings).
 * The file is whatever the user picks, so the loader must turn any text into
 * either tax data or a list of reasons, and data it loads must survive being
 * saved and loaded again.
 */

const seeds = corpus('stateFile')

// Replaces the value at a pseudo-random path inside a JSON value with
// another JSON value: the kind of damage a hand-edited file gets.
const mutate = (
  value: unknown,
  steps: number[],
  replacement: unknown
): unknown => {
  if (steps.length === 0) {
    return replacement
  }
  const [step, ...rest] = steps
  if (Array.isArray(value)) {
    const items: unknown[] = value
    if (items.length === 0) {
      return replacement
    }
    const i = step % items.length
    return items.map((v, j) => (j === i ? mutate(v, rest, replacement) : v))
  }
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value)
    if (entries.length === 0) {
      return replacement
    }
    const i = step % entries.length
    return Object.fromEntries(
      entries.map(([k, v], j) => [
        k,
        j === i ? mutate(v, rest, replacement) : v
      ])
    )
  }
  return replacement
}

const savedFile: fc.Arbitrary<string> = arbitraries.yearsTaxesState.map(
  (state) => stateToString(state)
)

const damagedFile: fc.Arbitrary<string> = fc
  .tuple(
    fc.oneof(savedFile, fc.constantFrom(...seeds)),
    fc.array(fc.nat(), { maxLength: 8 }),
    fc.jsonObject(3)
  )
  .map(([file, steps, replacement]) =>
    JSON.stringify(mutate(JSON.parse(file), steps, replacement))
  )

const anyText: fc.Arbitrary<string> = fc.oneof(
  fc.fullUnicodeString(),
  fc.json(),
  damagedFile,
  savedFile.chain((file) =>
    fc.nat(file.length).map((cut) => file.slice(0, cut))
  )
)

describe('fuzz: saved data file', () => {
  it(
    'turns any text into tax data or reasons, never an exception',
    () => {
      fc.assert(
        fc.property(anyText, (file) => {
          const result = parseStateFile(file)
          if (isLeft(result)) {
            expect(result.left.length).toBeGreaterThan(0)
            result.left.forEach((message) =>
              expect(typeof message).toBe('string')
            )
          } else {
            // Whatever loads must save and load back to the same data.
            expect(parseStateFile(stateToString(result.right))).toEqual(result)
          }
        }),
        fuzzParameters(seeds.map((s): [string] => [s]))
      )
    },
    fuzzTimeout()
  )

  it(
    'loads back exactly the data it saved',
    () => {
      fc.assert(
        fc.property(arbitraries.yearsTaxesState, (state) => {
          const result = parseStateFile(stateToString(state))
          expect(isRight(result)).toBe(true)
          expect(result).toEqual(right(state))
        }),
        fuzzParameters()
      )
    },
    fuzzTimeout()
  )

  it('loads every seed file in the corpus', () => {
    const refused = seeds.filter((file) => isLeft(parseStateFile(file)))
    expect(refused).toEqual([])
  })
})
