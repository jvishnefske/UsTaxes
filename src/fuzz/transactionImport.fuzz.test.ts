import * as fc from 'fast-check'
import { preflightCsvAll } from 'ustaxes/data/csvImport'
import {
  parseDecimal,
  parseTransactionDate,
  parseTransactionRow,
  transactionFields
} from 'ustaxes/data/transactionImport'
import { isLeft, right, run } from 'ustaxes/core/util'
import { corpus, fuzzParameters, fuzzTimeout } from './fuzzConfig'

/**
 * Fuzz target: turning rows of a user's brokerage CSV into transactions
 * (Income > Assets > import). Any row and any choice of columns must give
 * either a well-formed transaction or messages, never an exception, and
 * well-formed values must come through unchanged.
 */

const fieldNames = Object.values(transactionFields)

const assignments: fc.Arbitrary<(string | undefined)[]> = fc.array(
  fc.option(fc.constantFrom(...fieldNames), { nil: undefined }),
  { maxLength: 8 }
)

const cellText: fc.Arbitrary<string> = fc.oneof(
  fc.fullUnicodeString(),
  fc.constantFrom(
    'buy',
    ' SELL ',
    '2018-03-17T07:35:58.772Z',
    '2021-02-30',
    '03/17/2018',
    '1e400',
    'Infinity',
    '0x10',
    '12 USD',
    '-.5',
    ''
  ),
  fc.double().map(String),
  fc.date().map((d) => (Number.isNaN(d.getTime()) ? '' : d.toISOString()))
)

const isoDate = /^\d{4}-\d{2}-\d{2}$/

// Finite doubles, with -0 as 0: String(-0) is "0", so -0 can't come back.
const finite: fc.Arbitrary<number> = fc
  .double()
  .filter(Number.isFinite)
  .map((x) => (x === 0 ? 0 : x))

// From the brokerage export in the corpus: product, side, created at, price,
// size and fee columns.
const exportAssignments = [
  undefined,
  undefined,
  transactionFields.assetName,
  transactionFields.side,
  transactionFields.date,
  transactionFields.quantity,
  undefined,
  transactionFields.price,
  transactionFields.fee
]

const seedRows: [string[], (string | undefined)[]][] = corpus('csv').flatMap(
  (file) =>
    run(preflightCsvAll(file)).fold(
      () => [],
      (rows) =>
        rows.map((row): [string[], (string | undefined)[]] => [
          row,
          exportAssignments
        ])
    )
)

describe('fuzz: brokerage CSV rows', () => {
  it(
    'gives a well-formed transaction or messages for any row',
    () => {
      fc.assert(
        fc.property(
          fc.array(cellText, { maxLength: 10 }),
          assignments,
          (row, cols) => {
            const result = parseTransactionRow(row, cols)
            if (isLeft(result)) {
              expect(result.left.length).toBeGreaterThan(0)
              return
            }
            const t = result.right
            expect(t.date).toMatch(isoDate)
            expect(parseTransactionDate(t.date)).toEqual(t.date)
            expect(['BUY', 'SELL']).toContain(t.side)
            expect(Number.isFinite(t.price)).toBe(true)
            expect(Number.isFinite(t.quantity)).toBe(true)
            if (t.fee !== undefined) {
              expect(Number.isFinite(t.fee)).toBe(true)
            }
            expect(row).toContain(t.security.name)
          }
        ),
        fuzzParameters(seedRows)
      )
    },
    fuzzTimeout()
  )

  it(
    'reads well-formed values back unchanged',
    () => {
      const day = fc
        .date({ min: new Date('1900-01-01'), max: new Date('2099-12-31') })
        .map((d) => d.toISOString().slice(0, 10))
      const pad = fc.constantFrom('', ' ', '\t')
      fc.assert(
        fc.property(
          fc.string(),
          day,
          fc.constantFrom('buy', 'Buy', 'SELL', 'sell'),
          finite,
          finite,
          fc.option(finite, { nil: undefined }),
          pad,
          (name, date, side, price, quantity, fee, space) => {
            const row = [
              name,
              `${space}${date}${space}`,
              side,
              `${space}${String(price)}`,
              String(quantity),
              fee === undefined ? '' : String(fee)
            ]
            const cols = [
              transactionFields.assetName,
              transactionFields.date,
              transactionFields.side,
              transactionFields.price,
              transactionFields.quantity,
              transactionFields.fee
            ]
            expect(parseTransactionRow(row, cols)).toEqual(
              right({
                security: { name },
                date,
                side: side.toUpperCase(),
                price,
                quantity,
                fee
              })
            )
          }
        ),
        fuzzParameters()
      )
    },
    fuzzTimeout()
  )

  it(
    'reads back any finite number as written by String()',
    () => {
      fc.assert(
        fc.property(finite, (x) => {
          expect(Object.is(parseDecimal(String(x)), x)).toBe(true)
        }),
        fuzzParameters()
      )
    },
    fuzzTimeout()
  )
})
