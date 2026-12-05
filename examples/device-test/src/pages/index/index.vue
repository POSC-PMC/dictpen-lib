<template>
  <div class="screen">
    <text class="status">{{ status }}</text>
    <text class="details">{{ details }}</text>
  </div>
</template>
<script>
import helloWorld from "dictpen-lib/helloworld";
import { createPenSDK } from "dictpen-lib/core";
import { runDeviceTest } from "../../smoke.js";

export default {
  data() {
    return { status: "Running...", details: "" };
  },
  mounted() {
    const report = runDeviceTest(createPenSDK({ falcon: $falcon }), helloWorld);
    const { device } = report;
    this.status = report.status;
    this.details = (device.model === null ? "Model unknown" : device.model) + "\n" +
      (device.width === null || device.height === null ? "Viewport unknown" : device.width + " x " + device.height);
    console.log("[dictpen-lib-test] " + JSON.stringify(report));
  },
};
</script>
<style>
.screen {
  width: 100vw;
  height: 100vh;
  flex-direction: row;
  justify-content: space-around;
  align-items: center;
  background-color: #202020;
}
.status {
  width: 60vw;
  color: #ffffff;
  font-size: 7vh;
}
.details {
  width: 32vw;
  color: #cccccc;
  font-size: 6vh;
}
</style>
