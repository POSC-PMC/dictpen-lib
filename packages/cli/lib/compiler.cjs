'use strict'
// 仅在新建构建目录中由 Node 18 启动。使用本地 aiot-vue-cli 的设备编译模块，
// 不加载其带激活上报的 CLI 入口、自动更新、项目插件或三方安装脚本。
const fs = require('node:fs'), path = require('node:path'), {createRequire} = require('node:module')
const {need, read, BACKENDS} = require('./project.cjs')
async function compile(stage, entry, projectRoot) {
  const local = createRequire(entry)
  const info = local('./libs/appinfo'), share = local('./libs/share')
  const appPlugin = local('./rollup-plugins/app'), vuePlugin = local('./rollup-plugins/falcon-vue')
  const stylePlugin = local('./rollup-plugins/style-json'), nativePlugin = local('./rollup-plugins/falcon-module')
  const parse = local('./libs/parser'), rollup = local('rollup')
  need(await info.init(stage), '暂存工程无效')
  const pkg = info.getAppPackageInfo(), native = nativePlugin(), out = info.getFalconBuildDir()
  const allowed = new Set([...(pkg.pensdk.hostModules || []), ...BACKENDS.filter(b => pkg.pensdk.capabilities.includes(b.cap)).map(b => b.module)])
  const inside = (base, file) => { const rel = path.relative(base, file); return rel && !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep) }
  const src = path.join(stage, 'src'), sdk = path.join(stage, '.sdk')
  const sdkSub = /^@dictpen\/sdk\/(core|data|media|network|benchmark|falcon|power|errors)\.js$/
  function localPath(id, importer) {
    need((id.startsWith('./') || id.startsWith('../')) && !/[?\\:\0]/.test(id), '非本地或未声明的模块：' + id)
    const file = path.resolve(path.dirname(importer.split('?')[0]), id)
    need(inside(src, file) || inside(sdk, file), '导入越出源码目录：' + id)
    return file
  }
  const transpile = require('./typescript.cjs').makeTranspiler(local, projectRoot, (id, importer) => {
    // 类型导入会被转译器擦除，仍先检查它不能引用源码树以外的文件或未声明的包。
    if (id !== '@dictpen/sdk' && !sdkSub.test(id) && !allowed.has(id)) localPath(id, importer)
  })
  // 媒体固件对象有超出 SDK 职责的方法；只给应用暴露白名单方法。
  const wrapped = new Set(['global', 'wifi', 'smta', 'mpp', 'mplayer']), viewId = '\0pensdk-view:'
  const localOnly = {
    name: 'pensdk-local',
    load(id) {
      if (!id.startsWith(viewId)) return null
      const name = id.slice(viewId.length)
      const named = name === 'mpp' ? 'export const audio = api.audio;' : name === 'mplayer' ? 'export const mplayer = api.mplayer;' : ''
      return `import * as raw from '#pensdk-driver'; import {hostView} from '#pensdk-view'; const api = hostView(${JSON.stringify(name)}, raw); export default api; ${named}`
    },
    resolveDynamicImport(spec, importer) {
      // 单包的内置页面装载器保留官方回退逻辑；应用自身仅可静态导入。
      if (importer === info.getAppEntryFile() && spec && spec.type === 'Identifier' && spec.name === 'pagePath') return null
      throw Error('应用源码请使用显式的静态 import')
    },
    resolveId(id, importer) {
      if (importer && importer.startsWith(viewId)) {
        if (id === '#pensdk-driver') return native.resolveId.call(this, importer.slice(viewId.length), importer)
        if (id === '#pensdk-view') return path.join(__dirname, 'host-view.mjs')
      }
      if (allowed.has(id) && wrapped.has(id)) return viewId + id
      if (id === '@dictpen/sdk') return path.join(sdk, 'index.js')
      const sub = sdkSub.exec(id)
      if (sub) return path.join(sdk, sub[1] + '.js')
      if (allowed.has(id)) return native.resolveId.call(this, id, importer)
      if (!importer) { need(id === info.getAppEntryFile(), '非法入口'); return id }
      // 下列虚拟标识由 Falcon 的 Vue 和应用插件生成，不在磁盘上查包。
      if (/^[\w-]+\.vue\?scopeId=[\w-]+&aiot-vue-cli=(script\.js|styles\.\d+\.css)$/.test(id)) return null
      if (id === './app.js?from=originapp.js' && importer === info.getAppEntryFile()) return importer + '?from=originapp.js'
      const file = localPath(id, importer)
      const actual = [file, file + '.js', file + '.ts'].find(f => fs.existsSync(f) && fs.statSync(f).isFile())
      need(actual && /\.(?:m?js|ts|vue|json|css)$/.test(actual) && !actual.endsWith('.d.ts'), '不是受支持的本地源码：' + id)
      return actual
    },
    transform(code, id) {
      if (id.endsWith('.ts')) return transpile(code, id)
      if (id.endsWith('.vue')) {
        const sfc = parse(code, id, false), script = sfc.script
        const plain = (block, langs) => !block || (!Object.hasOwn(block.attrs || {}, 'src') && (!block.lang || langs.includes(block.lang)))
        need(!sfc.scriptSetup && !(sfc.customBlocks || []).length && plain(sfc.template, ['html']) && plain(script, ['js','ts']) && (sfc.styles || []).every(b => plain(b, ['css'])), '设备模板仅支持内联普通 JS/TS 脚本、模板和 CSS；不支持 script setup、src 和自定义块')
        if (script && script.lang === 'ts') {
          // 使用解析器给出的内容偏移；不对标签做正则替换，不改变模板、样式或普通 JS。
          const loc = script.loc, start = loc?.start.offset, end = loc?.end.offset
          need(Number.isInteger(start) && Number.isInteger(end) && code.slice(start, end) === loc.source, '本地 SFC 解析器未提供准确的 TS 脚本位置')
          return code.slice(0, start) + transpile(loc.source, id, loc.start.line - 1) + code.slice(end)
        }
      }
      if (id.endsWith('.css')) need(!/url\s*\(|@import\b/i.test(code), '离线样式不解析 url() 或 @import；图片请使用随包 assets')
    }
  }
  fs.mkdirSync(out); fs.mkdirSync(info.getBuildTempFileDir())
  const bundle = await rollup.rollup({input: info.getInputs(), treeshake: {preset: 'smallest'}, plugins: [localOnly, appPlugin(), vuePlugin(), stylePlugin({}, stage), local('@rollup/plugin-json')(), native]})
  try { await bundle.write({dir: out, format: 'es', inlineDynamicImports: true}) } finally { await bundle.close() }
  need((share.internalModules || []).every(k => allowed.has(k)), '有无法解析或未声明的宿主模块')
  if (share.keyframes.length) fs.appendFileSync(path.join(out, 'app.js'), '\n$falcon.__KEYFRAMES = ' + JSON.stringify(share.keyframes) + ';\n')
  await local('./steps/qjsc')(share.internalModules)
  for (const folder of ['libs','assets']) if (fs.existsSync(path.join(stage, folder))) fs.cpSync(path.join(stage, folder), path.join(out, folder), {recursive: true})
  // 上游先扫描 cert 再复制图标；提前放入图标，使所有文件均受 cert 覆盖。
  fs.writeFileSync(path.join(out, pkg.icon), read(path.join(stage, pkg.icon)))
  await local('./steps/manifest').generate()
  // 上游异步 walk 依磁盘回调抵达顺序插入 cert，保留其摘要但固定键序。
  const manifestPath = path.join(out, 'manifest.json'), m = JSON.parse(read(manifestPath))
  m.cert = Object.fromEntries(Object.keys(m.cert).sort().map(k => [k, m.cert[k]]))
  fs.writeFileSync(manifestPath, JSON.stringify(m, null, 2))
}
compile(process.argv[2], process.argv[3], process.argv[4]).catch(e => { console.error('Falcon 编译失败：' + e.message); process.exitCode = 1 })
