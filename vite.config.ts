import { defineConfig } from 'vite'

// base: './' -> relative asset paths so the build works from any sub-path,
// e.g. https://USERNAME.github.io/detonation-terminal/
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
    cssMinify: true,
  },
})
