<script setup lang="ts">
// 根组件只负责渲染路由出口并承载全局布局样式；登录页与业务页面（AppLayout）都由路由渲染
</script>

<template>
  <router-view />
</template>

<style>
html,
body,
#app {
  height: 100%;
  margin: 0;
}

body {
  font-family: 'Helvetica Neue', Helvetica, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', Arial, sans-serif;
  font-size: 14px;
  line-height: 1.5;
  color: var(--el-text-color-primary);
  background-color: var(--el-bg-color-page);
  -webkit-font-smoothing: antialiased;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

/* ---------- 页面通用布局 ---------- */
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* 撑满可视区域，各区域内部滚动（编辑器类页面使用） */
.page-fill {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* 列表页顶部工具栏：与原型一致的白底工具条卡片 */
.page > .toolbar:not(.card) {
  padding: 12px 16px;
  background: #fff;
  border: 1px solid #ebeef5;
  border-radius: 4px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.04);
  transition: box-shadow 0.2s ease;
}

.page > .toolbar:not(.card):hover {
  box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.06);
}

.card {
  background: #fff;
  border: 1px solid #ebeef5;
  border-radius: 4px;
  padding: 16px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.04);
  transition: box-shadow 0.2s ease;
}

.card:hover {
  box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.06);
}

.card-title {
  font-size: 16px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.flex-spacer {
  flex: 1;
}

.muted {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.mono {
  font-family: 'JetBrains Mono', 'Fira Code', Consolas, Monaco, monospace;
}

.ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.full {
  width: 100%;
}

.danger-text {
  color: var(--el-color-danger);
}

.success-text {
  color: var(--el-color-success);
}

.pre-block {
  margin: 0;
  padding: 8px 12px;
  max-height: 320px;
  overflow: auto;
  border: 1px solid #ebeef5;
  border-radius: 4px;
  background: var(--el-fill-color-light);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
