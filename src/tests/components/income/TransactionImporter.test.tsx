import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { TransactionImporter } from 'ustaxes/components/income/assets/TransactionImporter'
import { transactionFields } from 'ustaxes/data/transactionImport'
import { createWholeStoreUnpersisted } from 'ustaxes/redux/store'
import { blankYearTaxesState } from 'ustaxes/redux'
import { renderWithProviders } from 'ustaxes/testUtil'

const columnOrder = [
  transactionFields.assetName,
  transactionFields.date,
  transactionFields.side,
  transactionFields.price,
  transactionFields.quantity,
  transactionFields.fee
]

const setup = () => {
  const store = createWholeStoreUnpersisted(blankYearTaxesState)
  const { container } = renderWithProviders(
    <Provider store={store}>
      <TransactionImporter />
    </Provider>
  )
  const input = container.querySelector('input[type="file"]')
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('no file input')
  }
  const upload = (csv: string): void =>
    userEvent.upload(input, new File([csv], 'trades.csv', { type: 'text/csv' }))
  const assignColumns = async (): Promise<void> => {
    const selects = await screen.findAllByRole('combobox')
    columnOrder.forEach((field, i) =>
      fireEvent.change(selects[i], { target: { value: field } })
    )
  }
  return { store, upload, assignColumns }
}

describe('TransactionImporter', () => {
  afterEach(() => jest.restoreAllMocks())

  it('builds a portfolio from a CSV and adds its assets', async () => {
    const { store, upload, assignColumns } = setup()
    upload('AAPL,2020-01-02,BUY,100,10,1\nAAPL,2021-02-03,SELL,150,4,1\n')
    await assignColumns()

    fireEvent.click(await screen.findByText('Build Portfolio'))
    fireEvent.click(await screen.findByText('Add Sales and Assets'))

    await waitFor(() => expect(store.getState().assets).toHaveLength(2))
    const [sold, held] = store.getState().assets
    expect(sold).toMatchObject({
      name: 'AAPL',
      quantity: 4,
      openPrice: 100,
      closePrice: 150
    })
    expect(held).toMatchObject({
      name: 'AAPL',
      quantity: 6,
      closeDate: undefined
    })
    // Adding the assets resets the importer.
    expect(screen.queryByText('Import Transactions')).toBeNull()
  })

  it('explains a sale of shares that were never bought', async () => {
    const { store, upload, assignColumns } = setup()
    upload('MSFT,2021-02-03,SELL,150,4,0\n')
    await assignColumns()
    fireEvent.click(await screen.findByText('Build Portfolio'))
    expect(
      await screen.findByText(/sell transactions in excess of securities/)
    ).toBeInTheDocument()
    expect(store.getState().assets).toHaveLength(0)

    fireEvent.click(screen.getByText('Reset'))
    expect(screen.queryByText('Import Transactions')).toBeNull()
  })

  it('reports a row that cannot be read', async () => {
    const { upload, assignColumns } = setup()
    upload('AAPL,not a date,BUY,100,10,1\n')
    await assignColumns()
    fireEvent.click(await screen.findByText('Build Portfolio'))
    expect(
      await screen.findByText('Transaction List Import Failed')
    ).toBeInTheDocument()
    expect(
      screen.getByText('Could not parse date value (not a date)')
    ).toBeInTheDocument()
  })

  it('logs and ignores a file that is not CSV', async () => {
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)
    const { upload } = setup()
    upload('a,"b\n')
    await waitFor(() =>
      expect(error).toHaveBeenCalledWith(
        "Couldn't parse CSV",
        expect.any(Array)
      )
    )
    expect(screen.queryByText('Import Transactions')).toBeNull()
  })
})
