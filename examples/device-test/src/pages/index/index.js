import View from "./index.vue";

class Index extends $falcon.Page {
  onLoad(options) {
    super.onLoad(options);
    this.setRootComponent(View);
  }
}

export default Index;
