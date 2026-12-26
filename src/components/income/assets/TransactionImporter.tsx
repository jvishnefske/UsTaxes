import { ReactElement, useState } from 'react'
import { Button, Grid, useMediaQuery } from '@material-ui/core'
import { useDispatch } from 'ustaxes/redux'
import * as actions from 'ustaxes/redux/actions'
import { preflightCsv, preflightCsvAll } from 'ustaxes/data/csvImport'
import {
  parseTransactionRow,
  transactionFields
} from 'ustaxes/data/transactionImport'
import { LoadRaw } from 'ustaxes/redux/fs/Load'
import DataTable, { TableColumn } from 'react-data-table-component'
import { Alert } from '@material-ui/lab'
import {
  Portfolio,
  Position,
  processTransactions,
  Transaction,
  TransactionError
} from 'ustaxes/data/transactions'
import { Either, EitherMethods, pure, pureLeft, run } from 'ustaxes/core/util'
import { Asset } from 'ustaxes/core/data'
import ConfigurableDataTable, { ColumnDef } from './ConfigurableDataTable'

interface PortfolioTableProps {
  portfolio: Portfolio
}

export const PortfolioTable = ({
  portfolio
}: PortfolioTableProps): ReactElement => {
  const prefersDarkMode = useMediaQuery('(prefers-color-scheme: dark)')

  const columns: TableColumn<Position>[] = [
    {
      name: 'Asset Name',
      selector: (p) => p.security.name
    },
    {
      name: 'Open Date',
      selector: (p) => p.openDate
    },
    {
      name: 'Quantity',
      selector: (p) => p.quantity
    },
    {
      name: 'Price per unit',
      selector: (p) => p.price
    },
    {
      name: 'Basis',
      selector: (p) => p.price * p.quantity
    },
    {
      name: 'Close Date',
      selector: (p) => p.closeDate ?? ''
    },
    {
      name: 'Close Fee',
      selector: (p) => (p.closeDate === undefined ? '' : p.closeFee ?? 0)
    },
    {
      name: 'Proceeds',
      selector: (p) =>
        p.closePrice !== undefined ? p.quantity * p.closePrice : ''
    },
    {
      name: 'Gain or Loss',
      selector: (p) =>
        p.closePrice !== undefined ? (p.closePrice - p.price) * p.quantity : ''
    }
  ]

  return (
    <DataTable
      columns={columns}
      data={portfolio.positions}
      theme={prefersDarkMode ? 'dark' : 'normal'}
    />
  )
}

const field = (name: string, required = true): ColumnDef => ({ name, required })

// The fields that must be set by the user after importing a CSV file
const fields: ColumnDef[] = [
  field(transactionFields.assetName),
  field(transactionFields.date),
  field(transactionFields.side),
  field(transactionFields.price),
  field(transactionFields.quantity),
  field(transactionFields.fee, false)
]

