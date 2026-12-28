<script setup lang="ts">
import { computed } from 'vue';
import { Delete, Plus } from '@element-plus/icons-vue';
import type { KeyValue } from '@/api/types';

const props = withDefaults(
  defineProps<{
    modelValue: KeyValue[];
    /** 是否显示“启用”列（Header / Query 需要；变量不需要） */
    enableable?: boolean;
    keyLabel?: string;
    valueLabel?: string;
    keyPlaceholder?: string;
    valuePlaceholder?: string;
    /** 最多行数，达到后禁用“添加” */
    max?: number;
    /** Key 是否必须唯一（变量名） */
    uniqueKey?: boolean;
  }>(),
  {
    enableable: true,
    keyLabel: 'Key',
    valueLabel: 'Value',
    keyPlaceholder: '请输入 Key',
    valuePlaceholder: '请输入 Value',
    max: 50,
    uniqueKey: false,
  },
);

const emit = defineEmits<{ (e: 'update:modelValue', value: KeyValue[]): void }>();

const full = computed(() => props.modelValue.length >= props.max);

function isDuplicate(key: string): boolean {
  const name = key.trim();
  if (!props.uniqueKey || !name) return false;
  return props.modelValue.filter((row) => row.key.trim() === name).length > 1;
}

function updateRow(index: number, patch: Partial<KeyValue>): void {
  emit(
    'update:modelValue',
    props.modelValue.map((row, i) => (i === index ? { ...row, ...patch } : row)),
  );
}

function addRow(): void {
  if (full.value) return;
  emit('update:modelValue', [...props.modelValue, { key: '', value: '', enabled: true }]);
}

function removeRow(index: number): void {
  emit(
    'update:modelValue',
    props.modelValue.filter((_, i) => i !== index),
  );
}
</script>

<template>
  <div class="kv-editor">
    <el-table :data="modelValue" size="small" border empty-text="暂无数据">
      <el-table-column v-if="enableable" label="启用" width="56" align="center">
        <template #default="{ row, $index }">
          <el-checkbox
            :model-value="row.enabled"
            @change="(val: string | number | boolean) => updateRow($index, { enabled: Boolean(val) })"
          />
        </template>
      </el-table-column>
      <el-table-column :label="keyLabel" min-width="170">
        <template #default="{ row, $index }">
          <el-input
            :model-value="row.key"
            :placeholder="keyPlaceholder"
            :class="{ 'kv-invalid': isDuplicate(row.key) }"
            @update:model-value="(val: string) => updateRow($index, { key: val })"
          />
        </template>
      </el-table-column>
      <el-table-column :label="valueLabel" min-width="220">
        <template #default="{ row, $index }">
          <el-input
            :model-value="row.value"
            :placeholder="valuePlaceholder"
            @update:model-value="(val: string) => updateRow($index, { value: val })"
          />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="60" align="center">
        <template #default="{ $index }">
          <el-button link type="danger" :icon="Delete" title="删除此行" @click="removeRow($index)" />
        </template>
      </el-table-column>
    </el-table>
    <div class="kv-footer">
      <el-button link type="primary" :icon="Plus" :disabled="full" @click="addRow">添加一行</el-button>
      <el-button v-if="modelValue.length" link :icon="Delete" @click="emit('update:modelValue', [])">清空</el-button>
      <span class="muted">{{ modelValue.length }}/{{ max }}</span>
    </div>
  </div>
</template>

<style scoped>
.kv-editor {
  width: 100%;
}

.kv-footer {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
}

.kv-footer :deep(.el-button + .el-button) {
  margin-left: 0;
}

/* Key 重复时输入框标红，保存时由校验给出具体提示 */
.kv-editor :deep(.kv-invalid .el-input__wrapper) {
  box-shadow: 0 0 0 1px var(--el-color-danger) inset;
}
</style>
