import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const pages = ['index.html', 'student.html', 'teacherMonitor.html']

export default defineConfig({
  build: {
    rolldownOptions: {
      input: pages.map((page) => fileURLToPath(new URL(page, import.meta.url))),
    },
  },
})
