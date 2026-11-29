export type SDKErrorCode = 'EINVAL'|'ENOTSUP'|'EACCES'|'EIO'|'ECLOSED'|'ETIMEDOUT'|'EBUSY'|'ENOSPC'|'ECANCELLED'|'EINTEGRITY'
export declare const ERROR_CODES: readonly SDKErrorCode[]
export declare class SDKError extends Error { readonly code: SDKErrorCode; constructor(code: SDKErrorCode, message?: string) }
