<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { Loading, PictureRounded } from '@element-plus/icons-vue';
import { getReportScreenshot } from '@/api/execution';
import type { Id } from '@/api/types';

/**
 * 步骤截图展示，两种来源二选一：
 * - base64：调试结果里的 screenshotBase64（data URL），直接展示；
 * - reportId + stepId：报告页通过需要 Bearer token 的接口取图。该接口 <img src> 带不了 token，
 *   所以用 axios 以 blob 取回后生成 object URL，组件卸载或切换图片时 revokeObjectURL。
 * 取不到图时显示“截图不可用”。
 */
const props = defineProps<{
  base64?: string | null;
  reportId?: Id | null;
  stepId?: Id | null;
  alt?: string;
}>();

type State = 'loading' | 'ready' | 'unavailable';

const src = ref<string | null>(null);
const state = ref<State>('loading');

let objectUrl: string | null = null;
let requestSeq = 0;

function revoke(): void {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = null;
}

/** 后端约定返回 data URL；兼容只给 Base64 的情况 */
function toDataUrl(value: string): string {
  return value.startsWith('data:') ? value : `data:image/png;base64,${value}`;
}

async function load(): Promise<void> {
  const seq = ++requestSeq;
  revoke();
  src.value = null;

  if (props.base64) {
    src.value = toDataUrl(props.base64);
    state.value = 'ready';
    return;
  }
  if (!props.reportId || !props.stepId) {
    state.value = 'unavailable';
    return;
  }

  state.value = 'loading';
  try {
    const blob = await getReportScreenshot(props.reportId, props.stepId);
    if (seq !== requestSeq) return;
    if (!(blob instanceof Blob) || !blob.type.startsWith('image/')) {
      state.value = 'unavailable';
      return;
    }
    objectUrl = URL.createObjectURL(blob);
    src.value = objectUrl;
    state.value = 'ready';
  } catch {
    if (seq !== requestSeq) return;
    state.value = 'unavailable';
  }
}

watch(() => [props.base64, props.reportId, props.stepId], load, { immediate: true });
onBeforeUnmount(revoke);
</script>

<template>
  <div class="screenshot-viewer">
    <el-image
      v-if="state === 'ready' && src"
      :src="src"
      :alt="alt || '步骤截图'"
      :preview-src-list="[src]"
      fit="contain"
      preview-teleported
      hide-on-click-modal
      class="screenshot"
    />
    <div v-else-if="state === 'loading'" class="screenshot-placeholder">
      <el-icon class="is-loading"><Loading /></el-icon>
      <span>截图加载中…</span>
    </div>
    <div v-else class="screenshot-placeholder">
      <el-icon><PictureRounded /></el-icon>
      <span>截图不可用</span>
    </div>
  </div>
</template>

<style scoped>
.screenshot {
  display: block;
  width: 100%;
  max-width: 720px;
  height: 240px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  background: var(--el-fill-color-light);
}

.screenshot-placeholder {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 160px;
  height: 32px;
  padding: 0 12px;
  border: 1px dashed var(--el-border-color);
  border-radius: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-lighter);
}
</style>
