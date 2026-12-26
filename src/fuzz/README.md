# Fuzz targets

UsTaxes reads files a user picks: saved data files (User Settings > Load
data) and brokerage CSV files (Income > Assets > import). These targets feed
those parsers generated and damaged input with
[fast-check](https://github.com/dubzzz/fast-check) and check what comes out,
not just that nothing throws.

| Target                           | Parser                                   | Checks                                                                                                                        |
| -------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `stateFile.fuzz.test.ts`         | `parseStateFile` (`src/redux/fs`)        | any text gives data or reasons, never an exception; loaded data saves and loads back unchanged; saved data loads back exactly |
| `csvImport.fuzz.test.ts`         | `preflightCsvAll` (`src/data/csvImport`) | any text gives rows or parse errors; a table written as CSV reads back the same                                               |
| `transactionImport.fuzz.test.ts` | `parseTransactionRow` (`src/data`)       | any row and column choice gives a well-formed transaction or messages; well-formed values come back unchanged                 |

Seed inputs live in `corpus/<target>/` and are tried first on every run.

## Running

The normal test run (`npm test`) runs each property for a fixed 200 cases.
To fuzz for a time budget instead:

```sh
FUZZ_SECONDS=60 npm run fuzz        # every target, 60 s per property

# one target (after `npm run fuzz` or `npm test` has generated the validators)
FUZZ_SECONDS=600 npx craco test --watchAll=false src/fuzz/stateFile
FUZZ_SEED=1234 npx craco test --watchAll=false src/fuzz/csvImport  # replay a seed
```

A failure prints the seed and the shrunk counterexample. Fix the parser, then
add the counterexample as a regular unit test (or a corpus file).

## CI

`.github/workflows/fuzz.yml` runs each target for 60 s per property on pull
requests and pushes to master, 600 s per property daily, and on demand with a
chosen budget. The log of a failing run is kept as a workflow artifact.
