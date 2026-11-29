// 编译器只对显式声明的媒体模块注入本外观。没有探测性 I/O，不把宿主代理交给页面。
const empty = () => Object.create(null)
function methods(target, source, names) {
  for (const name of names) if (typeof source[name] === 'function') target[name] = (...args) => source[name](...args)
}
function events(target, source, topics) {
  if (typeof source.on !== 'function' || typeof source.off !== 'function') return
  const owned = new Set()
  target.on = (topic, handler) => {
    if (!topics.includes(topic) || typeof handler !== 'function') throw Error('不支持的事件或监听器')
    // SDK 只需要状态变化，不转发 Wi-Fi 标识、媒体地址等原始载荷。
    const id = source.on(topic, () => handler()); owned.add(id); return id
  }
  target.off = id => { if (owned.has(id)) { source.off(id); owned.delete(id) } }
}
export function hostView(name, ns) {
  const raw = ns.default || ns, view = empty()
  if (name === 'global' && typeof raw.Global === 'function') {
    view.Global = class {
      constructor() {
        const editor = new raw.Global(), out = empty(), signal = editor.textEditFinished
        if (typeof editor.startTextEdit === 'function') out.startTextEdit = config => {
          const id = editor.startTextEdit(config); return typeof id === 'string' ? id : undefined
        }
        if (typeof editor.closeTextEdit === 'function') out.closeTextEdit = () => { editor.closeTextEdit() }
        if (signal && typeof signal.on === 'function' && typeof signal.off === 'function') {
          const callbacks = new Map()
          out.textEditFinished = Object.freeze({
            on(fn) { if (typeof fn !== 'function') throw Error('无效回调'); if (!callbacks.has(fn)) { const cb = (...args) => fn(...args); signal.on(cb); callbacks.set(fn, cb) } },
            off(fn) { if (callbacks.has(fn)) { signal.off(callbacks.get(fn)); callbacks.delete(fn) } }
          })
        }
        return Object.freeze(out)
      }
    }
  } else if (name === 'wifi') events(view, raw, ['connected','disconnected'])
  else if (name === 'smta') {
    methods(view, raw, ['play','stop','pause','resume']); events(view, raw, ['start','pause','resume','finish','stop','error'])
  } else if (name === 'mpp' || name === 'mplayer') {
    const ctor = name === 'mpp' ? 'audio' : 'mplayer', Driver = ns[ctor] || raw[ctor]
    if (typeof Driver === 'function') view[ctor] = class {
      constructor() {
        const out = empty(); methods(out, new Driver(), name === 'mpp' ? ['open','play','close'] : ['open','start','pause','close']); return Object.freeze(out)
      }
    }
  }
  return Object.freeze(view)
}
