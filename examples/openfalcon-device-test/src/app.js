import { createPenSDK } from 'dictpen-lib/core'

export default class App extends $falcon.App {
  onLaunch(options) {
    super.onLaunch(options)
    const info = createPenSDK({falcon: $falcon}).device.info()
    if (info.width !== null) this.setViewPort(info.width)
  }
}
