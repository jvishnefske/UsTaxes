/**
 * @jest-environment node
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { PDFDocument } from 'pdf-lib'
import { buildSource, generate, main } from '../../../scripts/formgen'

// A small fillable form like the IRS ones formgen is run on.
const makeForm = async (): Promise<PDFDocument> => {
  const doc = await PDFDocument.create()
  const page = doc.addPage()
  const form = doc.getForm()
  const line = form.createTextField('5a')
  line.addToPage(page)
  const name = form.createTextField('topmostSubform[0].Page1[0].f1_01[0]')
  name.enableRequired()
  name.addToPage(page)
  const box = form.createCheckBox('c1_1')
  box.enableRequired()
  box.addToPage(page)
  return doc
}

describe('formgen', () => {
  let logs: string[]
  beforeEach(() => {
    logs = []
    jest.spyOn(console, 'log').mockImplementation((msg: unknown) => {
      logs.push(String(msg))
    })
  })
  afterEach(() => jest.restoreAllMocks())

  it('writes one accessor per field, typed by the field kind', async () => {
    const src = buildSource(await makeForm(), 'f1040-sch x')

    expect(src).toContain('export class f1040schx extends Form')
    // Numbered lines become lN accessors returning an optional number.
    expect(src).toContain('const l5a = (): number | undefined => {')
    // Named fields get their own name plus an fN alias; required ones get a default.
    expect(src).toContain(
      "const topmostSubform0Page10f1010 = (): string => {\n    return ''"
    )
    expect(src).toContain(
      'const f1 = (): string => this.topmostSubform0Page10f1010()'
    )
    expect(src).toContain('const c11 = (): boolean => {\n    return false')
    expect(src).toContain(
      '    displayNumber(this.l5a()),\n    this.f1(),\n    this.f2()'
    )
    expect(src).toContain("this.formName = 'f1040-sch x'")
  })

  describe('with a PDF on disk', () => {
    let dir: string
    let pdfPath: string
    beforeEach(async () => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'formgen-test-'))
      pdfPath = path.join(dir, 'f8888.pdf')
      fs.writeFileSync(pdfPath, await (await makeForm()).save())
    })
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

    it('prints the generated source for the file it is given', async () => {
      await generate(pdfPath)
      expect(logs.join('\n')).toContain('export class f8888 extends Form')
    })

    it('runs from the command line arguments', async () => {
      const argv = process.argv
      process.argv = ['node', 'formgen.ts', pdfPath]
      try {
        await main()
      } finally {
        process.argv = argv
      }
      expect(logs.join('\n')).toContain(
        'const makef8888 = (f1040: F1040): f8888 =>'
      )
    })
  })

  it('prints usage and exits without a file argument', async () => {
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit')
    })
    const argv = process.argv
    process.argv = ['node', 'formgen.ts']
    try {
      await expect(main()).rejects.toThrow('exit')
    } finally {
      process.argv = argv
    }
    expect(exit).toHaveBeenCalled()
    expect(logs.join('\n')).toContain('npm run formgen <form-file>.pdf')
  })
})
