// The store module wires fsReducer into the app; load it first, as the app does,
// so the store -> fs -> FSReducer import cycle resolves in the same order.
import { USTState, createWholeStoreUnpersisted } from 'ustaxes/redux/store'
import fs from 'fs'
import path from 'path'
import log from 'ustaxes/core/log'
import { fsReducer } from 'ustaxes/redux/fs/FSReducer'
import { fsPersist, fsRecover } from 'ustaxes/redux/fs/Actions'
import { blankYearTaxesState } from 'ustaxes/redux/data'

const current = fs.readFileSync(
  path.join(__dirname, '../../../fuzz/corpus/stateFile/current-format.json'),
  'utf8'
)

const state = createWholeStoreUnpersisted(
  blankYearTaxesState
).getState() as USTState
const identity = (s: USTState | undefined): USTState => s ?? state

describe('fsReducer', () => {
  afterEach(() => jest.restoreAllMocks())

  it('replaces the state with a loaded file', () => {
    const reducer = fsReducer('state.json', identity)
    const next = reducer(state, fsRecover(current))
    expect(next).not.toBe(state)
    expect(next.Y2023.taxPayer.dependents).toHaveLength(1)
  })

  it('keeps the current state and logs when the file cannot be loaded', () => {
    const error = jest.spyOn(log, 'error').mockImplementation(() => undefined)
    const reducer = fsReducer('state.json', identity)
    expect(reducer(state, fsRecover('{"not": "a state file"'))).toBe(state)
    expect(error).toHaveBeenCalledWith(
      'Could not load saved data',
      expect.any(Array)
    )
  })

  it('downloads the state as a JSON file on persist', () => {
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.getAttribute('download')).toBe('state.json')
        expect(this.getAttribute('href')).toMatch(
          /^data:text\/json;charset=utf-8,/
        )
      })
    const reducer = fsReducer('state.json', identity)
    expect(reducer(state, fsPersist())).toBe(state)
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('passes other actions through to the wrapped reducer', () => {
    const reducer = fsReducer('state.json', identity)
    expect(reducer(state, { type: 'other' } as never)).toBe(state)
  })
})