export const TransactionImporter = (): ReactElement => {
  const [preflightTransactions, setPreflightTransactions] = useState<
    string[][]
  >([])

  // FieldAssignements will be an array of column indices in the imported CSV
  // to the string name of the field we want to assign to that column.
  const [fieldAssignments, setFieldAssignments] = useState<
    (string | undefined)[]
  >([])

  const [dropFirstNRows, setDropFirstNRows] = useState<number>(0)
  const [rawContents, setRawContents] = useState<string>('')
  const [portfolio, setPortfolio] = useState<Portfolio>({ positions: [] })
  const [portfolioError, setPortfolioError] = useState<
    TransactionError | undefined
  >(undefined)

  const dispatch = useDispatch()

  const ready = () =>
    fields.every(
      (f) =>
        !f.required || fieldAssignments.filter((a) => a === f.name).length === 1
    )

  const assignField = (colIndex: number, field: string | undefined) => {
    const newFieldAssignments = [...fieldAssignments]
    while (newFieldAssignments.length <= colIndex) {
      newFieldAssignments.push(undefined)
    }
    newFieldAssignments[colIndex] = field
    setFieldAssignments(newFieldAssignments)
  }

  const onHandle = (contents: string): void => {
    setRawContents(contents)
    run(preflightCsv(contents)).fold(
      (e) => console.error("Couldn't parse CSV", e),
      setPreflightTransactions
    )
  }

  const parseRow = (row: string[]): Either<string[], Transaction> =>
    parseTransactionRow(row, fieldAssignments)

  const addToPortfolio = () =>
    run(preflightCsvAll(rawContents)).fold(
      (csvReadErrors) => {
        setPortfolioError({
          messages: ['Could not parse CSV', csvReadErrors[0].message],
          errorIndex: csvReadErrors[0].row ?? 0
        })
      },
      (rows) => {
        const accumulatedErrors = rows.reduce((acc, row, idx) => {
          // Skip configured header rows
          if (idx < dropFirstNRows) {
            return acc
          }
          return run(parseRow(row)).fold(
            (e) =>
              acc.fold(
                (errors) =>
                  pureLeft(errors.concat({ errorIndex: idx, messages: e })),
                () =>
                  pureLeft([
                    {
                      errorIndex: idx,
                      messages: e
                    }
                  ])
              ),
            (res) => acc.map((ts) => ts.concat(res))
          )
        }, pure<TransactionError[], Transaction[]>([]))

        const processedTransactions: EitherMethods<
          TransactionError[],
          Portfolio
        > = accumulatedErrors.chain((transactions) =>
          run(processTransactions(portfolio, transactions))
            .mapLeft((e) => [
              {
                ...e,
                messages: [
                  'This usually means you have sell transactions in excess of securities you hold at the time of sale. Either these are short sales, which are not yet supported here, or buy transactions that predate these sales are missing. If this is the case, add the required positions as BUY transactions at the beginning of this CSV file and try again.'
                ]
              }
            ])
            .value()
        )

        processedTransactions.fold(
          (errors) => {
            setPortfolioError(errors[0])
          },
          (portfolio) => {
            setPortfolioError(undefined)
            setPortfolio(portfolio)
          }
        )
      }
    )

  const readyButton = (() => {
    if (ready() && portfolio.positions.length === 0) {
      return (
        <Grid item>
          <Button variant="contained" color="primary" onClick={addToPortfolio}>
            Build Portfolio
          </Button>
        </Grid>
      )
    }
  })()

  const importable = () =>
    portfolio.positions.length > 0 && portfolioError === undefined

  const resetPortfolioBuildingState = () => {
    setPortfolio({ positions: [] })
    setRawContents('')
    setDropFirstNRows(0)
    setFieldAssignments([])
    setPreflightTransactions([])
    setPortfolioError(undefined)
  }

  const addAssets = () => {
    const assets: Asset[] = portfolio.positions.map((position) => ({
      name: position.security.name,
      openDate: new Date(position.openDate),
      openPrice: position.price,
      positionType: 'Security',
      quantity: position.quantity,
      openFee: position.openFee,
      closeFee: position.closeFee,
      closeDate:
        position.closeDate !== undefined
          ? new Date(position.closeDate)
          : undefined,
      closePrice: position.closePrice
    }))

    dispatch(actions.addAssets(assets))
    resetPortfolioBuildingState()
  }

  const addAssetsButton = (() => {
    if (importable()) {
      return (
        <Grid item>
          <Button variant="contained" color="primary" onClick={addAssets}>
            Add Sales and Assets
          </Button>
        </Grid>
      )
    }
  })()

  const resetButton = (() => {
    if (
      preflightTransactions.length > 0 ||
      portfolioError !== undefined ||
      portfolio.positions.length > 0
    ) {
      return (
        <Grid item>
          <Button
            variant="contained"
            color="secondary"
            onClick={resetPortfolioBuildingState}
          >
            Reset
          </Button>
        </Grid>
      )
    }
  })()

  return (
    <Grid container spacing={2}>
      <Grid item xs={12}>
        <LoadRaw
          variant="contained"
          color="primary"
          handleData={(contents: string) => onHandle(contents)}
        >
          Load CSV File
        </LoadRaw>
      </Grid>

      {(() => {
        if (preflightTransactions.length > 0) {
          return (
            <>
              <Grid item xs={12}>
                <h3>Import Transactions</h3>
              </Grid>
              <Grid item xs={12}>
                <ConfigurableDataTable
                  fieldAssignments={fieldAssignments}
                  assignField={assignField}
                  fields={fields}
                  rows={preflightTransactions}
                  updateDropFirstNRows={(num) => setDropFirstNRows(num)}
                  dropFirstNRows={dropFirstNRows}
                />
              </Grid>
              <Grid container spacing={2} direction="row">
                {readyButton}
                {resetButton}
                {addAssetsButton}
              </Grid>
            </>
          )
        }
      })()}
      {(() => {
        if (portfolioError) {
          const { errorTransaction, previousPortfolio } = portfolioError

          const errorTransactionMessage = (() => {
            if (errorTransaction !== undefined) {
              const {
                side,
                security: { name },
                quantity,
                price,
                date
              } = errorTransaction

              return (
                <>
                  <h4>Erroneous transaction</h4>
                  <div>
                    <ul>
                      <li>Line {portfolioError.errorIndex + 1}</li>
                      <li>Date: {date}</li>
                      <li>{`${side} ${name} ${quantity}@${price}`}</li>
                    </ul>
                  </div>
                </>
              )
            }
          })()

          const prevPortfolioMessage = (() => {
            if (previousPortfolio !== undefined) {
              return (
                <>
                  <h4>Portfolio before erroneous transaction</h4>
                  <PortfolioTable
                    portfolio={previousPortfolio}
                  ></PortfolioTable>
                </>
              )
            }
          })()

          return (
            <Grid item xs={12}>
              <Alert severity="error">
                <h3>Transaction List Import Failed</h3>
                {errorTransactionMessage}
                {portfolioError.messages.map((message, i) => (
                  <p key={i}>{message}</p>
                ))}
              </Alert>
              {prevPortfolioMessage}
            </Grid>
          )
        }
      })()}
      {(() => {
        if (portfolio.positions.length > 0) {
          return (
            <Grid item xs={12}>
              <h3>Portfolio</h3>
              <PortfolioTable portfolio={portfolio} />
            </Grid>
          )
        }
      })()}
    </Grid>
  )
}
