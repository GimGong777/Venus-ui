<script setup lang="ts">
import { computed } from 'vue';
import { Delete, Plus } from '@element-plus/icons-vue';
import { EXTRACTOR_TYPE_OPTIONS, isExtractorType } from '@/api/apiDefinition';
import type { ExtractorDef } from '@/api/types';

const props = withDefaults(defineProps<{ modelValue: ExtractorDef[]; max?: number }>(), { max: 50 });

const emit = defineEmits<{ (e: 'update:modelValue', value: ExtractorDef[]): void }>();

const full = computed(() => props.modelValue.length >= props.max);

/** 花括号写法放在脚本里，避免被模板当成插值解析 */
const HINT = '“必须”勾选后，提取不到结果即判定步骤失败；提取的变量供后续步骤通过 {{变量名}} 引用';

function placeholderOf(type: string): string {
  return EXTRACTOR_TYPE_OPTIONS.find((option) => option.value === type)?.placeholder ?? '';
}

function changeType(index: number, type: string): void {
  if (!isExtractorType(type)) return;
  updateRow(index, { type });
}

function updateRow(index: number, patch: Partial<ExtractorDef>): void {
  emit(
    'update:modelValue',
    props.modelValue.map((row, i) => (i === index ? { ...row, ...patch } : row)),
  );
}

function addRow(): void {
  if (full.value) return;
  emit('update:modelValue', [
    ...props.modelValue,
    { name: '', type: 'JSON_PATH', expression: '', required: true },
  ]);
}

function removeRow(index: number): void {
  emit(
    'update:modelValue',
    props.modelValue.filter((_, i) => i !== index),
  );
}
</script>

<template>
  <div class="rule-editor">
    <el-table :data="modelValue" size="small" border empty-text="暂无提取规则">
      <el-table-column label="变量名" min-width="150">
        <template #default="{ row, $index }">
          <el-input
            :model-value="row.name"
            placeholder="如 token"
            @update:model-value="(val: string) => updateRow($index, { name: val })"
          />
        </template>
      </el-table-column>
      <el-table-column label="类型" width="140">
        <template #default="{ row, $index }">
          <el-select :model-value="row.type" class="full" @update:model-value="(val: string) => changeType($index, val)">
            <el-option v-for="option in EXTRACTOR_TYPE_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
        </template>
      </el-table-column>
      <el-table-column label="表达式" min-width="200">
        <template #default="{ row, $index }">
          <el-input
            :model-value="row.expression"
            :placeholder="placeholderOf(row.type)"
            @update:model-value="(val: string) => updateRow($index, { expression: val })"
          />
        </template>
      </el-table-column>
      <el-table-column label="必须" width="70" align="center">
        <template #default="{ row, $index }">
          <el-checkbox
            :model-value="row.required"
            @change="(val: string | number | boolean) => updateRow($index, { required: Boolean(val) })"
          />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="60" align="center">
        <template #default="{ $index }">
          <el-button link type="danger" :icon="Delete" title="删除此行" @click="removeRow($index)" />
        </template>
      </el-table-column>
    </el-table>
    <div class="rule-footer">
      <el-button link type="primary" :icon="Plus" :disabled="full" @click="addRow">添加提取规则</el-button>
      <span class="muted">{{ HINT }}</span>
    </div>
  </div>
</template>

<style scoped>
.rule-editor {
  width: 100%;
}

.rule-footer {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  margin-top: 4px;
}
</style>
