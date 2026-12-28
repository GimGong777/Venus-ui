<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { Back, Refresh, VideoPause } from '@element-plus/icons-vue';
import { getTaskReport, stopExecTask } from '@/api/execution';
import { getErrorMessage } from '@/api/request';
import type { ExecTaskDTO, Id, TaskReportDTO } from '@/api/types';
import StatusTag from '@/components/StatusTag.vue';
import { isFinalTaskStatus, useExecutionStore } from '@/store/execution';
import { confirmAction, routeParam } from '@/utils/common';
import { durationBetween, formatDateTime, formatDuration, formatPercent } from '@/utils/format';

/**
 * 任务详情：顶部状态、进度（成功 / 失败 / 总数）、停止按钮；任务项表格（资源名、类型、状态、报告链接、错误）。
 * 任务未结束（PENDING / RUNNING）时每 2s 轮询，进入终态后停止，并自动加载一次汇总报告。
 */
const route = useRoute();
const router = useRouter();
const executionStore = useExecutionStore();

const projectId = computed(() => routeParam(route.params.projectId));
const taskId = computed(() => routeParam(route.params.taskId));

/** 只认当前路由对应的那份任务数据（store 里可能残留上一个任务的） */
const task = computed<ExecTaskDTO | null>(() =>
  executionStore.task && executionStore.task.id === taskId.value ? executionStore.task : null,
);
const polling = computed(() => executionStore.polling);
const isFinal = computed(() => task.value !== null && isFinalTaskStatus(task.value.status));

const loading = ref(false);
const loadError = ref(false);
const loadErrorMessage = ref('');

const finishedCount = computed(() => (task.value ? task.value.success + task.value.failed : 0));
const skippedCount = computed(() => task.value?.items.filter((item) => item.status === 'SKIPPED').length ?? 0);

const progressPercent = computed(() => {
  const current = task.value;
  if (!current || current.total === 0) return 0;
  return Math.round((finishedCount.value / current.total) * 100);
});

const progressStatus = computed(() => {
  const status = task.value?.status;
  if (status === 'SUCCESS') return 'success';
  if (status === 'FAILED') return 'exception';
  return undefined;
});

const durationMs = computed(() => durationBetween(task.value?.startTime, task.value?.endTime));

let initSeq = 0;

async function init(): Promise<void> {
  const seq = ++initSeq;
  const id = taskId.value;
  executionStore.stopPolling();
  // 切换到另一个任务时清掉上一个任务的汇总报告
  summary.value = null;
  loading.value = true;
  loadError.value = false;
  try {
    const latest = await executionStore.loadTask(id);
    if (seq !== initSeq) return;
    if (!isFinalTaskStatus(latest.status)) executionStore.startPolling(id);
  } catch (error) {
    if (seq !== initSeq) return;
    loadError.value = true;
    loadErrorMessage.value = getErrorMessage(error);
  } finally {
    if (seq === initSeq) loading.value = false;
  }
}

watch(taskId, init, { immediate: true });
onBeforeUnmount(() => executionStore.stopPolling());

async function stopTask(): Promise<void> {
  const current = task.value;
  if (!current) return;
  const confirmed = await confirmAction(
    `确定停止任务“${current.name}”吗？正在执行的步骤完成后停止，后续任务项将被跳过。`,
    '停止任务',
    { confirmButtonText: '停止' },
  );
  if (!confirmed) return;
  try {
    await stopExecTask(current.id);
    ElMessage.success('已发送停止请求');
    await executionStore.loadTask(current.id);
  } catch {
    // 请求层已提示
  }
}

// ---------------------------------------------------------------------------
// 汇总报告
// ---------------------------------------------------------------------------

const summary = ref<TaskReportDTO | null>(null);
const summaryLoading = ref(false);
const showSummary = ref(false);

async function loadSummary(): Promise<void> {
  const id = taskId.value;
  summaryLoading.value = true;
  try {
    const result = await getTaskReport(id);
    if (id === taskId.value) summary.value = result;
  } catch {
    if (id === taskId.value) summary.value = null;
  } finally {
    summaryLoading.value = false;
  }
}

