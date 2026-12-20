import { createPenSDK } from '../../core/universal/index.js'
import { SDKError, ERROR_CODES } from '../../core/universal/errors.js'
import { createData } from '../../storage/universal/data.js'
import { createNetwork } from '../../http/universal/network.js'
import { createMedia } from '../../media/universal/media.js'

/** Inject modules from the current application context; no global module lookup. */
export interface OpenFalconStorageModule {
  getItem?(key: string): unknown
  setItem?(key: string, value: string): unknown
  keysSync?(): unknown
}
export interface OpenFalconRuntimeModule {
  getRuntimeInfo?(): unknown
  getCapabilities?(): unknown
}
export interface OpenFalconStorageAdapter {
  getStorage?(key: string): Promise<string | null>
  setStorage?(key: string, value: string): Promise<number>
  getStorageKeys?(): Promise<string[]>
}
export interface OpenFalconRuntimeInfo {
  engine: string | null
  version: string | null
  apiLevel: number | null
  deviceModel: string | null
  boardId: string | null
  platformId: string | null
  osName: string | null
  screenWidth: number | null
  screenHeight: number | null
}
export interface OpenFalconModules {
  runtime?: OpenFalconRuntimeModule
  storage?: OpenFalconStorageModule
  quotaBytes?: number
  /** Existing createNetwork options; transport must enforce redirect refusal. */
  network?: Record<string, unknown>
  /** Existing createMedia options; only explicitly supplied ports are bound. */
  media?: Record<string, unknown>
}

const adapters = new WeakMap<OpenFalconStorageModule, Readonly<OpenFalconStorageAdapter>>()
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
function fail(code: string, message: string): never { throw new SDKError(code, message) }
function call<T>(fn: () => T): T {
  try { return fn() } catch (e) {
    const code = record(e) && typeof e.code === 'string' && ERROR_CODES.includes(e.code) ? e.code : 'EIO'
    return fail(code, 'OpenFalcon operation failed')
  }
}
function key(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.length || value.length > 256 || value.includes('\0')) fail('EINVAL', 'Invalid storage key')
}

/** OpenFalcon getItem/setItem/keysSync contract; not the stock Falcon bridge. */
export function createOpenFalconStorage(module: OpenFalconStorageModule): Readonly<OpenFalconStorageAdapter> {
  if (!record(module)) fail('EINVAL', 'Expected an OpenFalcon storage module')
  const cached = adapters.get(module)
  if (cached) return cached
  const adapter: OpenFalconStorageAdapter = {}
  if (typeof module.getItem === 'function') {
    const get = module.getItem.bind(module)
    adapter.getStorage = async name => {
      key(name)
      const value = call(() => get(name))
      if (value !== null && typeof value !== 'string') fail('EINTEGRITY', 'Invalid storage value')
      return value
    }
    if (typeof module.setItem === 'function') {
      const set = module.setItem.bind(module)
      adapter.setStorage = async (name, value) => {
        key(name)
        if (typeof value !== 'string' || value.includes('\0')) fail('EINVAL', 'Expected NUL-free text')
        // The upstream void setter acknowledges no persistence. Check visible state;
        // this detects silent no-ops, but is not a disk durability guarantee.
        const result = call(() => set(name, value))
        if (result !== undefined) fail('EINTEGRITY', 'Unexpected synchronous setter result')
        if (call(() => get(name)) !== value) fail('EIO', 'Storage write was not observed')
        return 0
      }
    }
  }
  if (typeof module.keysSync === 'function') {
    const keys = module.keysSync.bind(module)
    adapter.getStorageKeys = async () => {
      const values = call(keys)
      if (!Array.isArray(values) || !values.every(v => typeof v === 'string')) fail('EINTEGRITY', 'Invalid storage keys')
      return values.slice() as string[]
    }
  }
  const frozen = Object.freeze(adapter)
  adapters.set(module, frozen)
  return frozen
}

/** Runtime declarations are observations, not evidence of hardware success. */
export function createOpenFalconSDK(options: OpenFalconModules = {}) {
  if (!record(options as unknown) || (options.runtime !== undefined && !record(options.runtime as unknown))) fail('EINVAL', 'Invalid OpenFalcon options')
  const module = options.runtime
  const storage = options.storage === undefined ? undefined : createOpenFalconStorage(options.storage)
  const dataOptions = {host: {storage}, ...(options.quotaBytes === undefined ? {} : {quotaBytes: options.quotaBytes})}
  const coreOptions = {storageModule: storage, modules: {
    data: createData(dataOptions), network: createNetwork(options.network), media: createMedia(options.media)
  }}
  const sdk = createPenSDK(coreOptions)
  const text = (v: unknown) => typeof v === 'string' && v.length > 0 ? v : null
  const dimension = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null
  const runtime = Object.freeze({
    info(): OpenFalconRuntimeInfo | null {
      if (typeof module?.getRuntimeInfo !== 'function') return null
      const value = call(() => module.getRuntimeInfo!())
      if (!record(value) || typeof value.then === 'function') fail('EINTEGRITY', 'Invalid runtime information')
      return {
        engine: text(value.engine), version: text(value.version), deviceModel: text(value.deviceModel),
        boardId: text(value.boardId), platformId: text(value.platformId), osName: text(value.osName),
        apiLevel: typeof value.apiLevel === 'number' && Number.isSafeInteger(value.apiLevel) && value.apiLevel >= 0 ? value.apiLevel : null,
        screenWidth: dimension(value.screenWidth), screenHeight: dimension(value.screenHeight)
      }
    },
    capabilities(): string[] | null {
      if (typeof module?.getCapabilities !== 'function') return null
      const value = call(() => module.getCapabilities!())
      if (!Array.isArray(value) || value.length > 256 || !value.every(v => typeof v === 'string' && v.length > 0 && v.length <= 128)) fail('EINTEGRITY', 'Invalid runtime capabilities')
      return [...new Set(value)] as string[]
    },
    declares(name: string): boolean | null {
      if (typeof name !== 'string' || !name.length || name.length > 128) fail('EINVAL', 'Invalid capability name')
      const caps = runtime.capabilities()
      return caps === null ? null : caps.includes(name)
    }
  })
  return Object.assign({}, sdk, {runtime, device: {
    info() {
      const info = runtime.info()
      return {model: info?.deviceModel ?? null, falcon: info?.version ?? null,
        api: info?.apiLevel === null || info?.apiLevel === undefined ? null : String(info.apiLevel),
        width: info?.screenWidth ?? null, height: info?.screenHeight ?? null}
    }
  }, supports(name: string): boolean {
    if (name === 'runtime.info') return typeof module?.getRuntimeInfo === 'function'
    if (name === 'runtime.capabilities' || name === 'runtime.declares') return typeof module?.getCapabilities === 'function'
    return sdk.supports(name)
  }})
}
