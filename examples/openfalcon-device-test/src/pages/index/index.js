import View from './index.vue'

export default class Index extends $falcon.Page {
  onLoad(options) {
    super.onLoad(options)
    this.setRootComponent(View)
  }
}
