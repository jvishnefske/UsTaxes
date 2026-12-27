import * as fc from 'fast-check'
import * as arbitraries from 'ustaxes/core/arbitraries'
import fs from 'fs'
import path from 'path'
import { isLeft, run } from 'ustaxes/core/util'
import { stateToString, stringToState } from 'ustaxes/redux/fs'
import { parseStateFile } from 'ustaxes/redux/fs/parseStateFile'
import { blankState } from 'ustaxes/redux/reducer'

describe('FS Recover / Save', () => {
  it('should restore the same data it created', () => {
    fc.assert(
      fc.property(arbitraries.yearsTaxesState, (state) => {
        expect(stringToState(stateToString(state))).toEqual(state)
      })
    )
  })
})

describe('parseStateFile', () => {
  const current = fs.readFileSync(
    path.join(__dirname, '../fuzz/corpus/stateFile/current-format.json'),
    'utf8'
  )
  const old = fs.readFileSync(
    path.join(__dirname, '../fuzz/corpus/stateFile/old-format.json'),
    'utf8'
  )

  it("keeps a dependent's date of birth and blindness", () => {
    const loaded = run(parseStateFile(current)).orThrow()
    const dependent = loaded.Y2023.taxPayer.dependents[0]
    expect(dependent.dateOfBirth).toEqual(new Date('2015-03-02T00:00:00.000Z'))
    expect(loaded.Y2023.taxPayer.dependents).toHaveLength(1)
  })

  it('loads a file saved before the later tax years existed', () => {
    const loaded = run(parseStateFile(old)).orThrow()
    expect(loaded.Y2024).toEqual(blankState)
    const dependent = loaded.Y2021.taxPayer.dependents[0]
    expect(dependent.dateOfBirth).toEqual(new Date(2015, 0, 1))
    expect(dependent.isBlind).toBe(false)
    expect(loaded.Y2021.taxPayer.primaryPerson?.isBlind).toBe(false)
  })

  it.each([
    ['not json', 'The file is not valid JSON'],
    ['null', 'The file must hold a JSON object'],
    ['[]', 'The file must hold a JSON object'],
    ['{"Y2023": 5}', '/Y2023: must be an object'],
    ['{"Y2023": {"w2s": {}}}', '/Y2023/w2s: must be a list'],
    [
      '{"assets": [{"openDate": "soon"}]}',
      '/assets/0/openDate: must be a date'
    ],
    // Found by fuzzing: an old-format birth year that is no year used to load
    // as an invalid date, which then made saving the data throw.
    ...['{}', '"2015"', '2015.5', '0', '1e20'].map((year): [string, string] => [
      `{"Y2021": {"taxPayer": {"dependents": [{"qualifyingInfo": {"birthYear": ${year}}}]}}}`,
      '/Y2021/taxPayer/dependents/0/qualifyingInfo/birthYear: must be a year from 1 to 9999'
    ])
  ])('refuses %s with a reason', (file, reason) => {
    const result = parseStateFile(file)
    expect(isLeft(result) && result.left.join('\n')).toContain(reason)
  })
})
