import { createPenSDK } from "dictpen-lib/core";
import { configureViewport } from "./smoke.js";

class App extends $falcon.App {
  onLaunch(options) {
    super.onLaunch(options);
    configureViewport(this, createPenSDK({ falcon: $falcon }));
  }
}

export default App;
