import { SDKError, ERROR_CODES } from './errors.js'

function fail(code, message) { throw new SDKError(code, message) }
function check(ok, message) { if (!ok) fail('EINVAL', message) }
function required(object, name) {
  if (!object || typeof object[name] !== 'function') fail('ENOTSUP', name + ' unavailable')
}
function hostError(error) {
  return error instanceof SDKError ? error : new SDKError('EIO', 'Host operation failed')
}
const uint32 = n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff

export function createViewport({width, height, designWidth, designHeight, rawMatrix}) {
  check([width,height,designWidth,designHeight].every(n => Number.isInteger(n) && n > 0), 'Expected positive dimensions')
  if (rawMatrix != null) {
    check(Array.isArray(rawMatrix) && rawMatrix.length === 6 && rawMatrix.every(Number.isFinite), 'Expected affine matrix')
    check(rawMatrix[0]*rawMatrix[4] !== rawMatrix[1]*rawMatrix[3], 'Singular calibration')
    rawMatrix = rawMatrix.slice()
  }
  const scale = Math.min(width/designWidth, height/designHeight)
  const left = (width-designWidth*scale)/2, top = (height-designHeight*scale)/2
  const inside = (x,y,w,h) => Number.isFinite(x) && Number.isFinite(y) && x>=0 && y>=0 && x<w && y<h
  return Object.freeze({
    scale, left, top, orientation:width>=height ? 'landscape' : 'portrait',
    toScreen(x,y) {
      check(inside(x,y,designWidth,designHeight),'Outside design viewport')
      return {x:left+x*scale,y:top+y*scale}
    },
    fromScreen(x,y) {
      x=(x-left)/scale; y=(y-top)/scale
      return inside(x,y,designWidth,designHeight) ? {x,y} : null
    },
    toRaw(x,y) {
      check(inside(x,y,width,height),'Outside screen')
      if (!rawMatrix) fail('ENOTSUP','Touch calibration is missing')
      const [a,b,c,d,e,f]=rawMatrix
      return {x:Math.round(a*x+b*y+c),y:Math.round(d*x+e*y+f)}
    }
  })
}

export function createPageScope() {
  let closed=false, state='new'
  const disposers = new Set(), events = {show:new Set(), hide:new Set(), unload:new Set()}
  function open() { if (closed) fail('ECLOSED','Page scope is closed') }
  function listeners(name) {
    check(Object.prototype.hasOwnProperty.call(events,name),'Unknown lifecycle event')
    return events[name]
  }
  function dispatch(name) {
    for (const fn of Array.from(events[name])) { try { fn() } catch (_) {} }
  }
  const scope = {
    get closed() { return closed },
    on(name, fn) { open(); check(typeof fn==='function','Expected listener'); const set=listeners(name); set.add(fn); return () => set.delete(fn) },
    emit(name) {
      listeners(name); if (closed || state===name) return
      if (name==='unload') { scope.dispose(); return }
      state=name; dispatch(name)
    },
    own(fn) { open(); check(typeof fn==='function','Expected disposer'); disposers.add(fn); return () => disposers.delete(fn) },
    guard(fn) { open(); check(typeof fn==='function','Expected callback'); return (...args) => closed ? undefined : fn(...args) },
    after(ms, fn) {
      open(); check(Number.isInteger(ms) && ms>=0 && ms<=2147483647 && typeof fn==='function','Invalid timer')
      let id=setTimeout(() => { disposers.delete(cancel); if (!closed) fn() }, ms)
      const cancel=() => { clearTimeout(id); disposers.delete(cancel) }
      disposers.add(cancel); return cancel
    },
    dispose() {
      if (closed) return
      closed=true; dispatch('unload')
      for (const fn of Array.from(disposers).reverse()) { try { fn() } catch (_) {} }
      disposers.clear(); for (const name of Object.keys(events)) events[name].clear()
    }
  }
  return scope
}

function createKV(storage) {
  const pending=new Map(); let busy=false
  const keyOK=key => check(typeof key==='string' && /^[A-Za-z0-9_.-]{1,64}$/.test(key) && !key.startsWith('__pensdk') && !key.startsWith('pen_sdk_'),'Invalid key')
  return {
    stage(key,data) {
      keyOK(key); check(typeof data==='string','Expected string')
      if (data.length>8192 || (!pending.has(key) && pending.size>=32)) fail('ENOSPC','Staging quota exceeded')
      pending.set(key,{data})
    },
    peek(key) { keyOK(key); return pending.has(key) ? pending.get(key).data : undefined },
    async read(key) {
      keyOK(key); required(storage,'getStorage')
      try {
        const result=await storage.getStorage({key})
        if (!result || typeof result.data!=='string') fail('EIO','Missing storage result')
        return result.data
      } catch(e) { throw hostError(e) }
    },
    async flush() {
      if (busy) fail('EBUSY','Flush already active')
      if (!pending.size) return 0
      required(storage,'setStorage'); busy=true; let count=0
      try {
        for (const [key,value] of Array.from(pending)) {
          const result=await storage.setStorage({key,data:value.data})
          if (result===false || (typeof result==='number' && result!==0) || (result && (result.success===false || result.error))) fail('EIO','KV write rejected')
          count++
          if (pending.get(key)===value) pending.delete(key)
        }
        return count
      } catch(e) { throw hostError(e) } finally { busy=false }
    }
  }
}

export function createCore({falcon, native}={}) {
  const storage=falcon && falcon.jsapi && falcon.jsapi.storage
  const diagnostic=[]
  return {
    device:{info() {
      const env=(falcon && falcon.env) || {}
      const size=n => Number.isInteger(n) && n>0 ? n : null
      const label=v => typeof v==='string' || typeof v==='number' ? String(v) : null
      return {model:label(env.deviceModel),falcon:label(env.version),api:label(env.apiVersion),width:size(env.deviceWidth),height:size(env.deviceHeight)}
    }},
    native:{challenge(value) {
      check(uint32(value),'Expected uint32'); required(native,'challenge')
      try { const result=native.challenge(value); if (!uint32(result)) fail('EIO','Invalid native return'); return result } catch(e) { throw hostError(e) }
    }},
    supports(name) {
      switch (name) {
        case 'native.challenge': return !!native && typeof native.challenge==='function'
        case 'kv.read': return !!storage && typeof storage.getStorage==='function'
        case 'kv.flush': return !!storage && typeof storage.setStorage==='function'
        case 'device.info': case 'layout.viewport': case 'page.scope': case 'kv.stage': case 'time.now': return true
        default: return false
      }
    },
    kv:createKV(storage), layout:{viewport:createViewport}, page:{scope:createPageScope},
    time:{now:() => Date.now(), iso(ms) {check(Number.isFinite(ms) && Math.abs(ms)<=8640000000000000,'Invalid timestamp');return new Date(ms).toISOString()}},
    diagnostics:{record(code) {check(ERROR_CODES.indexOf(code)>=0,'Unknown error code'); if(diagnostic.length===32) diagnostic.shift(); diagnostic.push(code)},snapshot:() => diagnostic.slice()}
  }
}
