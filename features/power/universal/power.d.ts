export interface PowerBinding {
  /** Synchronous, on demand; returns an integer in [0, 100] or throws. */
  readPercent(): number
}
/** Does not probe sysfs. Without a binding, readPercent() throws ENOTSUP. */
export declare function createPower(nativeModule?: PowerBinding | null): Readonly<PowerBinding>
