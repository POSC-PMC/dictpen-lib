'use strict'
// 只处理调用方传入的一个脚本。不要调用 tsc、加载项目插件或让 TS 自行解析依赖。
const fs = require('node:fs'), path = require('node:path'), {createHash} = require('node:crypto')
const {json, read, need} = require('./project.cjs')
const VERSION = '5.9.3', SHA = '3ae902c92cc44dace175c0e69e13a4b0899f6983c6121d76b9ab8dd5795e7675'
function loadCompiler(local) {
  const hint = `需要已审阅的本地 TypeScript ${VERSION}；可将 PENSDK_TYPESCRIPT 设为其包目录的绝对路径，不会自动安装`
  try {
    const base = process.env.PENSDK_TYPESCRIPT || path.dirname(local.resolve('typescript/package.json'))
    need(path.isAbsolute(base), '编译器路径不是绝对路径')
    const pkg = json(path.join(base, 'package.json')), file = path.join(base, 'lib/typescript.js')
    need(pkg.name === 'typescript' && pkg.version === VERSION, `发现 ${pkg.name}@${pkg.version}`)
    need(createHash('sha256').update(read(file)).digest('hex') === SHA, '编译器文件摘要不符')
    const ts = require(file); need(ts.version === VERSION && typeof ts.transpileModule === 'function', '编译器接口不符'); return ts
  } catch (e) { throw Error(hint + '。' + e.message) }
}
function checkConfig(ts, root) {
  const f = path.join(root, 'tsconfig.json'); if (!fs.existsSync(f)) return
  // 仅检查 JSONC 本身，不跟随 extends、files、项目引用、编译插件或路径映射。
  const {config, error} = ts.parseConfigFileTextToJson('tsconfig.json', read(f, 1024 * 1024).toString('utf8'))
  need(!error && config && typeof config === 'object' && !Array.isArray(config), 'tsconfig.json 不是有效的配置对象')
  for (const k of Object.keys(config)) need(['$schema','compilerOptions','include','exclude'].includes(k), 'tsconfig.json 不接受 ' + k)
  for (const k of Object.keys(config.compilerOptions || {})) {
    need(!['plugins','paths','baseUrl','typeRoots','types','rootDirs','jsxImportSource','importHelpers','tsBuildInfoFile'].includes(k), 'tsconfig.json 不接受 compilerOptions.' + k)
  }
  for (const k of ['include','exclude']) if (config[k] !== undefined) {
    need(Array.isArray(config[k]) && config[k].every(s => typeof s === 'string' && s && !/[\\:\0]/.test(s) && !s.startsWith('/') && !s.split('/').includes('..')), 'tsconfig.json 不接受外部输入：' + k)
  }
}
function makeTranspiler(local, root, validateImport) {
  let ts
  return (code, file, lineOffset = 0) => {
    if (!ts) { ts = loadCompiler(local); checkConfig(ts, root) }
    const refs = ts.preProcessFile(code, true, true)
    need(!refs.referencedFiles.length && !refs.typeReferenceDirectives.length && !refs.libReferenceDirectives.length && !refs.isLibFile, file + ' 不支持三斜线 reference 外部输入')
    for (const ref of refs.importedFiles) validateImport(ref.fileName, file)
    const result = ts.transpileModule(code, {fileName: path.basename(file) + (file.endsWith('.vue') ? '.ts' : ''), reportDiagnostics: true,
      compilerOptions: {target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, isolatedModules: true, verbatimModuleSyntax: true, noResolve: true, noLib: true, types: [], sourceMap: false, newLine: ts.NewLineKind.LineFeed}})
    const err = result.diagnostics.find(d => d.category === ts.DiagnosticCategory.Error)
    if (err) {
      const loc = err.file && err.start !== undefined ? err.file.getLineAndCharacterOfPosition(err.start) : null
      throw Error(file + (loc ? `:${lineOffset + loc.line + 1}:${loc.character + 1}` : '') + ` TS${err.code}：` + ts.flattenDiagnosticMessageText(err.messageText, '\n'))
    }
    return result.outputText
  }
}
module.exports = {makeTranspiler}
