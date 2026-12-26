import { IncomeW2, PersonRole } from 'ustaxes/core/data'

export interface SocialSecurityLimits {
  // Most social security tax one person owes on wages for the year.
  maxSSTax: number
  // The wage base: wages above this owe no social security tax.
  maxIncomeSSTaxApplies: number
}

// Social security wages (W-2 box 3) on the given W-2s.
export const ssWagesTotal = (w2s: IncomeW2[]): number =>
  w2s.reduce((sum, w2) => sum + w2.ssWages, 0)

/**
 * Social security tax withheld beyond the yearly maximum that one person can
 * claim on Schedule 3 (excess social security tax withheld).
 *
 * It arises only when the person's social security wages from more than one
 * employer add up to more than the wage base. Withholding over the maximum
 * by a single employer, or on wages under the wage base, is that employer's
 * error to refund, not a credit on the return.
 */
export const excessSSTaxWithholding = (
  w2s: IncomeW2[],
  role: PersonRole.PRIMARY | PersonRole.SPOUSE,
  limits: SocialSecurityLimits
): number => {
  const own = w2s.filter((w2) => w2.personRole === role)
  const withheld = own.reduce((sum, w2) => sum + w2.ssWithholding, 0)
  const ssWages = ssWagesTotal(own)
  if (
    ssWages <= limits.maxIncomeSSTaxApplies ||
    withheld <= limits.maxSSTax ||
    own.some((w2) => w2.ssWithholding > limits.maxSSTax)
  ) {
    return 0
  }
  return withheld - limits.maxSSTax
}

export const claimableExcessSSTax = (
  w2s: IncomeW2[],
  limits: SocialSecurityLimits
): number =>
  excessSSTaxWithholding(w2s, PersonRole.PRIMARY, limits) +
  excessSSTaxWithholding(w2s, PersonRole.SPOUSE, limits)
