// 只计算核对用的期望值，不能代替设备上的原生调用结果。
export const expectedChallenge = value => (value ^ 0x5a17c3e1) >>> 0
