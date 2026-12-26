import { Either, left, right } from 'ustaxes/core/util'
import { Side, Transaction } from './transactions'

/**
 * Turns one row of a user's brokerage CSV into a transaction. `assignments`
 * names the field each column holds (see `transactionFields`). Every problem
 * with the row comes back as a message; this never throws, whatever the file
 * holds.
 */

export const transactionFields = {
  assetName: 'Asset Name',
  date: 'Transaction date',
  side: 'Buy or Sell',
  price: 'Price per unit',
  quantity: 'Quantity',
  fee: 'Fee / commissions'
} as const

// Plain decimal numbers, optionally signed or in exponent form: "12", "-0.5",
// ".25", "1e3". Anything else (units, currency signs, thousands separators,
// hex, Infinity) is refused rather than half-read the way parseFloat would.
const decimalNumber = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i

export const parseDecimal = (cell: string): number | undefined => {
  const trimmed = cell.trim()
  if (!decimalNumber.test(trimmed)) {
    return undefined
  }
  const v = Number(trimmed)
  return Number.isFinite(v) ? v : undefined
}

const pad = (n: number, width: number): string =>
  n.toString().padStart(width, '0')

const formatDate = (year: number, month: number, day: number): string =>
  `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`

const isoDatePrefix = /^(\d{4})-(\d{2})-(\d{2})/

/**
 * Reads the calendar date at the start of a cell as YYYY-MM-DD. ISO dates
 * ("2018-03-17", "2018-03-17T07:35:58.772Z") keep the date they spell out;
 * other formats the browser understands ("03/17/2018") are read as a local
 * date, so the day never shifts with the time zone.
 */
export const parseTransactionDate = (cell: string): string | undefined => {
  const trimmed = cell.trim()
  const iso = isoDatePrefix.exec(trimmed)
  if (iso !== null) {
    const [year, month, day] = iso.slice(1).map((x) => Number.parseInt(x, 10))
    const d = new Date(Date.UTC(year, month - 1, day))
    const valid =
      d.getUTCFullYear() === year &&
      d.getUTCMonth() === month - 1 &&
      d.getUTCDate() === day
    return valid ? formatDate(year, month, day) : undefined
  }
  if (trimmed === '') {
    return undefined
  }
  const d = new Date(trimmed)
  if (Number.isNaN(d.getTime())) {
    return undefined
  }
  const year = d.getFullYear()
  if (year < 1000 || year > 9999) {
    return undefined
  }
  return formatDate(year, d.getMonth() + 1, d.getDate())
}

const parseSide = (cell: string): Side | undefined => {
  const normalized = cell.trim().toLowerCase()
  if (normalized === 'buy') {
    return 'BUY'
  }
  if (normalized === 'sell') {
    return 'SELL'
  }
  return undefined
}

export const parseTransactionRow = (
  row: string[],
  assignments: (string | undefined)[]
): Either<string[], Transaction> => {
  const errors: string[] = []

  const cell = (field: string, required = true): string | undefined => {
    const idx = assignments.indexOf(field)
    if (idx < 0) {
      if (required) {
        errors.push(`No column is set as ${field}`)
      }
      return undefined
    }
    if (idx >= row.length) {
      errors.push(`This row has no value for ${field}`)
      return undefined
    }
    return row[idx]
  }

  const parsed = <A>(
    field: string,
    parse: (s: string) => A | undefined,
    describe: string
  ): A | undefined => {
    const raw = cell(field)
    if (raw === undefined) {
      return undefined
    }
    const v = parse(raw)
    if (v === undefined) {
      errors.push(`Could not parse ${describe} value (${raw})`)
    }
    return v
  }

  const name = cell(transactionFields.assetName)
  const date = parsed(transactionFields.date, parseTransactionDate, 'date')
  const side = parsed(transactionFields.side, parseSide, 'buy or sell')
  const price = parsed(transactionFields.price, parseDecimal, 'price')
  const quantity = parsed(transactionFields.quantity, parseDecimal, 'quantity')
  // The fee column is optional, and a blank fee cell means no fee.
  const feeCell = cell(transactionFields.fee, false)
  const fee =
    feeCell === undefined || feeCell.trim() === ''
      ? undefined
      : parseDecimal(feeCell)
  if (feeCell !== undefined && feeCell.trim() !== '' && fee === undefined) {
    errors.push(`Could not parse fee value (${feeCell})`)
  }

  if (
    errors.length > 0 ||
    name === undefined ||
    date === undefined ||
    side === undefined ||
    price === undefined ||
    quantity === undefined
  ) {
    return left(errors)
  }

  return right({
    security: { name },
    date,
    quantity,
    price,
    side,
    fee
  })
}
