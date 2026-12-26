import { FilingStatus } from 'ustaxes/core/data'
import { amt as amt2022 } from 'ustaxes/forms/Y2022/data/federal'
import { amt as amt2023 } from 'ustaxes/forms/Y2023/data/federal'
import { amt as amt2024 } from 'ustaxes/forms/Y2024/data/federal'

type Exemption = (status: FilingStatus, income: number) => number | undefined

// AMT exemption for married filing separately, from each year's
// Form 6251 instructions: [year, exemption, phase-out threshold].
describe.each<[string, Exemption, number, number]>([
  ['2022', amt2022.excemption, 59050, 539900],
  ['2023', amt2023.excemption, 63250, 578150],
  ['2024', amt2024.excemption, 66650, 609350]
])(
  'AMT exemption, married filing separately, %s',
  (_year, exemption, amount, threshold) => {
    it('allows the full exemption up to the phase-out threshold', () => {
      expect(exemption(FilingStatus.MFS, threshold)).toEqual(amount)
    })

    it('leaves incomes over the threshold to the exemption worksheet', () => {
      expect(exemption(FilingStatus.MFS, threshold + 1)).toBeUndefined()
    })
  }
)