function toggleSummary(): void {
  showSummary.value = !showSummary.value;
  if (showSummary.value && !summary.value) void loadSummary();
}

// 任务进入终态时自动加载一次汇总报告
watch(
  () => task.value?.status,
  (status) => {
    if (status && isFinalTaskStatus(status) && !summary.value) void loadSummary();
  },
);

function resourceTagType(type: string): 'success' | 'info' | 'warning' {
  if (type === 'API') return 'success';
  if (type === 'SCENARIO') return 'info';
  return 'warning';
}

const RESOURCE_LABELS: Record<string, string> = { API: '接口', SCENARIO: '场景', UI_CASE: 'UI 用例' };

function resourceLabel(type: string): string {
  return RESOURCE_LABELS[type] ?? type;
}

function openReport(reportId: Id): void {
  void router.push({ name: 'report-detail', params: { projectId: projectId.value, reportId } });
}

function back(): void {
  void router.push({ name: 'execution-list', params: { projectId: projectId.value } });
}
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <el-button :icon="Back" @click="back">返回</el-button>
      <span class="card-title">{{ task?.name || '任务详情' }}</span>
      <StatusTag v-if="task" :status="task.status" />
      <span v-if="polling" class="muted">任务未结束，每 2 秒自动刷新</span>
      <span class="flex-spacer" />
      <el-button :icon="Refresh" :loading="loading" @click="init">刷新</el-button>
      <el-button v-if="task && !isFinal" type="danger" plain :icon="VideoPause" @click="stopTask">停止任务</el-button>
      <el-button :type="showSummary ? 'primary' : 'default'" @click="toggleSummary">汇总报告</el-button>
    </div>

    <div v-if="loadError" class="card">
      <el-result icon="error" title="任务加载失败" :sub-title="loadErrorMessage">
        <template #extra>
          <el-button type="primary" @click="back">返回列表</el-button>
          <el-button @click="init">重试</el-button>
        </template>
      </el-result>
    </div>

    <template v-else-if="task">
      <div class="card">
        <div class="progress-row">
          <el-progress :percentage="progressPercent" :status="progressStatus" :stroke-width="14" class="progress" />
          <span>已完成 {{ finishedCount }} / {{ task.total }}</span>
          <span class="success-text">成功 {{ task.success }}</span>
          <span class="danger-text">失败 {{ task.failed }}</span>
          <span v-if="skippedCount" class="muted">已跳过 {{ skippedCount }}</span>
        </div>
        <el-alert v-if="task.message" type="warning" :title="task.message" :closable="false" show-icon class="task-message" />
        <el-descriptions :column="4" size="small" class="task-meta">
          <el-descriptions-item label="创建时间">{{ formatDateTime(task.createTime) }}</el-descriptions-item>
          <el-descriptions-item label="开始时间">{{ formatDateTime(task.startTime) || '—' }}</el-descriptions-item>
          <el-descriptions-item label="结束时间">{{ formatDateTime(task.endTime) || '—' }}</el-descriptions-item>
          <el-descriptions-item label="耗时">{{ formatDuration(durationMs) }}</el-descriptions-item>
        </el-descriptions>
      </div>

      <div v-if="showSummary" v-loading="summaryLoading" class="card">
        <div class="toolbar">
          <span class="card-title">汇总报告</span>
          <el-button link type="primary" :icon="Refresh" :loading="summaryLoading" @click="loadSummary">重新加载</el-button>
        </div>
        <template v-if="summary">
          <div class="summary-grid">
            <div class="stat">
              <div class="stat-value">{{ summary.total }}</div>
              <div class="stat-label">任务项</div>
            </div>
            <div class="stat">
              <div class="stat-value success-text">{{ summary.success }}</div>
              <div class="stat-label">成功</div>
            </div>
            <div class="stat">
              <div class="stat-value danger-text">{{ summary.failed }}</div>
              <div class="stat-label">失败</div>
            </div>
            <div class="stat">
              <div class="stat-value">{{ formatPercent(summary.assertionSuccessCount, summary.assertionCount) }}</div>
              <div class="stat-label">断言通过率（{{ summary.assertionSuccessCount }} / {{ summary.assertionCount }}）</div>
            </div>
          </div>
          <el-table :data="summary.reports" size="small" stripe empty-text="暂无报告">
            <el-table-column label="资源" prop="name" min-width="180" show-overflow-tooltip />
            <el-table-column label="类型" width="100">
              <template #default="{ row }">
                <el-tag :type="resourceTagType(row.resourceType)" size="small" disable-transitions>{{ resourceLabel(row.resourceType) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="90" align="center">
              <template #default="{ row }"><StatusTag :status="row.status" size="small" /></template>
            </el-table-column>
            <el-table-column label="步骤数" prop="requestCount" width="80" align="right" />
            <el-table-column label="成功 / 失败" width="120" align="center">
              <template #default="{ row }">
                <span class="success-text">{{ row.successCount }}</span>
                <span class="muted"> / </span>
                <span class="danger-text">{{ row.failedCount }}</span>
              </template>
            </el-table-column>
            <el-table-column label="断言通过率" width="130" align="center">
              <template #default="{ row }">{{ formatPercent(row.assertionSuccessCount, row.assertionCount) }}</template>
            </el-table-column>
            <el-table-column label="耗时" width="110" align="right">
              <template #default="{ row }">{{ formatDuration(row.durationMs) }}</template>
            </el-table-column>
            <el-table-column label="报告" width="110">
              <template #default="{ row }">
                <el-button link type="primary" @click="openReport(row.reportId)">查看报告</el-button>
              </template>
            </el-table-column>
          </el-table>
        </template>
        <el-empty v-else-if="!summaryLoading" description="暂无汇总报告" :image-size="80" />
      </div>

      <div class="card">
        <div class="toolbar">
          <span class="card-title">任务项</span>
          <span class="muted">共 {{ task.items.length }} 项</span>
        </div>
        <el-table :data="task.items" stripe empty-text="暂无任务项">
          <el-table-column label="#" width="50" align="center">
            <template #default="{ row }">{{ row.sort }}</template>
          </el-table-column>
          <el-table-column label="类型" width="100">
            <template #default="{ row }">
              <el-tag :type="resourceTagType(row.resourceType)" size="small" disable-transitions>{{ resourceLabel(row.resourceType) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="资源名称" min-width="200" show-overflow-tooltip>
            <template #default="{ row }">{{ row.resourceName }}</template>
          </el-table-column>
          <el-table-column label="状态" width="100" align="center">
            <template #default="{ row }"><StatusTag :status="row.status" size="small" /></template>
          </el-table-column>
          <el-table-column label="报告" width="110">
            <template #default="{ row }">
              <el-button v-if="row.reportId" link type="primary" @click="openReport(row.reportId)">查看报告</el-button>
              <span v-else class="muted">—</span>
            </template>
          </el-table-column>
          <el-table-column label="错误信息" min-width="220" show-overflow-tooltip>
            <template #default="{ row }">
              <span :class="row.errorMessage ? 'danger-text' : 'muted'">{{ row.errorMessage || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="开始时间" width="165">
            <template #default="{ row }">{{ formatDateTime(row.startTime) || '—' }}</template>
          </el-table-column>
          <el-table-column label="耗时" width="110" align="right">
            <template #default="{ row }">{{ formatDuration(durationBetween(row.startTime, row.endTime)) }}</template>
          </el-table-column>
        </el-table>
      </div>
    </template>

    <div v-else-if="!loading" class="card">
      <el-empty description="暂无任务信息" />
    </div>
  </div>
</template>

<style scoped>
.progress-row {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 12px;
  font-size: 13px;
  color: var(--el-text-color-regular);
}

.progress {
  width: 260px;
  flex: none;
}

.task-message {
  margin-bottom: 12px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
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
</style>
