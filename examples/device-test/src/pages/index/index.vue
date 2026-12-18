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
      <div v-for="item in rows" :key="item.key" class="card">
        <div v-if="item.group" class="row group" @click="toggleGroup(item.key)">
          <text class="name"
            >{{ item.indent }}{{ item.collapsed ? "▸" : "▾" }} {{ item.name }}</text
          >
          <text class="state">{{ item.count }} 项</text>
        </div>
        <div v-else>
          <div class="row" @click="toggle(item.id)">
            <text class="name">{{ item.indent }}{{ item.name }}</text>
            <text class="state">{{ statusText(item) }}</text>
            <div class="small-button" @click.stop="runOne(item.id)">
              <text class="button-text">重跑</text>
            </div>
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
import { suites } from "../../tests";
import { createRunner } from "../../test-framework/runner";
import { nodes } from "../../test-framework/registry";

export default {
  data() {
    return { running: false, results: [], expanded: "", collapsed: [], runner: null };
  },
  computed: {
    rows() {
      const rows = [];
      let previous = [];
      this.results.forEach((item) => {
        const path = item.path || [];
        let common = 0;
        while (
          common < path.length &&
          common < previous.length &&
          path[common] === previous[common]
        )
          common++;
        for (let i = common; i < path.length; i++) {
          const prefix = path.slice(0, i + 1);
          const key = "group:" + JSON.stringify(prefix);
          const hidden = prefix
            .slice(0, -1)
            .some(
              (_, index) =>
                this.collapsed.indexOf("group:" + JSON.stringify(prefix.slice(0, index + 1))) !==
                -1,
            );
          if (!hidden)
            rows.push({
              group: true,
              key,
              name: path[i],
              indent: "　".repeat(i),
              collapsed: this.collapsed.indexOf(key) !== -1,
              count: this.results.filter((result) =>
                prefix.every((name, index) => result.path[index] === name),
              ).length,
            });
        }
        const hidden = path.some(
          (_, index) =>
            this.collapsed.indexOf("group:" + JSON.stringify(path.slice(0, index + 1))) !== -1,
        );
        if (!hidden)
          rows.push({ ...item, key: "test:" + item.id, indent: "　".repeat(path.length) });
        previous = path;
      });
      return rows;
    },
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
    if (suites.length === 0 || nodes.length === 0) {
      throw new Error("No device tests registered");
    }
    this.runner = createRunner(nodes, (state) => {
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
    toggleGroup(key) {
      this.collapsed =
        this.collapsed.indexOf(key) === -1
          ? this.collapsed.concat(key)
          : this.collapsed.filter((item) => item !== key);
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
  width: 100vw;
  height: 100vh;
  flex-direction: column;
  background-color: #202020;
}
.header {
  height: 14vh;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding-left: 3vw;
  padding-right: 3vw;
}
.title {
  color: #ffffff;
  font-size: 8vh;
}
.button,
.small-button {
  background-color: #356ca8;
  padding: 1vh 1.5vw;
}
.button-text {
  color: #ffffff;
  font-size: 5vh;
}
.summary {
  color: #dddddd;
  font-size: 5vh;
  margin-left: 3vw;
}
.list {
  width: 100vw;
  height: 65vh;
}
.card {
  margin: 1vh 2vw;
  background-color: #333333;
}
.row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding: 1vh 1.5vw;
}
.group {
  background-color: #414141;
}
.name {
  color: #ffffff;
  font-size: 5vh;
  width: 55vw;
}
.state {
  color: #dddddd;
  font-size: 5vh;
}
.details {
  padding: 8px;
}
.detail {
  color: #dddddd;
  font-size: 4.5vh;
}
.warning {
  color: #ffcc66;
  font-size: 4.5vh;
}
</style>
