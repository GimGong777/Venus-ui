<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Back, Refresh } from '@element-plus/icons-vue';
import { HTTP_METHOD_TAG, isHttpMethod } from '@/api/apiDefinition';
import { getReport, getReportSteps } from '@/api/execution';
import { getErrorMessage } from '@/api/request';
import { uiActionLabel } from '@/api/uiCase';
import type { ReportDTO, ReportStepDTO, StepResultDTO } from '@/api/types';
import ScreenshotViewer from '@/components/ScreenshotViewer.vue';
import StatusTag from '@/components/StatusTag.vue';
import StepResultPanel from '@/components/StepResultPanel.vue';
import { routeParam } from '@/utils/common';
import { formatDateTime, formatDuration, formatPercent } from '@/utils/format';

/**
 * 报告详情：汇总卡片（请求数、成功 / 失败、断言通过率、耗时）+ 步骤列表（el-collapse）。
 * API 步骤复用 StepResultPanel（方法、URL、Header、Body、状态码、响应、断言、错误）；
 * UI 步骤展示动作、定位器、页面 URL、耗时、日志、错误，失败步骤显示截图（鉴权接口取图，可放大）。
 */
const route = useRoute();
const router = useRouter();
const projectId = computed(() => routeParam(route.params.projectId));
const reportId = computed(() => routeParam(route.params.reportId));

/** 报告步骤明细最多 200 步，超出分页 */
const PAGE_SIZE = 200;
/** 响应体入库上限 64KB */
const MAX_BODY_BYTES = 64 * 1024;

const report = ref<ReportDTO | null>(null);
const steps = ref<ReportStepDTO[]>([]);
const total = ref(0);
const page = ref(1);
const loading = ref(false);
const loadError = ref(false);
const loadErrorMessage = ref('');

const onlyFailed = ref(false);
const activeNames = ref<string[]>([]);

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = false;
  try {
    const [detail, stepPage] = await Promise.all([getReport(reportId.value), getReportSteps(reportId.value, page.value, PAGE_SIZE)]);
    if (detail.projectId !== projectId.value) throw new Error('该报告不属于当前项目');
    report.value = detail;
    steps.value = [...stepPage.list].sort((a, b) => a.sort - b.sort);
    total.value = stepPage.total;
  } catch (error) {
    report.value = null;
    steps.value = [];
    loadError.value = true;
    loadErrorMessage.value = getErrorMessage(error);
  } finally {
    loading.value = false;
  }
}

watch(reportId, load, { immediate: true });

const failedCount = computed(() => steps.value.filter((step) => step.status === 'FAILED').length);
const visibleSteps = computed(() => (onlyFailed.value ? steps.value.filter((step) => step.status === 'FAILED') : steps.value));

const uiStepCount = computed(() => steps.value.filter((step) => step.stepType === 'UI').length);
const failedLabel = computed(() => (uiStepCount.value > 0 ? '失败步骤' : '失败请求'));

function isActive(step: ReportStepDTO): boolean {
  return activeNames.value.includes(step.id);
}

function expandAll(): void {
  activeNames.value = visibleSteps.value.map((step) => step.id);
}

function collapseAll(): void {
  activeNames.value = [];
}

function onPageChange(): void {
  activeNames.value = [];
  void load();
}

const RESOURCE_LABELS: Record<string, string> = { API: '接口', SCENARIO: '场景', UI_CASE: 'UI 用例' };

function methodTagType(method: string | null): 'primary' | 'success' | 'info' | 'warning' | 'danger' {
  return method && isHttpMethod(method) ? HTTP_METHOD_TAG[method] : 'info';
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.values(value).every((item) => typeof item === 'string');
}

