import * as fc from 'fast-check'
import { unparse } from 'papaparse'
import { preflightCsvAll } from 'ustaxes/data/csvImport'
import { isLeft, right } from 'ustaxes/core/util'
import { corpus, fuzzParameters, fuzzTimeout } from './fuzzConfig'

/**
 * Fuzz target: reading a CSV file the user picks for import. Any text must
 * give rows or parse errors, never an exception, and a table written as CSV
 * must read back as the same table.
 */

const seeds = corpus('csv').map((s): [string] => [s])

describe('fuzz: CSV import', () => {
  it(
    'gives rows or parse errors for any text',
    () => {
      fc.assert(
        fc.property(fc.fullUnicodeString(), (text) => {
          const result = preflightCsvAll(text)
          if (isLeft(result)) {
            expect(result.left.length).toBeGreaterThan(0)
          } else {
            result.right.forEach((row) => expect(Array.isArray(row)).toBe(true))
          }
        }),
        fuzzParameters(seeds)
      )
    },
    fuzzTimeout()
  )

  it(
    'reads back a table written as CSV',
    () => {
      const cell = fc.oneof(
        fc.fullUnicodeString(),
        fc.constantFrom(',', '"', '""', '\n', '\r\n', ' ', 'a,b', '"quoted"')
      )
      // Empty lines are skipped on import, so a row that is one empty cell
      // can't round-trip.
      const row = fc
        .array(cell, { minLength: 1, maxLength: 6 })
        .filter((r) => !(r.length === 1 && r[0] === ''))
      fc.assert(
        fc.property(fc.array(row, { maxLength: 6 }), (rows) => {
          const text = unparse(rows, { quotes: true, newline: '\r\n' })
          const result = preflightCsvAll(text)
          expect(result).toEqual(right(rows))
        }),
        fuzzParameters()
      )
    },
    fuzzTimeout()
  )
})
