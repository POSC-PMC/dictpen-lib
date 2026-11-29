import type { SDKError } from '../../core/universal/errors.js'

export type NetworkBytes = Uint8Array | ArrayBuffer
export type NetworkResult<T> = T | PromiseLike<T>
export type NetworkHeaders = Record<string,string>
export type NetworkRetries = 0 | 1 | 2 | 3
export interface NetworkSignal {
  readonly aborted: boolean
  readonly reason?: SDKError
  subscribe(callback: (reason: SDKError)=>void): ()=>void
}
export interface TransportRequest {
  url: string; method: 'GET'|'POST'; headers: NetworkHeaders; body?: Uint8Array
  timeoutMs: number; maxBytes: number; redirect: 'error'; signal: NetworkSignal
}
export interface TransportResponse {status: number|null; headers?: NetworkHeaders; body: NetworkBytes}
export interface NetworkResponse {status: number|null; headers: NetworkHeaders; body: Uint8Array}
export interface TransportSocketOptions {
  url: string; maxBytes: number; signal: NetworkSignal; redirect: 'error'
  onMessage(data: NetworkBytes): void; onClose(): void
}
export interface TransportSocket {send(data: Uint8Array): NetworkResult<void>; close(): void}
export interface UploadReceipt {readonly path: string; readonly size: number; readonly sha256: string}
export interface UploadChunk {
  appId: string; url: string; uploadId: string; offset: number; size: number; sha256: string
  headers: NetworkHeaders; body: Uint8Array; timeoutMs: number; signal: NetworkSignal; redirect: 'error'
}
/** Trusted application adapter. Never follow redirects or attach ambient credentials. */
export interface NetworkTransport {
  /** Set false for backends that cannot return reliable status metadata. */
  httpStatus?: boolean
  /** Advertise only when Range and response headers are faithfully conveyed. */
  range?: boolean
  request?(q: TransportRequest): NetworkResult<TransportResponse>
  openSocket?(q: TransportSocketOptions): NetworkResult<TransportSocket>
  /** Receiver must make each (appId, url, uploadId, sha256, size, offset) idempotent. */
  uploadChunk?(q: UploadChunk): NetworkResult<{offset:number;receipt?:UploadReceipt}>
}
export interface FalconHttpHost {
  request(q: {url:string; method:'GET'|'POST';headers:NetworkHeaders;data?:ArrayBufferLike;timeout?:number}): NetworkResult<{statusCode:number;headers:NetworkHeaders;data:unknown;error?:string;statusText?:string}>
}
export interface FalconTransportOptions {redirectsDisabled?: boolean; range?: boolean; timeoutUnit?: 'seconds'|'milliseconds'}
export declare function createFalconTransport(http?: FalconHttpHost|null, options?: FalconTransportOptions): NetworkTransport
export interface UploadConsent {
  readonly appId:string; readonly url:string; readonly kind:'upload'|'request'|'websocket'; readonly size:number; readonly purpose:string
}
export interface DownloadTemp {
  read():NetworkResult<NetworkBytes>
  /** Atomically promote the immutable temporary object into this app's data volume; never overwrite. */
  promote(name:string):NetworkResult<void>
  discard():NetworkResult<void>
}
export interface DownloadStore {createTemp(q:{appId:string;bytes:Uint8Array;sha256:string}):NetworkResult<DownloadTemp>}
export declare function createDataDownloadStore(appId:string, data:import('../../storage/universal/data.js').DataAPI):DownloadStore
export interface NetworkOptions {
  appId?:string; allowedOrigins?:readonly string[]; transport?:NetworkTransport
  maxBytes?:number; maxTasks?:number; concurrency?:number
  headersFor?(origin:string):NetworkHeaders
  authorizeUpload?(consent:UploadConsent):NetworkResult<boolean>
  networkState?:{isOnline():boolean; subscribe(listener:(online:boolean)=>void):()=>void}
  sha256?(data:Uint8Array):NetworkResult<string>
  downloadStore?:DownloadStore
  manifestUrl?:string; manifestPins?:readonly string[]
  verifyManifest?(exactBytes:Uint8Array, context:Readonly<{appId:string;url:string}>):NetworkResult<boolean>
}
export interface RequestOptions {
  url:string;method?:'GET'|'POST';headers?:NetworkHeaders;body?:NetworkBytes;purpose?:string;timeoutMs?:number;retries?:NetworkRetries
}
export interface SocketOptions {url:string;timeoutMs?:number;onMessage?(data:Uint8Array):void;onClose?():void}
export interface NetworkSocket {send(data:NetworkBytes,purpose:string):Promise<void>;close():void}
export type TransferState = 'queued'|'running'|'pausing'|'paused'|'completed'|'failed'|'cancelled'
export interface TransferTask<T> {
  readonly state:TransferState;readonly result:Promise<T>
  cancel():void;pause():void;resume():void
  onProgress(listener:(event:Readonly<{transferred:number;total:number}>)=>void):()=>void
}
export interface TransferOptions {url:string;priority?:number;ttlMs?:number;timeoutMs?:number;retries?:NetworkRetries;chunkSize?:number}
export interface DownloadOptions extends TransferOptions {size:number;sha256:string}
export interface UploadOptions extends TransferOptions {data:NetworkBytes;uploadId:string;purpose:string}
export type ReleaseKind = 'app'|'sdk'
export interface ManifestRelease {version:string;url:string;sha256:string}
export interface ResourceManifest {
  format:1;appId:string;version:string;assets:Array<{path:string;url:string;size:number;sha256:string}>;releases?:Partial<Record<ReleaseKind,ManifestRelease>>
}
export interface InstallHandoff extends Readonly<ManifestRelease> {readonly kind:ReleaseKind;readonly appId:string;readonly differs:boolean|null}
declare const manifestHandle:unique symbol
/** Provenance-bound to its issuing network; spreading or reconstructing this object invalidates it. */
export interface CheckedUpdate {
  readonly [manifestHandle]:true;readonly appId:string;readonly version:string;readonly resourceChanged:boolean
  readonly releases:Readonly<Partial<Record<ReleaseKind,InstallHandoff>>>
}
export interface Network {
  supports(name:string):boolean
  request(q:RequestOptions):Promise<NetworkResponse>
  connectWebSocket(q:SocketOptions):Promise<NetworkSocket>
  onNetworkChange(listener:(online:boolean)=>void):()=>void
  download(q:DownloadOptions):TransferTask<Uint8Array>
  upload(q:UploadOptions):TransferTask<UploadReceipt>
  saveDownload(task:TransferTask<Uint8Array>,name:string):Promise<string>
  checkUpdate(installed?:{appVersion?:string;sdkVersion?:string}):Promise<CheckedUpdate>
  stageUpdate(check:CheckedUpdate):Promise<string>
  activateUpdate(version:string):string
  rollbackUpdate():string
  readAsset(path:string):Uint8Array|null
  getInstallHandoff(check:CheckedUpdate,kind:ReleaseKind):InstallHandoff
  close():void
}
export declare function createNetwork(options?:NetworkOptions):Network
