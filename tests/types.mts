import {createPenSDK} from 'dictpen-lib/core'
import {createCamera} from 'dictpen-lib/camera'
import {createData} from 'dictpen-lib/storage'
import {createNetwork} from 'dictpen-lib/http'
import {createPower} from 'dictpen-lib/power'
const sdk = createPenSDK()
const text: string = sdk.kv.peek('x') ?? 'none'
const camera = createCamera()
camera.capture({userGesture:true})
createData(); createNetwork(); createPower()
void text
