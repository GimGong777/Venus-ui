<script setup lang="ts">
import { computed } from 'vue';
import { Delete, Plus } from '@element-plus/icons-vue';
import { ASSERTION_OPERATORS, ASSERTION_TYPE_OPTIONS, isAssertionType } from '@/api/apiDefinition';
import type { AssertionDef } from '@/api/types';

const props = withDefaults(defineProps<{ modelValue: AssertionDef[]; max?: number }>(), { max: 50 });

const emit = defineEmits<{ (e: 'update:modelValue', value: AssertionDef[]): void }>();

const full = computed(() => props.modelValue.length >= props.max);

function operatorsOf(type: string): readonly string[] {
  return isAssertionType(type) ? ASSERTION_OPERATORS[type] : [];
}

/** 只有 JSONPath 与响应头断言需要表达式 */
function needsExpression(type: string): boolean {
  return type === 'JSON_PATH' || type === 'HEADER';
}

/** EXISTS 只判断存在性，不需要期望值 */
function needsExpected(operator: string): boolean {
  return operator !== 'EXISTS';
}

function expressionPlaceholder(type: string): string {
  return ASSERTION_TYPE_OPTIONS.find((option) => option.value === type)?.expressionPlaceholder ?? '';
}

function updateRow(index: number, patch: Partial<AssertionDef>): void {
  emit(
    'update:modelValue',
    props.modelValue.map((row, i) => (i === index ? { ...row, ...patch } : row)),
  );
}

/** 切换断言类型：操作符不在新类型支持范围内时重置为第一个；表达式按需保留或清空 */
function changeType(index: number, type: string): void {
  if (!isAssertionType(type)) return;
  const row = props.modelValue[index];
  if (!row) return;
  const operators = ASSERTION_OPERATORS[type];
  updateRow(index, {
    type,
    operator: operators.includes(row.operator) ? row.operator : operators[0],
    expression: needsExpression(type) ? row.expression ?? '' : null,
  });
}

function addRow(): void {
  if (full.value) return;
  emit('update:modelValue', [
    ...props.modelValue,
    { type: 'STATUS_CODE', expression: null, operator: 'EQ', expected: '200' },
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
    <el-table :data="modelValue" size="small" border empty-text="暂无断言">
      <el-table-column label="类型" width="150">
        <template #default="{ row, $index }">
          <el-select :model-value="row.type" class="full" @update:model-value="(val: string) => changeType($index, val)">
            <el-option v-for="option in ASSERTION_TYPE_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
        </template>
      </el-table-column>
      <el-table-column label="表达式" min-width="170">
        <template #default="{ row, $index }">
          <el-input
            v-if="needsExpression(row.type)"
            :model-value="row.expression ?? ''"
            :placeholder="expressionPlaceholder(row.type)"
            @update:model-value="(val: string) => updateRow($index, { expression: val })"
          />
          <span v-else class="muted">—</span>
        </template>
      </el-table-column>
      <el-table-column label="操作符" width="150">
        <template #default="{ row, $index }">
          <el-select :model-value="row.operator" class="full" @update:model-value="(val: string) => updateRow($index, { operator: val })">
            <el-option v-for="operator in operatorsOf(row.type)" :key="operator" :label="operator" :value="operator" />
          </el-select>
        </template>
      </el-table-column>
      <el-table-column label="期望值" min-width="170">
        <template #default="{ row, $index }">
          <el-input
            :model-value="row.expected"
            :disabled="!needsExpected(row.operator)"
            :placeholder="needsExpected(row.operator) ? '期望值' : '存在性判断无需填写'"
            @update:model-value="(val: string) => updateRow($index, { expected: val })"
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
      <el-button link type="primary" :icon="Plus" :disabled="full" @click="addRow">添加断言</el-button>
      <span class="muted">{{ modelValue.length }}/{{ max }}</span>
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
  margin-top: 4px;
}
</style>
