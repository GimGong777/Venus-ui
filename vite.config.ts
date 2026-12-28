import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  return {
    plugins: [vue()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5173,
      proxy: {
        // 开发时 /api 走代理，页面与接口同源；后端地址可用 VITE_API_TARGET 覆盖
        '/api': { target: env.VITE_API_TARGET || 'http://localhost:8080', changeOrigin: true },
      },
    },
    build: {
      outDir: 'dist', // 独立部署：dist 由静态服务器（或 yarn preview）托管，不打进后端 jar
      sourcemap: false, // source map 不随包发布
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        output: {
          // 框架与组件库单独分包，业务代码变更后这两块仍走浏览器缓存
          manualChunks: {
            vue: ['vue', 'vue-router', 'pinia'],
            'element-plus': ['element-plus', '@element-plus/icons-vue'],
          },
        },
      },
    },
  };
});
