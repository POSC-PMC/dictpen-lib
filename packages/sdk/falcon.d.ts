import {createData} from './data.js'
import {createMedia} from './media.js'
import {createNetwork} from './network.js'
import {createCore,CoreOptions} from './core.js'
export type FalconOptions = CoreOptions & {data?:Parameters<typeof createData>[0];media?:Parameters<typeof createMedia>[0];network?:Parameters<typeof createNetwork>[0];redirectsDisabled?:boolean}
export declare function createFalconSDK(options?:FalconOptions):ReturnType<typeof createCore> & {data:ReturnType<typeof createData>;media:ReturnType<typeof createMedia>;network:ReturnType<typeof createNetwork>}
