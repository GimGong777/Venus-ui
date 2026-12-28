<script setup lang="ts">
import { computed } from 'vue';
import { ElMessage } from 'element-plus';
import { MagicStick, Minus } from '@element-plus/icons-vue';
import { parseJsonSafe } from '@/utils/common';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    /** JSON：须为合法 JSON；FORM：须为 JSON 对象；RAW：原样字符串，不做校验 */
    mode?: 'JSON' | 'FORM' | 'RAW';
    /** 文本域最小行数 */
    rows?: number;
    placeholder?: string;
  }>(),
  { mode: 'JSON', rows: 8, placeholder: '' },
);

const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>();

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** null 表示无需提示：RAW 模式或内容为空 */
const error = computed<string | null>(() => {
  if (props.mode === 'RAW' || !props.modelValue.trim()) return null;
  const parsed = parseJsonSafe(props.modelValue);
  if (!parsed.ok) return `不是合法的 JSON：${parsed.error}`;
  if (props.mode === 'FORM' && !isPlainObject(parsed.value)) return '表单请求体必须是 JSON 对象，如 {"page": "1"}';
  return null;
});

const statusText = computed(() => {
  if (props.mode === 'RAW') return '原始文本，原样发送';
  if (!props.modelValue.trim()) return '空';
  return error.value ?? (props.mode === 'FORM' ? '合法的 JSON 对象' : '合法 JSON');
});

function update(value: string): void {
  emit('update:modelValue', value);
}

function parsedValue(): unknown | undefined {
  if (!props.modelValue.trim()) return undefined;
  const parsed = parseJsonSafe(props.modelValue);
  if (!parsed.ok) {
    ElMessage.warning('内容不是合法 JSON，无法格式化');
    return undefined;
  }
  return parsed.value;
}

function formatJson(): void {
  const value = parsedValue();
  if (value !== undefined) update(JSON.stringify(value, null, 2));
}

function minifyJson(): void {
  const value = parsedValue();
  if (value !== undefined) update(JSON.stringify(value));
}
</script>

<template>
  <div class="json-editor">
    <div v-if="mode !== 'RAW'" class="json-toolbar">
      <span class="json-status" :class="{ 'json-invalid': error !== null, 'json-valid': error === null && modelValue.trim() !== '' }">
        {{ statusText }}
      </span>
      <span class="flex-spacer" />
      <el-button link type="primary" size="small" :icon="MagicStick" @click="formatJson">格式化 JSON</el-button>
      <el-button link size="small" :icon="Minus" @click="minifyJson">压缩</el-button>
    </div>
    <el-input
      :model-value="modelValue"
      type="textarea"
      class="mono"
      :autosize="{ minRows: rows, maxRows: 24 }"
      :placeholder="placeholder"
      :class="{ 'json-invalid-input': error !== null }"
      spellcheck="false"
      @update:model-value="update"
    />
  </div>
</template>

<style scoped>
.json-editor {
  width: 100%;
}

.json-toolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;
}

.json-toolbar :deep(.el-button + .el-button) {
  margin-left: 0;
}

.json-status {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.json-valid {
  color: var(--el-color-success);
}

.json-invalid,
.json-invalid-input :deep(.el-textarea__inner) {
  color: var(--el-color-danger);
}
</style>
