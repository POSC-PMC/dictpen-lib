import { createCore, CoreOptions } from './core.js'
export * from './errors.js'
export { createViewport, createPageScope } from './core.js'
export type { ViewportOptions, CoreOptions, PageScope, PageEventSource, StorageModule, DeviceInfo } from './core.js'
export interface Domain { supports(name:string):boolean }
export type Domains = Partial<Record<'data'|'network'|'media',Domain>>
export declare function createPenSDK<T extends Domains = {}>(options?:CoreOptions & {modules?:T}):ReturnType<typeof createCore> & T
