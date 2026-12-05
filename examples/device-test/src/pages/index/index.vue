<template>
  <div class="screen">
    <div class="header">
      <text class="title">设备测试</text>
      <div class="button" @click="runAll">
        <text class="button-text">{{ running ? "运行中" : "运行全部" }}</text>
      </div>
    </div>
    <text class="summary">{{ summary }}</text>
    <scroller class="list">
      <div v-for="item in results" :key="item.id" class="card">
        <div class="row" @click="toggle(item.id)">
          <text class="name">{{ item.name }}</text>
          <text class="state">{{ statusText(item) }}</text>
          <div class="small-button" @click.stop="runOne(item.id)">
            <text class="button-text">重跑</text>
          </div>
        </div>
        <div v-if="expanded === item.id" class="details">
          <text class="detail">{{ item.error || "暂无错误详情" }}</text>
          <text v-if="item.expected !== undefined" class="detail">预期: {{ item.expected }}</text>
          <text v-if="item.actual !== undefined" class="detail">实际: {{ item.actual }}</text>
          <text v-if="item.stack" class="detail">{{ item.stack }}</text>
          <text v-if="item.status === 'timeout'" class="warning"
            >底层操作可能仍在运行，重跑可能造成操作重叠。</text
          >
        </div>
      </div>
    </scroller>
  </div>
</template>

<script>
import { createDeviceTests } from "../../tests";

export default {
  data() {
    return { running: false, results: [], expanded: "", runner: null };
  },
  computed: {
    summary() {
      const done = this.results.filter(
        (item) => item.status === "passed" || item.status === "failed" || item.status === "timeout",
      );
      const passed = done.filter((item) => item.status === "passed").length;
      return (
        "完成 " +
        done.length +
        "/" +
        this.results.length +
        "  通过 " +
        passed +
        "  失败 " +
        (done.length - passed)
      );
    },
  },
  mounted() {
    this.runner = createDeviceTests((state) => {
      this.running = state.running;
      this.results = state.results;
    });
  },
  methods: {
    runAll() {
      if (!this.running && this.runner) this.runner.run();
    },
    runOne(id) {
      if (!this.running && this.runner) this.runner.run(id);
    },
    toggle(id) {
      this.expanded = this.expanded === id ? "" : id;
    },
    statusText(item) {
      const labels = {
        pending: "未运行",
        running: "运行中",
        passed: "通过",
        failed: "失败",
        timeout: "超时",
      };
      return labels[item.status] + (item.duration === undefined ? "" : " " + item.duration + "ms");
    },
  },
};
</script>

<style>
.screen {
  width: 640px;
  height: 260px;
  background-color: #202020;
}
.header {
  height: 48px;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding-left: 16px;
  padding-right: 16px;
}
.title {
  color: #ffffff;
  font-size: 24px;
}
.button,
.small-button {
  background-color: #356ca8;
  padding: 6px;
}
.button-text {
  color: #ffffff;
  font-size: 18px;
}
.summary {
  color: #dddddd;
  font-size: 18px;
  margin-left: 16px;
}
.list {
  width: 640px;
  height: 180px;
}
.card {
  margin: 4px 12px;
  background-color: #333333;
}
.row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding: 6px;
}
.name {
  color: #ffffff;
  font-size: 18px;
  width: 280px;
}
.state {
  color: #dddddd;
  font-size: 18px;
}
.details {
  padding: 8px;
}
.detail {
  color: #dddddd;
  font-size: 16px;
}
.warning {
  color: #ffcc66;
  font-size: 16px;
}
</style>
