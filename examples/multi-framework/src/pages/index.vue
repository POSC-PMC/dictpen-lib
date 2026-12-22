<template>
  <div class="screen">
    <div class="menu">
      <div class="action" @click="decrement">
        <text class="action-label">减一</text>
      </div>
    </div>
    <div class="summary">
      <text class="title">共享计数器</text>
      <text class="count">{{ count }}</text>
      <text class="hint">范围 0–99 · 仅内存状态</text>
      <div class="reset" @click="reset">
        <text class="reset-label">归零</text>
      </div>
    </div>
    <div class="menu">
      <div class="action" @click="increment">
        <text class="action-label">加一</text>
      </div>
    </div>
  </div>
</template>

<script>
import { INITIAL_COUNT, stepCount } from '../counter.js'

export default {
  data() {
    return { count: INITIAL_COUNT }
  },
  methods: {
    decrement() {
      this.count = stepCount(this.count, -1)
    },
    increment() {
      this.count = stepCount(this.count, 1)
    },
    reset() {
      this.count = INITIAL_COUNT
    }
  }
}
</script>

<style>
.screen {
  width: 100vw;
  height: 100vh;
  flex-direction: row;
  align-items: center;
  justify-content: space-around;
  background-color: #14212b;
}
.menu {
  width: 22vw;
  align-items: center;
  justify-content: center;
}
.action {
  width: 20vw;
  height: 64vh;
  align-items: center;
  justify-content: center;
  border-radius: 4vh;
  background-color: #31516a;
}
.action-label {
  color: #ffffff;
  font-size: 10vh;
}
.summary {
  width: 48vw;
  align-items: center;
  justify-content: center;
}
.title {
  color: #bfd9e8;
  font-size: 7vh;
}
.count {
  color: #9af0b5;
  font-size: 25vh;
  margin-top: 2vh;
}
.hint {
  color: #dce6eb;
  font-size: 5vh;
  margin-top: 2vh;
}
.reset {
  width: 24vw;
  height: 16vh;
  margin-top: 5vh;
  align-items: center;
  justify-content: center;
  border-radius: 3vh;
  background-color: #273d4f;
}
.reset-label {
  color: #ffffff;
  font-size: 7vh;
}
</style>
