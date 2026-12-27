/**
 * Runs a script's main function, reporting a failure on stderr with exit
 * status 1 so that npm stops the command that ran it.
 */
export const runMain = (main: () => Promise<void>): void => {
  main().catch((error: unknown) => {
    console.error(error)
    process.exit(1)
  })
}
