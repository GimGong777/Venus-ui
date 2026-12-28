<script setup lang="ts">
import { computed, ref } from 'vue';
import type { StepResultDTO } from '@/api/types';
import StatusTag from '@/components/StatusTag.vue';
import { parseJsonSafe } from '@/utils/common';
import { formatDuration } from '@/utils/format';

/**
 * 接口步骤结果面板（el-collapse）：请求、响应、断言、提取。
 * 用于接口调试结果，以及报告里的 API 步骤（由父组件把 ReportStepDTO 转成 StepResultDTO）。
 */
const props = withDefaults(defineProps<{ result: StepResultDTO; defaultActive?: string[] }>(), {
  defaultActive: () => ['response', 'request', 'assertions', 'extractors'],
});

interface HeaderRow {
  key: string;
  value: string;
}

const activeNames = ref<string[]>([...props.defaultActive]);
const pretty = ref(true);

function toRows(record: Record<string, string> | null | undefined): HeaderRow[] {
  return Object.entries(record ?? {}).map(([key, value]) => ({ key, value }));
}

const requestHeaderRows = computed(() => toRows(props.result.request.headers));
const responseHeaderRows = computed(() => toRows(props.result.response?.headers));
const passedAssertions = computed(() => props.result.assertions.filter((item) => item.passed).length);
const successExtractors = computed(() => props.result.extractors.filter((item) => item.success).length);

/** 响应体入库上限 64KB：调试结果带 truncated 标记；报告步骤按长度判断 */
const truncated = computed(() => {
  const response = props.result.response;
  if (!response) return false;
  return response.truncated || response.body.length >= 64 * 1024;
});

const statusClass = computed(() => {
  const code = props.result.response?.status;
  if (code === undefined) return '';
  if (code >= 400) return 'danger-text';
  if (code >= 300) return 'warning-text';
  if (code >= 200) return 'success-text';
  return '';
});

/** 尽量美化 JSON；解析失败（如已截断）时原样展示 */
function displayBody(text: string | null | undefined): string {
  if (!text) return '';
  if (!pretty.value) return text;
  const parsed = parseJsonSafe(text);
  return parsed.ok ? JSON.stringify(parsed.value, null, 2) : text;
}

const responseBodyText = computed(() => displayBody(props.result.response?.body));
const requestBodyText = computed(() => displayBody(props.result.request.body));
</script>

<template>
  <div class="step-result">
    <div class="result-header">
      <StatusTag :status="result.status" />
      <span>状态码 <b :class="statusClass">{{ result.response?.status ?? '—' }}</b></span>
      <span>耗时 <b>{{ formatDuration(result.durationMs) }}</b></span>
      <el-tag v-if="truncated" type="warning" size="small" disable-transitions>响应体超过 64KB，已截断</el-tag>
      <span class="flex-spacer" />
      <el-switch v-model="pretty" size="small" active-text="格式化 JSON" />
    </div>

    <el-alert v-if="result.errorMessage" type="error" :title="result.errorMessage" :closable="false" show-icon class="result-error" />

    <el-collapse v-model="activeNames" class="result-collapse">
      <el-collapse-item name="response">
        <template #title>响应体</template>
        <template v-if="result.response">
          <pre class="pre-block">{{ responseBodyText || '（空响应体）' }}</pre>
          <div class="block-title">响应头</div>
          <el-table :data="responseHeaderRows" size="small" border empty-text="无响应头">
            <el-table-column prop="key" label="名称" min-width="200" show-overflow-tooltip />
            <el-table-column prop="value" label="值" min-width="300" show-overflow-tooltip />
          </el-table>
        </template>
        <div v-else class="muted">没有收到响应（请求超时、连接失败或变量未定义）</div>
      </el-collapse-item>

      <el-collapse-item name="request">
        <template #title>
          请求
          <span class="mono muted request-line">{{ result.request.method }} {{ result.request.url }}</span>
        </template>
        <div class="block-title">请求体</div>
        <pre class="pre-block">{{ requestBodyText || '（无请求体）' }}</pre>
        <div class="block-title">请求头</div>
        <el-table :data="requestHeaderRows" size="small" border empty-text="无请求头">
          <el-table-column prop="key" label="名称" min-width="200" show-overflow-tooltip />
          <el-table-column prop="value" label="值" min-width="300" show-overflow-tooltip />
        </el-table>
      </el-collapse-item>

      <el-collapse-item name="assertions">
        <template #title>
          断言
          <span class="muted">{{ passedAssertions }}/{{ result.assertions.length }} 通过</span>
        </template>
        <el-table :data="result.assertions" size="small" border empty-text="未配置断言">
          <el-table-column label="结果" width="80" align="center">
            <template #default="{ row }">
              <el-tag :type="row.passed ? 'success' : 'danger'" size="small" disable-transitions>
                {{ row.passed ? '通过' : '失败' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="type" label="类型" width="140" show-overflow-tooltip />
          <el-table-column prop="operator" label="操作符" width="120" />
          <el-table-column prop="expected" label="期望值" min-width="120" show-overflow-tooltip />
          <el-table-column prop="actual" label="实际值" min-width="120" show-overflow-tooltip />
          <el-table-column prop="message" label="说明" min-width="220" show-overflow-tooltip />
        </el-table>
      </el-collapse-item>

      <el-collapse-item name="extractors">
        <template #title>
          提取
          <span class="muted">{{ successExtractors }}/{{ result.extractors.length }} 成功</span>
        </template>
        <el-table :data="result.extractors" size="small" border empty-text="未配置提取规则">
          <el-table-column label="结果" width="80" align="center">
            <template #default="{ row }">
              <el-tag :type="row.success ? 'success' : 'danger'" size="small" disable-transitions>
                {{ row.success ? '成功' : '失败' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="name" label="变量名" min-width="140" show-overflow-tooltip />
          <el-table-column prop="value" label="提取值" min-width="200" show-overflow-tooltip />
          <el-table-column prop="message" label="说明" min-width="220" show-overflow-tooltip />
        </el-table>
      </el-collapse-item>
    </el-collapse>
  </div>
</template>

<style scoped>
.result-header {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--el-text-color-regular);
}

.result-header b {
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.result-error {
  margin-bottom: 8px;
}

.result-collapse {
  --el-collapse-header-font-size: 13px;
}

.request-line {
  margin-left: 8px;
  font-size: 12px;
}

.block-title {
  margin: 4px 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.pre-block {
  margin-bottom: 8px;
}

.success-text {
  color: var(--el-color-success);
}

.warning-text {
  color: var(--el-color-warning);
}
</style>
