import {
  parseDecimal,
  parseTransactionDate,
  parseTransactionRow,
  transactionFields as f
} from 'ustaxes/data/transactionImport'
import { isLeft, right } from 'ustaxes/core/util'

const cols = [f.assetName, f.date, f.side, f.price, f.quantity, f.fee]

describe('parseTransactionRow', () => {
  it('reads a row of a brokerage export', () => {
    expect(
      parseTransactionRow(
        ['ABC', '2018-03-17T07:35:58.772Z', 'BUY', '49.9', '23.053', '0'],
        cols
      )
    ).toEqual(
      right({
        security: { name: 'ABC' },
        date: '2018-03-17',
        side: 'BUY',
        price: 49.9,
        quantity: 23.053,
        fee: 0
      })
    )
  })

  it('treats a blank fee as no fee', () => {
    const result = parseTransactionRow(
      ['ABC', '2020-01-02', 'sell', '1', '2', ''],
      cols
    )
    expect(result).toEqual(
      right({
        security: { name: 'ABC' },
        date: '2020-01-02',
        side: 'SELL',
        price: 1,
        quantity: 2,
        fee: undefined
      })
    )
  })

  // Each of these used to throw (RangeError from toISOString on an invalid
  // date, TypeError on a missing cell) and stop the whole import.
  it.each([
    [['ABC', 'not a date', 'BUY', '1', '1', '0']],
    [['ABC', '2021-02-30', 'BUY', '1', '1', '0']],
    [['ABC']],
    [[]]
  ])('reports a bad row instead of throwing: %j', (row) => {
    const result = parseTransactionRow(row, cols)
    expect(isLeft(result) && result.left.length > 0).toBe(true)
  })

  it('reports a bad fee instead of silently dropping the row', () => {
    const result = parseTransactionRow(
      ['ABC', '2020-01-02', 'BUY', '1', '1', 'x'],
      cols
    )
    expect(result).toEqual({
      _tag: 'left',
      left: ['Could not parse fee value (x)']
    })
  })

  it('reports a field that has no column', () => {
    const result = parseTransactionRow(['ABC'], [f.assetName])
    expect(isLeft(result) && result.left).toContain(
      `No column is set as ${f.date}`
    )
  })
})

describe('parseDecimal', () => {
  it.each(['12 USD', '1,000', '0x10', 'Infinity', '1e400', '', ' '])(
    'refuses %j instead of reading part of it',
    (cell) => expect(parseDecimal(cell)).toBeUndefined()
  )

  it.each([
    ['12', 12],
    [' -0.5 ', -0.5],
    ['.25', 0.25],
    ['1e3', 1000]
  ])('reads %j', (cell, value) => expect(parseDecimal(cell)).toEqual(value))
})

describe('parseTransactionDate', () => {
  it('keeps the day an ISO date spells out', () => {
    expect(parseTransactionDate('2018-03-17T23:59:59-08:00')).toEqual(
      '2018-03-17'
    )
  })

  it('reads other formats as a local date', () => {
    expect(parseTransactionDate('03/17/2018')).toEqual('2018-03-17')
  })
})
