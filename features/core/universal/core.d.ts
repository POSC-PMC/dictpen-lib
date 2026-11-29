export type Point = {x:number; y:number}
export interface ViewportOptions { width:number; height:number; designWidth:number; designHeight:number; rawMatrix?:[number,number,number,number,number,number] }
export declare function createViewport(options:ViewportOptions):Readonly<{scale:number;left:number;top:number;orientation:'portrait'|'landscape';toScreen(x:number,y:number):Point;fromScreen(x:number,y:number):Point|null;toRaw(x:number,y:number):Point}>
/** Synchronous, callback-paired source. Token-based off(token) is a different protocol. */
export interface PageEventSource<T extends unknown[], Name extends string = string> {
  on(name:Name, callback:(...args:T)=>void):void
  off(name:Name, callback:(...args:T)=>void):void
}
export interface PageScope {
  readonly closed:boolean
  listen<T extends unknown[], Name extends string>(source:PageEventSource<T,Name>, name:Name, fn:(...args:T)=>void):()=>void
  on(name:'show'|'hide'|'unload', fn:()=>void):()=>void
  emit(name:'show'|'hide'|'unload'):void
  own(dispose:()=>void):()=>void
  guard<T extends unknown[],R>(fn:(...args:T)=>R):(...args:T)=>R|undefined
  after(ms:number, fn:()=>void):()=>void
  dispose():void
}
export declare function createPageScope():PageScope
export interface DeviceInfo { model:string|null;falcon:string|null;api:string|null;width:number|null;height:number|null }
type StorageResult<T> = T | PromiseLike<T>
/** Positional application KV protocol. Reads and writes are independently optional. */
export interface StorageModule {
  getStorage?(key:string):StorageResult<string|null>
  /** Only the number 0 acknowledges a completed write. */
  setStorage?(key:string, data:string):StorageResult<number>
}
export interface CoreOptions {
  falcon?:{env?:Record<string,unknown>;jsapi?:any}; native?:{challenge(value:number):number}
  /** If present, selects this module instead of falcon.jsapi.storage, even if incomplete. */
  storageModule?:StorageModule|null|undefined
}
export declare function createCore(options?:CoreOptions):{
  device:{info():DeviceInfo};native:{challenge(value:number):number};supports(name:string):boolean;
  layout:{viewport:typeof createViewport};page:{scope:typeof createPageScope};time:{now():number;iso(ms:number):string};
  kv:{stage(key:string,data:string):void;peek(key:string):string|undefined;read(key:string):Promise<string>;readOptional(key:string):Promise<string|null>;flush():Promise<number>};
  diagnostics:{record(code:import('./errors.js').SDKErrorCode):void;snapshot():string[]}
}
