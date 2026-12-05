// @ts-nocheck
export const ERROR_CODES = Object.freeze([
  "EINVAL",
  "ENOTSUP",
  "EACCES",
  "EIO",
  "ECLOSED",
  "ETIMEDOUT",
  "EBUSY",
  "ENOSPC",
  "ECANCELLED",
  "EINTEGRITY",
]);

export class SDKError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = "SDKError";
    this.code = code;
  }
}
