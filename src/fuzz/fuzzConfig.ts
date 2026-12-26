import * as fc from 'fast-check'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Shared settings for the fuzz targets in this folder.
 *
 * In the normal test run each target runs a fixed number of cases. With
 * FUZZ_SECONDS set (as the fuzz workflow does), each property keeps
 * generating cases until that many seconds have passed. FUZZ_SEED replays
 * a run that a failure report printed.
 */

const fuzzSeconds = (): number => {
  const seconds = Number(process.env.FUZZ_SECONDS ?? '')
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0
}

const fuzzSeed = (): number | undefined => {
  const seed = Number(process.env.FUZZ_SEED ?? '')
  return Number.isInteger(seed) && process.env.FUZZ_SEED !== undefined
    ? seed
    : undefined
}

export const fuzzParameters = <Ts>(examples: Ts[] = []): fc.Parameters<Ts> => {
  const seconds = fuzzSeconds()
  const seed = fuzzSeed()
  const base: fc.Parameters<Ts> = {
    examples,
    ...(seed === undefined ? {} : { seed })
  }
  if (seconds === 0) {
    return { ...base, numRuns: 200 }
  }
  return {
    ...base,
    numRuns: Number.MAX_SAFE_INTEGER,
    interruptAfterTimeLimit: seconds * 1000,
    markInterruptAsFailure: false
  }
}

// Jest's own timeout for one fuzz property: the time budget plus room for
// shrinking a failure.
export const fuzzTimeout = (): number => (fuzzSeconds() + 120) * 1000

const corpusRoot = path.join(__dirname, 'corpus')

// The checked-in seed inputs for one target, as file contents.
export const corpus = (target: string): string[] => {
  const dir = path.join(corpusRoot, target)
  return fs
    .readdirSync(dir)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => fs.readFileSync(path.join(dir, name), 'utf8'))
}
