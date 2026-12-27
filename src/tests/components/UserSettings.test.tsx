import fs from 'fs'
import path from 'path'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import UserSettings from 'ustaxes/components/UserSettings'
import { createWholeStoreUnpersisted } from 'ustaxes/redux/store'
import { blankYearTaxesState } from 'ustaxes/redux'
import { fsRecover } from 'ustaxes/redux/fs/Actions'
import { renderWithProviders } from 'ustaxes/testUtil'

const savedFile = fs.readFileSync(
  path.join(__dirname, '../../fuzz/corpus/stateFile/current-format.json'),
  'utf8'
)

const setup = () => {
  const store = createWholeStoreUnpersisted(blankYearTaxesState)
  const dispatch = jest.spyOn(store, 'dispatch')
  const { container } = renderWithProviders(
    <Provider store={store}>
      <UserSettings />
    </Provider>
  )
  const input = container.querySelector('input[type="file"]')
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('no file input')
  }
  const upload = (contents: string): void =>
    userEvent.upload(
      input,
      new File([contents], 'ustaxes_save.json', { type: 'application/json' })
    )
  return { dispatch, upload }
}

describe('UserSettings', () => {
  it('loads a valid saved file once', async () => {
    const { dispatch, upload } = setup()
    upload(savedFile)
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(fsRecover(savedFile))
    )
    expect(screen.queryByText('This file could not be loaded:')).toBeNull()

    // After a successful load the button only shows it is done.
    upload(savedFile)
    await new Promise((r) => setTimeout(r, 50))
    expect(dispatch).toHaveBeenCalledTimes(1)
  })

  it('lists why a file cannot be loaded and does not touch the data', async () => {
    const { dispatch, upload } = setup()
    upload('{"Y2023": 1')
    expect(
      await screen.findByText('This file could not be loaded:')
    ).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0)
    expect(dispatch).not.toHaveBeenCalled()
  })
})
