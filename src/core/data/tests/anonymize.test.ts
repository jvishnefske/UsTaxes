import * as fc from 'fast-check'
import * as arbitraries from 'ustaxes/core/arbitraries'
import anonymize, { anonymizeInformation } from 'ustaxes/core/data/anonymize'
import { Information, TaxYears } from 'ustaxes/core/data'
import { enumKeys } from 'ustaxes/core/util'
import { blankYearTaxesState } from 'ustaxes/redux/data'
import { YearsTaxesState } from 'ustaxes/redux'

const expectAnonymous = (info: Information, original: Information): void => {
  const { taxPayer } = info
  expect(taxPayer.contactEmail).toBe(
    original.taxPayer.contactEmail === undefined ? undefined : 'a@b.com'
  )
  if (original.taxPayer.primaryPerson !== undefined) {
    expect(taxPayer.primaryPerson?.ssid).toMatch(/^10000000\d$/)
    expect(taxPayer.primaryPerson?.firstName).toBe(
      `${original.taxPayer.primaryPerson.role}first`
    )
    expect(taxPayer.primaryPerson?.address.address).toBe('home address')
    expect(taxPayer.primaryPerson?.address.city).toBe('home city')
  }
  const spouse = original.taxPayer.spouse
  if (spouse !== undefined) {
    expect(taxPayer.spouse?.ssid).toMatch(/^10000000\d$/)
    expect(taxPayer.spouse?.lastName).toBe(`${spouse.role}last`)
  }
  taxPayer.dependents.forEach((d, idx) =>
    expect(d.ssid).toBe(`${200000000 + idx}`)
  )
  if (original.refund !== undefined) {
    expect(info.refund?.accountNumber).toBe('123456789')
    expect(info.refund?.routingNumber).toBe('123456789')
  }
  info.w2s.forEach((w2, idx) => {
    if (original.w2s[idx].employer !== undefined) {
      expect(w2.employer?.EIN).toBe('999999999')
    }
    // Amounts are kept so the anonymized data still reproduces the return.
    expect(w2.income).toBe(original.w2s[idx].income)
  })
  info.realEstate.forEach((p) =>
    expect(p.address.address).toBe('property address')
  )
  info.scheduleK1Form1065s.forEach((k1) =>
    expect(k1.partnershipEin).toBe('888888888')
  )
}

describe('anonymize', () => {
  it('replaces identifying fields and keeps the amounts', () => {
    fc.assert(
      fc.property(arbitraries.forYear(2023).information(), (info) => {
        expectAnonymous(anonymizeInformation(info), info)
      }),
      { numRuns: 30 }
    )
  })

  it('anonymizes every tax year, including the latest', () => {
    fc.assert(
      fc.property(
        arbitraries.forYear(2022).information(),
        arbitraries.forYear(2024).information(),
        (y2022, y2024) => {
          const state: YearsTaxesState = {
            ...blankYearTaxesState,
            Y2022: y2022,
            Y2024: y2024,
            activeYear: 'Y2024'
          }
          const out = anonymize(state)
          expect(enumKeys(TaxYears).every((y) => y in out)).toBe(true)
          expectAnonymous(out.Y2022, y2022)
          expectAnonymous(out.Y2024, y2024)
          expect(out.activeYear).toBe('Y2024')
          expect(out.assets).toBe(state.assets)
        }
      ),
      { numRuns: 20 }
    )
  })
})
