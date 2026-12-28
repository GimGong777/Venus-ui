<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { CircleCheck, Loading, Refresh } from '@element-plus/icons-vue';
import { getErrorMessage } from '@/api/request';
import { getUiRuntimeStatus } from '@/api/uiRuntime';
import type { UiRuntimeStatus } from '@/api/types';

/**
 * UI 运行时状态提示：加载 /api/ui/runtime-status。
 * - 未就绪（ready=false）：el-alert 列出 fail / warn 的检查项及安装步骤，并禁用“调试”；
 * - 就绪但有 warn：提示警告项；
 * - 全部通过：一行简短状态。
 * 对外暴露 ready / agentEnabled（同时通过 change 事件通知父组件），供 UiCaseEditorView 使用。
 */
const emit = defineEmits<{ (e: 'change', payload: { ready: boolean; agentEnabled: boolean }): void }>();

/** 安装步骤来自概要设计 11.2（应用主机上执行一次） */
const INSTALL_STEPS = [
  'mkdir -p data/e2e/runtime && cd data/e2e/runtime',
  'npm init -y',
  'npm install --save-exact e2e@0.25.0 @e2e-dev/web@0.17.0',
  'node node_modules/@e2e-dev/web/dist/bin.js install chromium',
  'node node_modules/e2e/dist/cli/bin.js --version',
];

const status = ref<UiRuntimeStatus | null>(null);
const loading = ref(true);
const loadError = ref<string | null>(null);

const ready = computed(() => status.value?.ready === true);
const agentEnabled = computed(() => status.value?.agentEnabled === true);

const failedChecks = computed(() => (status.value?.checks ?? []).filter((check) => check.status === 'fail'));
const warnedChecks = computed(() => (status.value?.checks ?? []).filter((check) => check.status === 'warn'));

const summary = computed(() => {
  const parts: string[] = [];
  if (status.value?.nodeVersion) parts.push(`Node ${status.value.nodeVersion}`);
  if (status.value?.e2eVersion) parts.push(`e2e ${status.value.e2eVersion}`);
  parts.push(agentEnabled.value ? 'AI 步骤已启用' : 'AI 步骤未启用');
  return parts.join(' · ');
});

function notify(): void {
  emit('change', { ready: ready.value, agentEnabled: agentEnabled.value });
}

async function refresh(): Promise<void> {
  loading.value = true;
  try {
    status.value = await getUiRuntimeStatus();
    loadError.value = null;
  } catch (error) {
    status.value = null;
    loadError.value = getErrorMessage(error);
  } finally {
    loading.value = false;
    notify();
  }
}

onMounted(refresh);

defineExpose({ ready, agentEnabled, status, refresh });
</script>

<template>
  <div class="runtime-banner">
    <div v-if="loading && !status && !loadError" class="runtime-line muted">
      <el-icon class="is-loading"><Loading /></el-icon>
      <span>正在检查 UI 运行时状态…</span>
    </div>

    <el-alert v-else-if="loadError" type="error" :closable="false" show-icon class="runtime-alert">
      <template #title>
        <span>无法获取 UI 运行时状态：{{ loadError }}</span>
        <el-button link type="primary" size="small" :icon="Refresh" class="retry-btn" @click="refresh">重试</el-button>
      </template>
    </el-alert>

    <el-alert v-else-if="!ready" type="error" :closable="false" show-icon class="runtime-alert">
      <template #title>UI 运行时未就绪，暂时无法调试和执行 UI 用例</template>
      <div class="runtime-detail">
        <div v-for="check in failedChecks" :key="check.id" class="check-item">
          <el-tag type="danger" size="small" disable-transitions>{{ check.label }}</el-tag>
          <span>{{ check.message || '检查未通过' }}</span>
        </div>
        <div v-for="check in warnedChecks" :key="`warn-${check.id}`" class="check-item">
          <el-tag type="warning" size="small" disable-transitions>{{ check.label }}</el-tag>
          <span>{{ check.message || '需要注意' }}</span>
        </div>
        <div class="install-title">安装步骤（在应用主机的 e2e 运行时目录执行一次）：</div>
        <pre class="pre-block install-steps">{{ INSTALL_STEPS.join('\n') }}</pre>
        <div class="muted">安装完成后点击“重新检查”；AI 步骤还需开启 venus.ui.agent.enabled 并配置模型 base-url、model、api-key。</div>
        <el-button size="small" class="retry-btn" :icon="Refresh" @click="refresh">重新检查</el-button>
      </div>
    </el-alert>

    <el-alert v-else-if="warnedChecks.length" type="warning" :closable="false" show-icon class="runtime-alert">
      <template #title>
        <span>UI 运行时可用，但有 {{ warnedChecks.length }} 项需要注意</span>
        <el-button link type="primary" size="small" class="retry-btn" @click="refresh">重新检查</el-button>
      </template>
      <div class="runtime-detail">
        <div v-for="check in warnedChecks" :key="check.id" class="check-item">
          <el-tag type="warning" size="small" disable-transitions>{{ check.label }}</el-tag>
          <span>{{ check.message || '需要注意' }}</span>
        </div>
      </div>
    </el-alert>

    <div v-else class="runtime-line runtime-ok">
      <el-icon><CircleCheck /></el-icon>
      <span>UI 运行时已就绪：{{ summary }}</span>
      <el-button link type="primary" size="small" class="retry-btn" @click="refresh">重新检查</el-button>
    </div>
  </div>
</template>

<style scoped>
.runtime-banner {
  width: 100%;
}

.runtime-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 10px;
  border-radius: 4px;
  font-size: 13px;
}

.runtime-ok {
  color: var(--el-color-success);
  background: var(--el-color-success-light-9);
}

.runtime-alert {
  width: 100%;
  align-items: flex-start;
}

.runtime-detail {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 6px;
  font-size: 13px;
  color: var(--el-text-color-regular);
}

.check-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.check-item .el-tag {
  flex: none;
}

.install-title {
  margin-top: 4px;
  font-weight: 600;
}

.install-steps {
  max-height: 140px;
  color: var(--el-text-color-primary);
}

.retry-btn {
  margin-left: 8px;
}
</style>
