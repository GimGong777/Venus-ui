<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import { CaretRight, Plus, Refresh } from '@element-plus/icons-vue';
import { getUsers } from '@/api/auth';
import { getApis } from '@/api/apiDefinition';
import { getExecTasks, stopExecTask } from '@/api/execution';
import { getScenarios } from '@/api/scenario';
import { getUiCases } from '@/api/uiCase';
import type { ExecTaskDTO, ExecTaskItemRequest, Id, ResourceType } from '@/api/types';
import StatusTag from '@/components/StatusTag.vue';
import { useAuthStore } from '@/store/auth';
import { isFinalTaskStatus, useExecutionStore } from '@/store/execution';
import { useProjectStore } from '@/store/project';
import { confirmAction, routeParam, validateForm } from '@/utils/common';
import { durationBetween, formatCompactDateTime, formatDateTime, formatDuration } from '@/utils/format';

/**
 * 执行任务列表 + 新建执行（抽屉）：
 * 选择环境 → 在“接口 / 场景 / UI 用例”三个标签页里多选 → 填任务名、是否失败即停 → 创建后跳转详情。
 */
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const projectStore = useProjectStore();
const executionStore = useExecutionStore();
const projectId = computed(() => routeParam(route.params.projectId));

/** 单任务最多 500 个任务项 */
const MAX_ITEMS = 500;
/** 列表里有进行中的任务时的自动刷新间隔 */
const AUTO_REFRESH_MS = 5000;

// ---------------------------------------------------------------------------
// 列表
// ---------------------------------------------------------------------------