/** 报告里的请求头 / 响应头是 JSON 字符串 */
function parseHeaders(text: string | null): Record<string, string> {
  if (!text) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    return isStringRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** 调试结果带 truncated 标记；报告步骤没有该字段，按长度和截断后缀判断 */
function isTruncated(body: string | null): boolean {
  if (!body) return false;
  return body.length >= MAX_BODY_BYTES || body.trimEnd().endsWith('[truncated]');
}

/** 报告里的 API 步骤 → StepResultDTO，复用 StepResultPanel 展示 */
function toStepResult(step: ReportStepDTO): StepResultDTO {
  return {
    status: step.status,
    request: {
      method: step.method ?? '',
      url: step.url ?? '',
      headers: parseHeaders(step.requestHeaders),
      body: step.requestBody,
    },
    response:
      step.responseStatus === null
        ? null
        : {
            status: step.responseStatus,
            headers: parseHeaders(step.responseHeaders),
            body: step.responseBody ?? '',
            truncated: isTruncated(step.responseBody),
          },
    durationMs: step.durationMs ?? 0,
    assertions: step.assertionResult ?? [],
    extractors: [],
    errorMessage: step.errorMessage,
  };
}

function openTask(): void {
  const taskId = report.value?.taskId;
  if (taskId) void router.push({ name: 'execution-detail', params: { projectId: projectId.value, taskId } });
}

function back(): void {
  void router.push({ name: 'execution-list', params: { projectId: projectId.value } });
}
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <el-button :icon="Back" @click="back">返回</el-button>
      <span class="card-title">{{ report?.name || '报告详情' }}</span>
      <template v-if="report">
        <StatusTag :status="report.status" />
        <el-tag size="small" disable-transitions>{{ RESOURCE_LABELS[report.resourceType] ?? report.resourceType }}</el-tag>
        <el-button link type="primary" @click="openTask">查看所属任务</el-button>
      </template>
      <span class="flex-spacer" />
      <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
    </div>

    <div v-if="loadError" class="card">
      <el-result icon="error" title="报告加载失败" :sub-title="loadErrorMessage">
        <template #extra>
          <el-button type="primary" @click="back">返回列表</el-button>
          <el-button @click="load">重试</el-button>
        </template>
      </el-result>
    </div>

    <template v-else-if="report">
      <div class="card">
        <div class="summary-grid">
          <div class="stat">
            <div class="stat-value">{{ report.requestCount }}</div>
            <div class="stat-label">步骤数（场景 / UI 为步骤数，接口为 1）</div>
          </div>
          <div class="stat">
            <div class="stat-value success-text">{{ report.successCount }}</div>
            <div class="stat-label">成功</div>
          </div>
          <div class="stat">
            <div class="stat-value danger-text">{{ report.failedCount }}</div>
            <div class="stat-label">失败</div>
          </div>
          <div class="stat">
            <div class="stat-value">{{ formatPercent(report.assertionSuccessCount, report.assertionCount) }}</div>
            <div class="stat-label">断言通过率（{{ report.assertionSuccessCount }} / {{ report.assertionCount }}）</div>
          </div>
          <div class="stat">
            <div class="stat-value">{{ formatDuration(report.durationMs) }}</div>
            <div class="stat-label">耗时</div>
          </div>
        </div>
        <el-descriptions :column="3" size="small" class="report-meta">
          <el-descriptions-item label="开始时间">{{ formatDateTime(report.startTime) || '—' }}</el-descriptions-item>
          <el-descriptions-item label="结束时间">{{ formatDateTime(report.endTime) || '—' }}</el-descriptions-item>
          <el-descriptions-item label="生成时间">{{ formatDateTime(report.createTime) }}</el-descriptions-item>
        </el-descriptions>
        <el-alert v-if="report.message" type="warning" :title="report.message" :closable="false" show-icon />
      </div>

      <div class="card">
        <div class="toolbar step-toolbar">
          <span class="card-title">步骤明细</span>
          <span class="muted">共 {{ total }} 步，本页 {{ steps.length }} 步</span>
          <span v-if="failedCount" class="danger-text">{{ failedLabel }} {{ failedCount }}</span>
          <el-switch v-model="onlyFailed" active-text="只看失败" @change="collapseAll" />
          <span class="flex-spacer" />
          <el-button link type="primary" @click="expandAll">全部展开</el-button>
          <el-button link @click="collapseAll">全部收起</el-button>
        </div>

        <el-empty v-if="!loading && visibleSteps.length === 0" :description="onlyFailed ? `没有${failedLabel}` : '该报告没有步骤明细'" />
        <el-collapse v-else v-model="activeNames" class="step-collapse">
          <el-collapse-item v-for="step in visibleSteps" :key="step.id" :name="step.id">
            <template #title>
              <span class="step-index">{{ step.sort }}</span>
              <span class="step-name ellipsis">{{ step.name }}</span>
              <el-tag :type="step.stepType === 'UI' ? 'warning' : 'info'" size="small" disable-transitions>
                {{ step.stepType === 'UI' ? 'UI' : 'API' }}
              </el-tag>
              <template v-if="step.stepType === 'API'">
                <el-tag :type="methodTagType(step.method)" size="small" disable-transitions class="mono">{{ step.method }}</el-tag>
                <span class="muted mono ellipsis step-url">{{ step.url }}</span>
              </template>
              <template v-else>
                <span class="step-action">{{ uiActionLabel(step.action) }}</span>
                <span class="muted mono ellipsis step-url">{{ step.selector || step.pageUrl }}</span>
              </template>
              <StatusTag :status="step.status" size="small" />
              <span class="muted">{{ formatDuration(step.durationMs) }}</span>
            </template>

            <!-- 内容只在展开时渲染，步骤多时避免一次性渲染全部请求 / 响应 -->
            <StepResultPanel v-if="isActive(step) && step.stepType === 'API'" :result="toStepResult(step)" :default-active="[]" />
            <div v-else-if="isActive(step)" class="ui-step">
              <el-descriptions :column="2" size="small" border>
                <el-descriptions-item label="动作">{{ uiActionLabel(step.action) }}</el-descriptions-item>
                <el-descriptions-item label="定位器">
                  <span class="mono">{{ step.selector || '—' }}</span>
                </el-descriptions-item>
                <el-descriptions-item label="页面 URL" :span="2">
                  <span class="mono">{{ step.pageUrl || '—' }}</span>
                </el-descriptions-item>
                <el-descriptions-item v-if="step.errorMessage" label="错误" :span="2">
                  <span class="danger-text">{{ step.errorMessage }}</span>
                </el-descriptions-item>
              </el-descriptions>
              <div class="block-title">日志（含 e2e 错误码与 AI 步骤的回放决策）</div>
              <pre class="pre-block log-block">{{ step.log || '（无日志）' }}</pre>
              <div class="block-title">截图</div>
              <!-- 失败步骤、或成功但有截图（设置了“成功后截图” / 截图动作）时显示；取不到图时组件内显示“截图不可用” -->
              <ScreenshotViewer
                v-if="step.screenshotPath || step.status === 'FAILED'"
                :report-id="report.id"
                :step-id="step.id"
                :alt="`步骤 ${step.sort} 截图`"
              />
              <div v-else class="muted">该步骤没有截图</div>
            </div>
          </el-collapse-item>
        </el-collapse>

        <el-pagination
          v-if="total > PAGE_SIZE"
          v-model:current-page="page"
          :total="total"
          :page-size="PAGE_SIZE"
          layout="total, prev, pager, next"
          background
          class="pagination"
          @current-change="onPageChange"
        />
      </div>
    </template>

    <div v-else-if="!loading" class="card">
      <el-empty description="暂无报告信息" />
    </div>
  </div>
</template>

<style scoped>
.summary-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 12px;
  margin-bottom: 12px;
}

