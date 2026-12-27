/**
 * @jest-environment node
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import main, {
  checkNpmVersion,
  checkVersion,
  requiredNodeVersion,
  requiredNpmVersion
} from '../../../scripts/env'
import { runMain } from '../../../scripts/cli'

class Exit extends Error {
  constructor(readonly code: string | number | null | undefined) {
    super(`exit ${String(code)}`)
  }
}

const originalVersion = process.version
const originalEnv = { ...process.env }

const setNodeVersion = (version: string): void => {
  Object.defineProperty(process, 'version', {
    value: version,
    configurable: true
  })
}

let errors: string[]

beforeEach(() => {
  errors = []
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    errors.push(args.map(String).join(' '))
  })
  jest
    .spyOn(process, 'exit')
    .mockImplementation((code?: string | number | null) => {
      throw new Exit(code)
    })
})

afterEach(() => {
  jest.restoreAllMocks()
  setNodeVersion(originalVersion)
  process.env = { ...originalEnv }
})

describe('checkVersion', () => {
  it('accepts the required node version and newer ones', () => {
    for (const v of [
      `v${requiredNodeVersion.join('.')}.0`,
      'v16.8.0',
      'v24.1.3'
    ]) {
      setNodeVersion(v)
      expect(() => checkVersion()).not.toThrow()
    }
    expect(errors).toEqual([])
  })

  it('stops on an older node with a boxed message', () => {
    for (const v of ['v16.6.9', 'v14.21.3']) {
      setNodeVersion(v)
      expect(() => checkVersion()).toThrow(new Exit(1))
    }
    const box = errors[0].split('\n')
    expect(box[1]).toMatch(/^\| Required node version not found\. +\|$/)
    expect(box[3]).toContain(`Found:       v16.6.9`)
    // Every line of the box has the same width.
    expect(new Set(box.map((l) => l.length)).size).toBe(1)
  })
})

describe('checkNpmVersion', () => {
  it('reads the version npm reports in its user agent', async () => {
    process.env.npm_config_user_agent = 'npm/10.9.0 node/v20.10.0 linux x64'
    await expect(checkNpmVersion()).resolves.toBeUndefined()
    process.env.npm_config_user_agent = `npm/${requiredNpmVersion.join(
      '.'
    )}.1 node/v20`
    await expect(checkNpmVersion()).resolves.toBeUndefined()
  })

  it('stops on an older npm', async () => {
    process.env.npm_config_user_agent = 'npm/6.14.18 node/v14.21.3'
    await expect(checkNpmVersion()).rejects.toEqual(new Exit(1))
    expect(errors[0]).toContain('Required npm version not found.')
    expect(errors[0]).toContain('Found:       6.14')
  })

  it('skips the check outside npm', async () => {
    delete process.env.npm_config_user_agent
    delete process.env.npm_execpath
    await expect(checkNpmVersion()).resolves.toBeUndefined()
  })

  describe('with only npm_execpath set', () => {
    let dir: string
    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'env-test-'))
      process.env.npm_config_user_agent = 'yarn/1.22.0'
    })
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

    it('asks that npm CLI for its version', async () => {
      const cli = path.join(dir, 'npm-cli.js')
      fs.writeFileSync(cli, "console.log('6.0.0')\n")
      process.env.npm_execpath = cli
      await expect(checkNpmVersion()).rejects.toEqual(new Exit(1))
      expect(errors[0]).toContain('Found:       6.0')
    })

    it('fails when that CLI cannot run', async () => {
      process.env.npm_execpath = path.join(dir, 'missing.js')
      await expect(checkNpmVersion()).rejects.toThrow()
    })
  })
})

describe('main', () => {
  it('checks npm and then node', async () => {
    process.env.npm_config_user_agent = 'npm/10.0.0'
    setNodeVersion('v20.0.0')
    await expect(main()).resolves.toBeUndefined()
    setNodeVersion('v12.0.0')
    await expect(main()).rejects.toEqual(new Exit(1))
  })
})

describe('runMain', () => {
  it('exits with status 1 and the error when main fails', async () => {
    const exit = jest
      .spyOn(process, 'exit')
      .mockImplementation(() => undefined as never)
    runMain(() => Promise.reject(new Error('broken')))
    await new Promise((r) => setTimeout(r, 0))
    expect(errors).toEqual(['Error: broken'])
    expect(exit).toHaveBeenCalledWith(1)
  })

  it('does nothing more when main succeeds', async () => {
    const exit = jest.spyOn(process, 'exit')
    runMain(() => Promise.resolve())
    await new Promise((r) => setTimeout(r, 0))
    expect(exit).not.toHaveBeenCalled()
  })
})
