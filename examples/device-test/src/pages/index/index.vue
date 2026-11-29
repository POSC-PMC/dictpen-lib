<template>
  <div class="screen"><text class="status">{{ status }}</text></div>
</template>
<script>
import helloWorld from "dictpen-lib/helloworld";

export default {
  data() {
    return { status: "Running..." };
  },
  mounted() {
    try {
      this.status = helloWorld();
      console.log("[dictpen-lib-test] result: " + this.status);
    } catch (error) {
      this.status = "Error: " + String(error);
      console.log("[dictpen-lib-test] error: " + String(error));
    }
  },
};
</script>
<style>
.screen {
  width: 640px;
  height: 260px;
  justify-content: center;
  align-items: center;
  background-color: #202020;
}
.status {
  color: #ffffff;
  font-size: 24px;
}
</style>
