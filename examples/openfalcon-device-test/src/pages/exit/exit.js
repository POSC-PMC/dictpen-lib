import identity from '../../identity.js'
import { requestExit } from '../../exit.js'

export default class Exit extends $falcon.Page {
  onLoad(options) {
    super.onLoad(options)
    requestExit($falcon, identity)
  }
}
