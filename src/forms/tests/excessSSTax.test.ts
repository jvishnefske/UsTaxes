import { IncomeW2, PersonRole } from 'ustaxes/core/data'
import {
  claimableExcessSSTax,
  SocialSecurityLimits
} from 'ustaxes/forms/excessSSTax'
import { fica as fica2020 } from 'ustaxes/forms/Y2020/data/federal'
import { fica as fica2021 } from 'ustaxes/forms/Y2021/data/federal'
import { fica as fica2022 } from 'ustaxes/forms/Y2022/data/federal'
import { fica as fica2023 } from 'ustaxes/forms/Y2023/data/federal'
import { fica as fica2024 } from 'ustaxes/forms/Y2024/data/federal'

const w2 = (
  personRole: PersonRole.PRIMARY | PersonRole.SPOUSE,
  ssWages: number,
  ssWithholding: number
): IncomeW2 => ({
  employer: { EIN: '111111111', employerName: 'employer' },
  personRole,
  occupation: 'occupation',
  state: 'AL',
  income: ssWages,
  medicareIncome: ssWages,
  fedWithholding: 0,
  ssWages,
  ssWithholding,
  medicareWithholding: 0,
  stateWages: ssWages,
  stateWithholding: 0
})

describe.each<[string, SocialSecurityLimits]>([
  ['2020', fica2020],
  ['2021', fica2021],
  ['2022', fica2022],
  ['2023', fica2023],
  ['2024', fica2024]
])('excess social security tax withheld, %s', (_year, limits) => {
  const { PRIMARY, SPOUSE } = PersonRole
  const base = limits.maxIncomeSSTaxApplies
  const max = limits.maxSSTax

  it('refunds what two employers withheld beyond the max', () => {
    const w2s = [w2(PRIMARY, base, max), w2(PRIMARY, 20000, 1000)]
    expect(claimableExcessSSTax(w2s, limits)).toBeCloseTo(1000)
  })

  it('figures each person on their own', () => {
    const w2s = [
      w2(PRIMARY, base, max),
      w2(SPOUSE, base, max),
      w2(SPOUSE, 20000, 1000)
    ]
    expect(claimableExcessSSTax(w2s, limits)).toBeCloseTo(1000)
  })

  // Found by the fica property tests: two employers withheld more than the
  // max in total, but on wages under the wage base. That is the employers'
  // error to refund, not a Schedule 3 credit.
  it('does not refund over-withholding on wages under the wage base', () => {
    const w2s = [w2(PRIMARY, 0, max - 1), w2(PRIMARY, 0, 1000)]
    expect(claimableExcessSSTax(w2s, limits)).toEqual(0)
  })

  it('does not refund what one employer withheld beyond the max', () => {
    const w2s = [w2(PRIMARY, base, max + 1000), w2(PRIMARY, 20000, 1000)]
    expect(claimableExcessSSTax(w2s, limits)).toEqual(0)
  })

  it('refunds nothing when withholding is exactly the max', () => {
    const w2s = [w2(PRIMARY, base, max - 100), w2(PRIMARY, 20000, 100)]
    expect(claimableExcessSSTax(w2s, limits)).toEqual(0)
  })
})
