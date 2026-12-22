import { defineApp } from '@openfalcon/sdk'
import manifest from '../manifest.openfalcon.json'
import CounterPage from './pages/index.vue'

export default defineApp({
  name: manifest.appName,
  version: manifest.version,
  pages: {
    index: async () => CounterPage
  }
})
