import { execFile } from 'child_process'

// fs.cp since 16.7
export const requiredNodeVersion = [16, 7]
export const requiredNpmVersion = [7, 0]

const showError = (...errLines: string[]): void => {
  const maxLineLen = 78
  const displayError = errLines.map((err) => {
    if (err.length > maxLineLen) {
      const words = err.split(' ')
      return words
        .reduce(
          (lines, word) => {
            if (lines.length + 1 + word.length > maxLineLen) {
              return [...lines, word]
            } else {
              return [...lines, lines[lines.length - 1] + ' ' + word]
            }
          },
          ['']
        )
        .join('\n')
    }
    return err
  })

  const lineLen = Math.min(
    maxLineLen,
    Math.max(...displayError.map((x) => x.length))
  )

  const line = (msg: string): string => `| ${msg}`.padEnd(lineLen + 2) + ' |'

  const border = `|${Array.from(Array(lineLen + 2))
    .map(() => '-')
    .join('')}|`

  console.error([border, ...displayError.map(line), border].join('\n'))
}

export const checkVersion = (): void => {
  const [M, m] = process.version
    .slice(1) // drop 'v'
    .split('.') // split into major and minor
    .map((x) => Number.parseInt(x, 10))
  const [R, r] = requiredNodeVersion
  if (M < R || (M === R && m < r)) {
    const requiredStr = requiredNodeVersion.join('.')

    showError(
      'Required node version not found.',
      `Required: >= ${requiredStr}`,
      `Found:       ${process.version}`,
      'Consider using nvm: https://nvm.sh'
    )

    process.exit(1)
  }
}

const parseVersion = (version: string): [number, number] => {
  const [major, minor] = version
    .trim()
    .split('.')
    .map((x) => Number.parseInt(x, 10))
  return [major, minor]
}

// npm reports itself in npm_config_user_agent ("npm/10.9.0 node/v20.10.0 ...")
// whenever it runs a package script, so no npm binary needs to be found on
// the PATH. Outside npm, fall back to running the npm CLI that npm_execpath
// names with the absolute path of the current node binary.
const getNpmVersion = (): Promise<[number, number] | undefined> => {
  const userAgent = process.env.npm_config_user_agent ?? ''
  const fromUserAgent = /^npm\/(\d+\.\d+)/.exec(userAgent)
  if (fromUserAgent !== null) {
    return Promise.resolve(parseVersion(fromUserAgent[1]))
  }

  const npmCli = process.env.npm_execpath
  if (npmCli === undefined || npmCli === '') {
    return Promise.resolve(undefined)
  }

  return new Promise((resolve, reject) => {
    execFile(process.execPath, [npmCli, '--version'], (error, stdout) => {
      if (error) {
        reject(error)
      } else {
        resolve(parseVersion(stdout))
      }
    })
  })
}

export const checkNpmVersion = async (): Promise<void> => {
  const version = await getNpmVersion()
  if (version === undefined) {
    // Not started by npm, so there is no npm version to check.
    return
  }
  const [major, minor] = version
  const [R, r] = requiredNpmVersion

  if (major < R || (major === R && minor < r)) {
    const requiredStr = requiredNpmVersion.join('.')

    showError(
      'Required npm version not found.',
      `Required: >= ${requiredStr}`,
      `Found:       ${major}.${minor}`,
      'Consider using nvm: https://nvm.sh'
    )

    process.exit(1)
  }
}

const main = async (): Promise<void> => {
  await checkNpmVersion()
  checkVersion()
}

export default main

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error)
    process.exit(1)
  })
}
