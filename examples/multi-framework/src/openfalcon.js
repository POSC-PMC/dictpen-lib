import { defineApp } from '@openfalcon/sdk'
import manifest from '../manifest.openfalcon.json'

export default defineApp({
  name: manifest.appName,
  version: manifest.version,
  pages: {
    index: () => import('./pages/index.vue')
  }
})
