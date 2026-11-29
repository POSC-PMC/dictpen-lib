export type DigestAlgorithm = 'md5' | 'sha256'
export interface DataDigest { algorithm: DigestAlgorithm; digest: string }
export type DataBytes = Uint8Array | ArrayBuffer
export type FileContent = string | DataBytes
export type DataResult<T> = T | PromiseLike<T>
/** 只处理内存字节；最大 16 MiB，不触盘。缺省 SHA-256，返回小写十六进制。 */
export declare function hashBytes(bytes: DataBytes, algorithm?: DigestAlgorithm): string

/** 官方 import storage from 'storage' 的应用级接口；仅有前两种方法时卷只读。 */
export interface AppStorageHost {
  getStorageKeys(): DataResult<string[]>
  getStorage(key: string): DataResult<string>
  setStorage?(key: string, value: string): DataResult<number>
}
export interface DiskSample { totalBytes: number; availableBytes: number }
export type CapacityScope = 'volume' | 'disk'
export interface DataCapacity extends DiskSample { scope: CapacityScope }
/** 机型适配者可选提供。不是已确认的 Falcon 原生模块或方法名。 */
export interface DataDiskHost {
  capacity?(): DataResult<DiskSample>
  subscribe?(callback: (sample: DiskSample) => void): () => void
}
export type SQLValue = string | number | null
export type SQLRow = Record<string, SQLValue>
export interface SQLiteStatementHost {
  bind?(values: SQLValue[]): DataResult<unknown>
  run?(): DataResult<unknown>
  all?(): DataResult<unknown>
  columnNameList?(): DataResult<unknown>
  finalize(): DataResult<unknown>
}
/** 官方桥会把某些错误作为字符串返回，SDK 检查状态而非仅检查 Promise。 */
export interface SQLiteDatabaseHost {
  exec(sql: string): DataResult<unknown>
  prepare(sql: string): DataResult<SQLiteStatementHost | string>
  close(): DataResult<unknown>
}
export interface SQLiteModuleHost {
  Database: new () => SQLiteDatabaseHost & {open(path: string): DataResult<unknown>}
}
export interface DataHost {
  storage?: AppStorageHost
  disk?: DataDiskHost
  sqlite3?: SQLiteModuleHost
  /** 仅在宿主确认 :memory: 不会被转换为磁盘路径时设置。 */
  sqliteMemory?: boolean
  /** 仅返回已打开、SDK 专用、无外部链接或不可信 schema 的私有库；不接收路径。 */
  openPrivateDatabase?(name: string): DataResult<SQLiteDatabaseHost>
}
export interface DataOptions {
  host?: DataHost
  /** 卷内容字节限额，1..1048576；默认 262144。不是物理磁盘容量。 */
  quotaBytes?: number
  /** 默认 Date.now，须返回非负安全整数毫秒。 */
  now?: () => number
}
export interface DataStat {
  path: string
  type: 'file' | 'directory'
  size: number
  mtimeMs: number
}
export interface PrivateDatabase {
  createTable(table: string, columns: Record<string, 'TEXT' | 'REAL' | 'INTEGER'>): Promise<void>
  insert(table: string, values: SQLRow): Promise<void>
  select(table: string, options?: {where?: SQLRow; limit?: number}): Promise<SQLRow[]>
  update(table: string, values: SQLRow, where: SQLRow): Promise<void>
  remove(table: string, where: SQLRow): Promise<void>
  close(): Promise<void>
}
export interface DataAPI {
  supports(name: string): boolean
  readFile(path: string): Promise<Uint8Array>
  readFile(path: string, encoding: 'utf8'): Promise<string>
  writeFile(path: string, data: FileContent, options?: {flag?: 'w' | 'wx' | 'a'}): Promise<void>
  appendFile(path: string, data: FileContent): Promise<void>
  exists(path: string): Promise<boolean>
  stat(path: string): Promise<DataStat>
  mkdir(path: string, options?: {recursive?: boolean}): Promise<void>
  readdir(path?: string, options?: {recursive?: boolean}): Promise<string[]>
  rename(from: string, to: string): Promise<void>
  rm(path: string, options?: {force?: boolean; recursive?: boolean}): Promise<void>
  checksum(path: string, algorithm?: DigestAlgorithm): Promise<string>
  verify(path: string, expected: DataDigest): Promise<true>
  createTempFile(data?: FileContent, options?: {ttlMs?: number}): Promise<string>
  purgeExpired(): Promise<number>
  cleanupSession(): Promise<number>
  promoteTemp(path: string, to: string, expected: DataDigest): Promise<void>
  saveVerified(to: string, expected: DataDigest, source: (attempt: number) => DataResult<FileContent>, options?: {retries?: 0 | 1 | 2}): Promise<string>
  capacity(scope?: CapacityScope): Promise<DataCapacity>
  watchLowSpace(thresholdBytes: number, listener: (sample: DataCapacity) => void, scope?: CapacityScope): () => void
  /** 默认 :memory:；其他名称是逻辑标识符，不是文件名或 URI。 */
  openDatabase(name?: string): Promise<PrivateDatabase>
}
export declare function createData(options?: DataOptions): DataAPI