.stat {
  padding: 12px 16px;
  border: 1px solid #ebeef5;
  border-radius: 4px;
  background: var(--el-fill-color-light);
}

.stat-value {
  font-size: 24px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--el-text-color-primary);
}

.stat-label {
  margin-top: 2px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.report-meta {
  margin-bottom: 8px;
}

.step-toolbar {
  margin-bottom: 8px;
}

.step-collapse {
  --el-collapse-header-font-size: 13px;
}

.step-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  margin-right: 8px;
  border-radius: 50%;
  background: var(--el-fill-color);
  font-size: 12px;
  color: var(--el-text-color-regular);
  flex: none;
}

.step-name {
  max-width: 200px;
  margin-right: 8px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.step-action {
  margin-right: 8px;
  font-size: 12px;
  color: var(--el-text-color-regular);
}

.step-url {
  max-width: 320px;
  margin-right: 8px;
}

.step-collapse :deep(.el-tag) {
  margin-right: 8px;
}

.step-collapse :deep(.el-collapse-item__header) {
  gap: 4px;
}

.step-collapse :deep(.el-collapse-item__header > .el-icon) {
  margin-left: auto;
}

.block-title {
  margin: 8px 0 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.log-block {
  margin-bottom: 8px;
}

.pagination {
  justify-content: flex-end;
  margin-top: 12px;
}
</style>
