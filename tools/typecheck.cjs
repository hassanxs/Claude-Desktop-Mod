// node typecheck.cjs <typescript.js> <mod folder>
const path = require('path')
const ts = require(process.argv[2])
const mod = path.resolve(process.argv[3])
const file = path.join(mod, 'tsconfig.json')
const read = ts.readConfigFile(file, ts.sys.readFile)
const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, mod)
const started = Date.now()
const program = ts.createProgram(parsed.fileNames, parsed.options)
const found = [
  ...(read.error ? [read.error] : []),
  ...parsed.errors,
  ...ts.getPreEmitDiagnostics(program),
]
console.log(`TypeScript ${ts.version}`)
console.log('checked: ' + parsed.fileNames.map(f => path.relative(mod, f)).join(', '))
console.log(
  `problems: ${found.length}, ${Math.round((Date.now() - started) / 1000)}s, ` +
    `${Math.round(process.memoryUsage().heapUsed / 1048576)} MiB`,
)
for (const one of found.slice(0, 25)) {
  const at = one.file
    ? `${path.relative(mod, one.file.fileName)}:${one.file.getLineAndCharacterOfPosition(one.start).line + 1}`
    : 'config'
  console.log(`${at} TS${one.code} ${ts.flattenDiagnosticMessageText(one.messageText, '\n').slice(0, 600)}`)
}