const list = ref<ExecTaskDTO[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const loading = ref(false);

const hasActive = computed(() => list.value.some((task) => !isFinalTaskStatus(task.status)));
let refreshTimer: number | undefined;

function stopAutoRefresh(): void {
  if (refreshTimer !== undefined) window.clearInterval(refreshTimer);
  refreshTimer = undefined;
}

/** 任务 DTO 只有创建人 ID：本人显示自己的名字；系统管理员可通过用户列表解析出显示名 */
const userNames = ref<Record<string, string>>({});

async function loadUserNames(): Promise<void> {
  // 非系统管理员无权访问用户列表，只能显示本人，其余显示 ID 片段
  if (!auth.isSystemAdmin) return;
  try {
    const users = await getUsers(undefined, { skipErrorToast: true });
    const names: Record<string, string> = {};
    for (const user of users) names[user.id] = user.displayName;
    userNames.value = names;
  } catch {
    userNames.value = {};
  }
}

function creatorName(id: Id): string {
  const me = auth.user;
  if (me && me.id === id) return me.displayName;
  return userNames.value[id] || `用户 ${id.slice(0, 8)}`;
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    const result = await getExecTasks(projectId.value, { page: page.value, pageSize: pageSize.value });
    list.value = result.list;
    total.value = result.total;
    // 有进行中的任务时定时刷新，全部结束后停止
    stopAutoRefresh();
    if (hasActive.value) {
      refreshTimer = window.setInterval(() => {
        void load();
      }, AUTO_REFRESH_MS);
    }
  } catch {
    list.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

function onSizeChange(): void {
  page.value = 1;
  void load();
}

function openDetail(taskId: Id): void {
  void router.push({ name: 'execution-detail', params: { projectId: projectId.value, taskId } });
}

async function stopTask(task: ExecTaskDTO): Promise<void> {
  const confirmed = await confirmAction(
    `确定停止任务“${task.name}”吗？正在执行的步骤完成后停止，后续任务项将被跳过。`,
    '停止任务',
    { confirmButtonText: '停止' },
  );
  if (!confirmed) return;
  try {
    await stopExecTask(task.id);
    ElMessage.success('已发送停止请求');
    await load();
  } catch {
    // 请求层已提示
  }
}

// ---------------------------------------------------------------------------
// 新建执行（抽屉）
// ---------------------------------------------------------------------------

interface ResourceRow {
  id: Id;
  name: string;
  type: ResourceType;
  /** 方法 / 浏览器等附加说明 */
  detail: string;
}

const RESOURCE_TABS: ReadonlyArray<{ type: ResourceType; label: string; emptyText: string }> = [
  { type: 'API', label: '接口', emptyText: '暂无可选的接口' },
  { type: 'SCENARIO', label: '场景', emptyText: '暂无可选的场景' },
  { type: 'UI_CASE', label: 'UI 用例', emptyText: '暂无可选的 UI 用例' },
];

const ROWS_PAGE_SIZE = 10;

const drawer = ref(false);
const submitting = ref(false);
const taskFormRef = ref<FormInstance>();
const taskForm = reactive<{ name: string; environmentId: string | null; stopOnFailure: boolean }>({
  name: '',
  environmentId: null,
  stopOnFailure: false,
});
const taskRules: FormRules<typeof taskForm> = {
  name: [
    { required: true, message: '请输入任务名', trigger: 'blur' },
    { max: 100, message: '任务名不能超过 100 个字符', trigger: 'blur' },
  ],
  environmentId: [{ required: true, message: '请选择执行环境', trigger: 'change' }],
};

function resourceKey(type: ResourceType, id: Id): string {
  return `${type}:${id}`;
}

function tabLabel(type: ResourceType): string {
  return RESOURCE_TABS.find((tab) => tab.type === type)?.label ?? type;
}

/** 按勾选顺序保存，任务项按这个顺序执行 */
const selected = ref<ExecTaskItemRequest[]>([]);
const selectedKeys = computed(() => new Set(selected.value.map((item) => resourceKey(item.type, item.id))));

/** 各标签页切走后资源行不在内存里，用名称缓存让“已选”清单仍能显示名称 */
const resourceNames = ref<Map<string, string>>(new Map());

function rememberNames(list: ResourceRow[]): void {
  const names = new Map(resourceNames.value);
  for (const row of list) names.set(resourceKey(row.type, row.id), row.name);
  resourceNames.value = names;
}

const selectedRows = computed(() => {
  const current = new Map<string, ResourceRow>();
  for (const row of rows.value) current.set(resourceKey(row.type, row.id), row);
  return selected.value.map((item) => {
    const key = resourceKey(item.type, item.id);
    return current.get(key) ?? { id: item.id, name: resourceNames.value.get(key) ?? item.id, type: item.type, detail: '' };
  });
});

const resourceTab = ref<ResourceType>('API');
/** 输入框内容 */
const keywordInput = ref('');
/** 已生效的搜索关键字 */
const keyword = ref('');
const rows = ref<ResourceRow[]>([]);
const rowsTotal = ref(0);
const rowsPage = ref(1);
const rowsLoading = ref(false);

const currentTab = computed(() => RESOURCE_TABS.find((tab) => tab.type === resourceTab.value) ?? RESOURCE_TABS[0]);

async function loadRows(): Promise<void> {
  rowsLoading.value = true;
  try {
    const type = resourceTab.value;
    let result: ResourceRow[];
    let count: number;
    if (type === 'SCENARIO') {
      // 场景列表不分页：取全量后在页面内过滤、分页
      const all = await getScenarios(projectId.value);
      const text = keyword.value.toLowerCase();
      const filtered = text
        ? all.filter((item) => item.name.toLowerCase().includes(text) || (item.description ?? '').toLowerCase().includes(text))
        : all;
      filtered.sort((a, b) => new Date(b.updateTime).getTime() - new Date(a.updateTime).getTime());
      const start = (rowsPage.value - 1) * ROWS_PAGE_SIZE;
      count = filtered.length;
      result = filtered.slice(start, start + ROWS_PAGE_SIZE).map((item) => ({ id: item.id, name: item.name, type, detail: '场景' }));
    } else if (type === 'API') {
      const apiPage = await getApis(projectId.value, { page: rowsPage.value, pageSize: ROWS_PAGE_SIZE, keyword: keyword.value || undefined });
      count = apiPage.total;
      result = apiPage.list.map((item) => ({ id: item.id, name: item.name, type, detail: item.method }));
    } else {
      const uiPage = await getUiCases(projectId.value, { page: rowsPage.value, pageSize: ROWS_PAGE_SIZE, keyword: keyword.value || undefined });
      count = uiPage.total;
      result = uiPage.list.map((item) => ({ id: item.id, name: item.name, type, detail: item.browser }));
    }
    rememberNames(result);
    rows.value = result;
    rowsTotal.value = count;
  } catch {
    rows.value = [];
    rowsTotal.value = 0;
  } finally {
    rowsLoading.value = false;
  }
}

function resetPicker(): void {
  rows.value = [];
  rowsTotal.value = 0;
  rowsPage.value = 1;
  keywordInput.value = '';
  keyword.value = '';
}

function searchRows(): void {
  rowsPage.value = 1;
  keyword.value = keywordInput.value.trim();
  void loadRows();
}

watch(resourceTab, () => {
  resetPicker();
  void loadRows();
});

function isSelected(row: ResourceRow): boolean {
  return selectedKeys.value.has(resourceKey(row.type, row.id));
}

function toggleRow(row: ResourceRow): void {
  const key = resourceKey(row.type, row.id);
  if (selectedKeys.value.has(key)) {
    selected.value = selected.value.filter((item) => resourceKey(item.type, item.id) !== key);
    return;
  }
  if (selected.value.length >= MAX_ITEMS) {
    ElMessage.warning(`单个任务最多 ${MAX_ITEMS} 个任务项`);
    return;
  }
  selected.value = [...selected.value, { type: row.type, id: row.id }];
}

/** 当前页全部已选时再点表示取消全选本页 */
const allCurrentSelected = computed(() => rows.value.length > 0 && rows.value.every((row) => isSelected(row)));

function toggleCurrentPage(): void {
  if (allCurrentSelected.value) {
    const current = new Set(rows.value.map((row) => resourceKey(row.type, row.id)));
    selected.value = selected.value.filter((item) => !current.has(resourceKey(item.type, item.id)));
    return;
  }
  const next = [...selected.value];
  for (const row of rows.value) {
    if (!isSelected(row)) next.push({ type: row.type, id: row.id });
  }
  if (next.length > MAX_ITEMS) {
    ElMessage.warning(`单个任务最多 ${MAX_ITEMS} 个任务项`);
    return;
  }
  selected.value = next;
}

function removeSelected(index: number): void {
  selected.value = selected.value.filter((_, i) => i !== index);
}

function openDrawer(): void {
  taskForm.name = `执行-${formatCompactDateTime()}`;
  taskForm.environmentId = projectStore.enabledEnvironments[0]?.id ?? null;
  taskForm.stopOnFailure = false;
  selected.value = [];
  // 标签页变化时由 watcher 加载；没变（本来就是“接口”）时在这里加载
  const tabChanged = resourceTab.value !== 'API';
  resourceTab.value = 'API';
  resetPicker();
  if (!tabChanged) void loadRows();
  drawer.value = true;
}

async function submit(): Promise<void> {
  if (submitting.value) return;
  if (!(await validateForm(taskFormRef.value))) return;
  const environmentId = taskForm.environmentId;
  if (!environmentId) {
    ElMessage.error('请选择执行环境');
    return;
  }
  if (selected.value.length === 0) {
    ElMessage.error('请至少选择一个接口、场景或 UI 用例');
    return;
  }
  submitting.value = true;
  try {
    // 只提交类型与 id，保持勾选顺序（任务项按此顺序执行）
    const id = await executionStore.createTask(projectId.value, {
      name: taskForm.name.trim(),
      environmentId,
      stopOnFailure: taskForm.stopOnFailure,
      items: selected.value.map((item) => ({ type: item.type, id: item.id })),
    });
    ElMessage.success('任务已创建');
    drawer.value = false;
    void router.push({ name: 'execution-detail', params: { projectId: projectId.value, taskId: id } });
  } catch {
    // 请求层已提示
  } finally {
    submitting.value = false;
  }
}

onMounted(async () => {
  await Promise.all([
    load(),
    projectStore.loadEnvironments().catch(() => {
      // 请求层已提示；环境下拉为空
    }),
    loadUserNames(),
  ]);
});

onBeforeUnmount(stopAutoRefresh);
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <span class="card-title">执行任务</span>
      <span v-if="hasActive" class="muted">有进行中的任务，每 5 秒自动刷新</span>
      <span class="flex-spacer" />
      <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
      <el-button type="primary" :icon="Plus" @click="openDrawer">新建执行</el-button>
    </div>

    <div class="card">
      <el-table v-loading="loading" :data="list" stripe empty-text="暂无执行任务，点击右上角“新建执行”开始">
        <el-table-column label="任务名" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">
            <el-link type="primary" underline="never" @click="openDetail(row.id)">{{ row.name }}</el-link>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100" align="center">
          <template #default="{ row }"><StatusTag :status="row.status" size="small" /></template>
        </el-table-column>
        <el-table-column label="成功 / 失败 / 总数" width="160" align="center">
          <template #default="{ row }">
            <span class="success-text">{{ row.success }}</span>
            <span class="muted"> / </span>
            <span class="danger-text">{{ row.failed }}</span>
            <span class="muted"> / {{ row.total }}</span>
          </template>
        </el-table-column>
        <el-table-column label="创建人" width="130" show-overflow-tooltip>
          <template #default="{ row }">{{ creatorName(row.createBy) }}</template>
        </el-table-column>
        <el-table-column label="创建时间" width="165">
          <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
        </el-table-column>
        <el-table-column label="结束时间" width="165">
          <template #default="{ row }">{{ formatDateTime(row.endTime) || '—' }}</template>
        </el-table-column>
        <el-table-column label="耗时" width="110" align="right">
          <template #default="{ row }">{{ formatDuration(durationBetween(row.startTime, row.endTime)) }}</template>
        </el-table-column>
        <el-table-column label="说明" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">{{ row.message || '—' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row.id)">查看</el-button>
            <el-button v-if="!isFinalTaskStatus(row.status)" link type="danger" @click="stopTask(row as ExecTaskDTO)">停止</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-pagination
        v-model:current-page="page"
        v-model:page-size="pageSize"
        :total="total"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        background
        class="pagination"
        @current-change="load"
        @size-change="onSizeChange"
      />
    </div>

    <el-drawer v-model="drawer" title="新建执行" size="760px" :close-on-click-modal="false" destroy-on-close>
      <el-form ref="taskFormRef" :model="taskForm" :rules="taskRules" label-width="96px" class="task-form" @submit.prevent="submit">
        <el-form-item label="任务名" prop="name">
          <el-input v-model="taskForm.name" maxlength="100" show-word-limit placeholder="如：回归-20261213" />
        </el-form-item>
        <el-form-item label="执行环境" prop="environmentId">
          <el-select v-model="taskForm.environmentId" class="full" placeholder="请选择执行环境">
            <el-option
              v-for="environment in projectStore.enabledEnvironments"
              :key="environment.id"
              :label="environment.name"
              :value="environment.id"
            >
              <div class="env-option">
                <span>{{ environment.name }}</span>
                <span class="muted mono ellipsis">{{ environment.baseUrl }}</span>
              </div>
            </el-option>
          </el-select>
          <div v-if="!projectStore.enabledEnvironments.length" class="form-hint">
            没有可用的环境：请先在“项目设置 → 环境”里创建并启用环境。
          </div>
        </el-form-item>
        <el-form-item label="失败即停">
          <el-switch v-model="taskForm.stopOnFailure" />
          <span class="form-hint inline">任一任务项失败后，后续任务项不再执行（记为已跳过）</span>
        </el-form-item>

        <el-form-item label="执行内容" required>
          <div class="picker full">
            <div class="toolbar picker-toolbar">
              <el-radio-group v-model="resourceTab" size="small">
                <el-radio-button v-for="tab in RESOURCE_TABS" :key="tab.type" :value="tab.type">{{ tab.label }}</el-radio-button>
              </el-radio-group>
              <el-input
                v-model="keywordInput"
                size="small"
                placeholder="按名称搜索"
                clearable
                class="picker-search"
                @keyup.enter="searchRows"
                @clear="searchRows"
              />
              <el-button size="small" @click="searchRows">搜索</el-button>
            </div>

            <el-table v-loading="rowsLoading" :data="rows" size="small" border :empty-text="currentTab.emptyText">
              <el-table-column width="46" align="center">
                <template #header>
                  <el-checkbox :model-value="allCurrentSelected" :disabled="!rows.length" @change="toggleCurrentPage" />
                </template>
                <template #default="{ row }">
                  <el-checkbox :model-value="isSelected(row as ResourceRow)" @change="toggleRow(row as ResourceRow)" />
                </template>
              </el-table-column>
              <el-table-column label="名称" min-width="220" show-overflow-tooltip>
                <template #default="{ row }">{{ row.name }}</template>
              </el-table-column>
              <el-table-column label="类型" width="110">
                <template #default="{ row }">
                  <span :class="row.type === 'UI_CASE' ? '' : 'mono'">{{ row.detail }}</span>
                </template>
              </el-table-column>
            </el-table>

            <el-pagination
              v-model:current-page="rowsPage"
              :total="rowsTotal"
              :page-size="ROWS_PAGE_SIZE"
              layout="total, prev, pager, next"
              size="small"
              background
              class="picker-pagination"
              @current-change="loadRows"
            />
          </div>
        </el-form-item>

        <el-form-item label="已选">
          <div class="full">
            <div class="muted selected-summary">共 {{ selected.length }} 项，按下面的顺序执行（单项任务上限 {{ MAX_ITEMS }} 项）</div>
            <el-table :data="selectedRows" size="small" empty-text="还没有选择，请在上方勾选">
              <el-table-column label="#" width="50" align="center">
                <template #default="{ $index }">{{ $index + 1 }}</template>
              </el-table-column>
              <el-table-column label="类型" width="100">
                <template #default="{ row }">
                  <el-tag :type="row.type === 'API' ? 'success' : row.type === 'SCENARIO' ? 'info' : 'warning'" size="small" disable-transitions>
                    {{ tabLabel(row.type) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="name" label="名称" min-width="220" show-overflow-tooltip />
              <el-table-column label="操作" width="80" align="center">
                <template #default="{ $index }">
                  <el-button link type="danger" @click="removeSelected($index)">移除</el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="drawer = false">取消</el-button>
        <el-button type="primary" :icon="CaretRight" :loading="submitting" @click="submit">创建并执行</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped>
.pagination {
  justify-content: flex-end;
  margin-top: 12px;
}

/* 让“执行内容”“已选”里的表格占满整行 */
.task-form :deep(.el-form-item__content) {
  display: block;
}

.form-hint {
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.form-hint.inline {
  margin-left: 10px;
}

.env-option {
  display: flex;
  align-items: center;
  gap: 12px;
}

.picker {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  padding: 8px;
}

.picker-toolbar {
  margin-bottom: 8px;
}

.picker-search {
  width: 200px;
}

.picker-pagination {
  justify-content: flex-end;
  margin-top: 8px;
}

.selected-summary {
  margin-bottom: 6px;
}
</style>
