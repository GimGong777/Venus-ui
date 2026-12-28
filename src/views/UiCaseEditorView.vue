<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import { ArrowDown, ArrowUp, Back, CaretRight, Check, Delete, Edit, Plus } from '@element-plus/icons-vue';
import { getErrorMessage } from '@/api/request';
import {
  BROWSER_OPTIONS,
  CASE_TIMEOUT_MAX,
  CASE_TIMEOUT_MIN,
  FAILURE_STRATEGY_OPTIONS,
  QUICK_ADD_ACTIONS,
  STEP_TIMEOUT_MAX,
  STEP_TIMEOUT_MIN,
  UI_ACTION_DEFS,
  UI_STEP_MAX,
  createUiCase,
  debugUiCase,
  deleteUiCase,
  emptyUiCaseForm,
  findUnassertedAgentActs,
  getUiCase,
  isAgentAction,
  newUiStep,
  normalizeUiStep,
  stepFromDto,
  toUiCaseRequest,
  uiActionLabel,
  uiCaseToForm,
  updateUiCase,
  validateUiCaseRequest,
} from '@/api/uiCase';
import type { UiCaseForm, UiStepValidationContext } from '@/api/uiCase';
import type { UiCaseRequest, UiCaseResultDTO, UiStepRequest } from '@/api/types';
import KeyValueEditor from '@/components/KeyValueEditor.vue';
import RuntimeStatusBanner from '@/components/RuntimeStatusBanner.vue';
import ScreenshotViewer from '@/components/ScreenshotViewer.vue';
import StatusTag from '@/components/StatusTag.vue';
import UiStepEditor from '@/components/UiStepEditor.vue';
import { useProjectStore } from '@/store/project';
import { cloneJson, confirmAction, randomUuid, routeParam, validateForm } from '@/utils/common';
import { formatDuration } from '@/utils/format';

/**
 * UI 用例编排 + 调试：顶部用例名 / 环境 / 浏览器 / 失败策略 / 保存 / 调试；
 * 左侧步骤列表（上移 / 下移 / 删除，快捷添加 导航 / 点击 / 输入 / 断言 / AI）；
 * 右侧为用例设置与调试结果；步骤配置在抽屉（UiStepEditor）里完成。
 * 保存采用整体保存：带 steps 数组，sort 由后端按数组顺序生成。
 */
const route = useRoute();
const router = useRouter();
const projectStore = useProjectStore();

const projectId = computed(() => routeParam(route.params.projectId));
const routeCaseId = computed(() => routeParam(route.params.caseId));
const isEdit = computed(() => routeCaseId.value !== '');

/**
 * 调试时带给后端的用例 id。后端用它定位 e2e 工作区，AI 步骤的回放缓存按工作区复用，
 * 所以：已保存的用例用真实 id；未保存的新用例在编辑器创建草稿时生成一次 UUID，
 * 同一次编辑的多次调试复用同一个 id（不会每次调试重新生成）。
 */
const debugCaseId = ref<string>(routeCaseId.value || randomUuid());

/** 步骤草稿：比请求体多一个界面内唯一键 */
type StepRow = UiStepRequest & { key: string };

/** 花括号写法放在脚本里，避免被模板当成插值解析 */
const VARIABLE_HINT = '环境变量与用例变量合并后注入执行（同名时用例变量优先）；步骤里用 {{变量名}} 引用，AI 指令里用 {参数名} 引用。';

const form = reactive<UiCaseForm>(emptyUiCaseForm());
const steps = ref<StepRow[]>([]);
const selectedKey = ref<string | null>(null);
const rightTab = ref<'settings' | 'result'>('settings');

const loading = ref(false);
const saving = ref(false);
const loadError = ref(false);
const loadErrorMessage = ref('');

let seq = 0;

// ---------------------------------------------------------------------------
// 脏状态
// ---------------------------------------------------------------------------

function serialize(): string {
  return JSON.stringify({ form, steps: steps.value });
}

/** 最近一次加载 / 保存时的快照，用于判断是否有未保存修改 */
const snapshot = ref(serialize());
const dirty = computed(() => serialize() !== snapshot.value);

// ---------------------------------------------------------------------------
// 加载
// ---------------------------------------------------------------------------

async function load(): Promise<void> {
  if (!routeCaseId.value) return;
  loading.value = true;
  loadError.value = false;
  try {
    const dto = await getUiCase(routeCaseId.value);
    if (dto.projectId !== projectId.value) throw new Error('该用例不属于当前项目');
    Object.assign(form, uiCaseToForm(dto));
    // 已保存的用例：调试一律使用真实 id
    debugCaseId.value = dto.id;
    steps.value = [...dto.steps].sort((a, b) => a.sort - b.sort).map((step) => ({ ...stepFromDto(step), key: `step-${step.id}` }));
    selectedKey.value = steps.value[0]?.key ?? null;
    snapshot.value = serialize();
  } catch (error) {
    loadError.value = true;
    loadErrorMessage.value = getErrorMessage(error);
  } finally {
    loading.value = false;
  }
}

watch(routeCaseId, load, { immediate: true });

void projectStore.loadEnvironments().catch(() => {
  // 请求层已提示；环境下拉为空
});

// ---------------------------------------------------------------------------
// UI 运行时状态：由顶部 RuntimeStatusBanner 暴露，用于禁用“调试”与置灰 AI 步骤
// ---------------------------------------------------------------------------

const runtimeBannerRef = ref<InstanceType<typeof RuntimeStatusBanner>>();
const runtimeReady = computed(() => runtimeBannerRef.value?.ready === true);
const agentEnabled = computed(() => runtimeBannerRef.value?.agentEnabled === true);
/** 运行时状态是否已拿到；拿不到时不在前端拦截 AI 步骤，交由后端判断 */
const runtimeKnown = computed(() => runtimeBannerRef.value?.status != null);

const definedVariables = computed(() => form.variables.map((row) => row.key.trim()).filter(Boolean));

function validationContext(): UiStepValidationContext {
  return {
    agentEnabled: runtimeKnown.value ? agentEnabled.value : true,
    definedVariables: definedVariables.value,
  };
}

// ---------------------------------------------------------------------------
// 步骤编辑（抽屉）
// ---------------------------------------------------------------------------

const drawer = ref(false);
/** -1 表示新增 */
const editingIndex = ref(-1);
const draft = ref<UiStepRequest>(newUiStep('CLICK', 1));
const stepEditorRef = ref<InstanceType<typeof UiStepEditor>>();

function findStep(key: string): StepRow | undefined {
  return steps.value.find((step) => step.key === key);
}

function openStepEditor(index: number, step: UiStepRequest): void {
  editingIndex.value = index;
  draft.value = cloneJson(step);
  drawer.value = true;
}

/** 点击行或“编辑”按钮：表格行的类型是组件库的通用行类型，按 key 找回完整步骤再打开抽屉 */
function openStepEditorByKey(key: string): void {
  const index = steps.value.findIndex((item) => item.key === key);
  const step = steps.value[index];
  if (!step) return;
  selectedKey.value = key;
  openStepEditor(index, step);
}

function addStep(action: string): void {
  if (isAgentAction(action) && !agentEnabled.value) {
    ElMessage.warning('AI 步骤未启用（venus.ui.agent.enabled=false）');
    return;
  }
  if (steps.value.length >= UI_STEP_MAX) {
    ElMessage.warning(`步骤不能超过 ${UI_STEP_MAX} 个`);
    return;
  }
  openStepEditor(-1, newUiStep(action, steps.value.length + 1));
}

async function confirmStep(): Promise<void> {
  if (!(await stepEditorRef.value?.validate())) return;
  const step = normalizeUiStep(draft.value);
  if (editingIndex.value < 0) {
    const row: StepRow = { ...step, key: `new-${++seq}` };
    steps.value = [...steps.value, row];
    selectedKey.value = row.key;
  } else {
    const current = steps.value[editingIndex.value];
    if (!current) return;
    const row: StepRow = { ...step, key: current.key };
    steps.value = steps.value.map((item, index) => (index === editingIndex.value ? row : item));
    selectedKey.value = row.key;
  }
  drawer.value = false;
}

function moveStep(key: string, offset: -1 | 1): void {
  const index = steps.value.findIndex((item) => item.key === key);
  const target = index + offset;
  if (index < 0 || target < 0 || target >= steps.value.length) return;
  const next = [...steps.value];
  [next[index], next[target]] = [next[target], next[index]];
  steps.value = next;
}

async function removeStep(key: string): Promise<void> {
  const step = findStep(key);
  if (!step) return;
  const confirmed = await confirmAction(`确定删除步骤“${step.name.trim() || '未命名'}”吗？`, '删除步骤', {
    type: 'error',
    confirmButtonText: '删除',
  });
  if (!confirmed) return;
  steps.value = steps.value.filter((item) => item.key !== key);
  if (selectedKey.value === key) selectedKey.value = steps.value[0]?.key ?? null;
}

// ---------------------------------------------------------------------------
// 保存 / 删除
// ---------------------------------------------------------------------------

const basicFormRef = ref<FormInstance>();
const basicRules: FormRules<UiCaseForm> = {
  name: [
    { required: true, message: '请输入用例名称', trigger: 'blur' },
    { max: 100, message: '用例名称不能超过 100 个字符', trigger: 'blur' },
  ],
};

function buildRequest(): UiCaseRequest {
  return toUiCaseRequest(form, steps.value.map((step) => normalizeUiStep(step)));
}

/** AGENT_ACT 之后没有紧跟精确断言步骤时给出提示，不阻断保存（见详细设计 6.3.3） */
function hintUnassertedAgentActs(): void {
  const indexes = findUnassertedAgentActs(steps.value);
  if (indexes.length === 0) return;
  const names: string[] = [];
  for (const index of indexes) {
    const step = steps.value[index];
    if (step) names.push(`“${step.name.trim() || `步骤 ${index + 1}`}”`);
  }
  ElMessage({
    type: 'warning',
    duration: 6000,
    showClose: true,
    message: `以下 AI 操作步骤之后没有紧跟精确断言步骤，回放录制可能不会保存：${names.join('、')}`,
  });
}

async function save(): Promise<void> {
  if (saving.value) return;
  if (!(await validateForm(basicFormRef.value))) return;
  const request = buildRequest();
  const error = validateUiCaseRequest(request, form.variables, validationContext());
  if (error) {
    ElMessage.error(error);
    return;
  }
  const savedSnapshot = serialize();
  saving.value = true;
  try {
    if (routeCaseId.value) {
      await updateUiCase(routeCaseId.value, request);
    } else {
      const { id } = await createUiCase(projectId.value, request);
      snapshot.value = savedSnapshot;
      // 切到编辑地址，之后的保存走更新接口；路由参数变化会重新加载
      await router.replace({ name: 'ui-case-editor', params: { projectId: projectId.value, caseId: id } });
    }
    snapshot.value = savedSnapshot;
    ElMessage.success('保存成功');
    hintUnassertedAgentActs();
  } catch {
    // 请求层已提示
  } finally {
    saving.value = false;
  }
}

async function remove(): Promise<void> {
  const confirmed = await confirmAction(`确定删除 UI 用例“${form.name.trim()}”吗？`, '删除 UI 用例', {
    type: 'error',
    confirmButtonText: '删除',
  });
  if (!confirmed) return;
  try {
    await deleteUiCase(routeCaseId.value);
    snapshot.value = serialize();
    ElMessage.success('用例已删除');
    void router.push({ name: 'ui-case-list', params: { projectId: projectId.value } });
  } catch {
    // 请求层已提示
  }
}

function back(): void {
  void router.push({ name: 'ui-case-list', params: { projectId: projectId.value } });
}

onBeforeRouteLeave(async () => {
  if (!dirty.value) return true;
  return confirmAction('有未保存的修改，离开后将丢失，确定离开吗？', '未保存的修改', {
    confirmButtonText: '离开',
    cancelButtonText: '留在本页',
  });
});

// ---------------------------------------------------------------------------
// 调试：当前用例（可能未保存）整体作为 case 发给后端，同步返回步骤结果与截图
// ---------------------------------------------------------------------------

const debugging = ref(false);
const debugResult = ref<UiCaseResultDTO | null>(null);
const debugError = ref<string | null>(null);
const debugActive = ref<number[]>([]);

async function runDebug(): Promise<void> {
  if (debugging.value) return;
  if (!runtimeReady.value) {
    ElMessage.warning('UI 运行时未就绪，暂时无法调试');
    return;
  }
  const request = buildRequest();
  const error = validateUiCaseRequest(request, form.variables, validationContext());
  if (error) {
    ElMessage.error(error);
    return;
  }
  debugging.value = true;
  debugError.value = null;
  rightTab.value = 'result';
  try {
    // 调试最长 330s；截图以 Base64（data URL）返回。case 必须带 id，见 debugCaseId 的说明
    const result = await debugUiCase(projectId.value, {
      environmentId: form.environmentId,
      uiCaseId: null,
      case: { id: debugCaseId.value, ...request },
    });
    debugResult.value = result;
    // 默认展开失败步骤
    debugActive.value = result.steps.flatMap((step, index) => (step.status === 'FAILED' ? [index] : []));
  } catch (reason) {
    debugResult.value = null;
    debugError.value = getErrorMessage(reason);
  } finally {
    debugging.value = false;
  }
}

function onTimeoutChange(value: number | undefined): void {
  form.timeoutMs = value ?? 10000;
}

function onCaseTimeoutChange(value: number | undefined): void {
  form.caseTimeoutMs = value ?? 120000;
}
</script>

<template>
  <div v-loading="loading" element-loading-text="加载中…" class="page-fill">
    <RuntimeStatusBanner ref="runtimeBannerRef" />

    <div class="toolbar card">
      <el-button :icon="Back" @click="back">返回</el-button>
      <el-form ref="basicFormRef" :model="form" :rules="basicRules" inline class="inline-form" @submit.prevent="save">
        <el-form-item prop="name">
          <el-input v-model="form.name" placeholder="用例名称（必填）" maxlength="100" class="name-input" />
        </el-form-item>
        <el-form-item label="环境">
          <el-select v-model="form.environmentId" clearable placeholder="请选择环境" class="env-select">
            <el-option
              v-for="environment in projectStore.environments"
              :key="environment.id"
              :label="environment.name"
              :value="environment.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="浏览器">
          <el-select v-model="form.browser" class="browser-select">
            <el-option v-for="option in BROWSER_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="失败策略">
          <el-radio-group v-model="form.failureStrategy">
            <el-radio v-for="option in FAILURE_STRATEGY_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <el-tag v-if="dirty" type="warning" size="small" disable-transitions>未保存</el-tag>
      <span class="flex-spacer" />
      <el-button v-if="isEdit" link type="danger" :icon="Delete" @click="remove">删除</el-button>
      <el-button type="primary" :icon="Check" :loading="saving" @click="save">保存</el-button>
      <el-tooltip :disabled="runtimeReady" content="UI 运行时未就绪，无法调试" placement="bottom">
        <span class="tooltip-anchor">
          <el-button type="success" plain :icon="CaretRight" :loading="debugging" :disabled="!runtimeReady" @click="runDebug">
            {{ debugging ? '调试中…' : '调试' }}
          </el-button>
        </span>
      </el-tooltip>
    </div>

    <div v-if="loadError" class="card">
      <el-result icon="error" title="UI 用例加载失败" :sub-title="loadErrorMessage">
        <template #extra>
          <el-button type="primary" @click="back">返回列表</el-button>
          <el-button @click="load">重试</el-button>
        </template>
      </el-result>
    </div>

    <div v-else class="editor-body">
      <!-- 左：步骤列表 -->
      <div class="card editor-pane">
        <div class="toolbar pane-header">
          <span class="card-title">
            步骤
            <span class="muted">{{ steps.length }}/{{ UI_STEP_MAX }}</span>
          </span>
          <span class="flex-spacer" />
          <el-button-group class="add-group">
            <el-button
              v-for="item in QUICK_ADD_ACTIONS"
              :key="item.action"
              size="small"
              plain
              :type="item.group === 'agent' ? 'warning' : 'primary'"
              :icon="Plus"
              :class="{ 'ai-disabled': item.group === 'agent' && !agentEnabled }"
              @click="addStep(item.action)"
            >
              {{ item.label }}
            </el-button>
          </el-button-group>
          <el-dropdown trigger="click" @command="addStep">
            <el-button size="small">
              更多动作
              <el-icon class="el-icon--right"><ArrowDown /></el-icon>
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-for="def in UI_ACTION_DEFS"
                  :key="def.action"
                  :command="def.action"
                  :divided="def.action === 'AGENT_ACT'"
                  :disabled="def.group === 'agent' && !agentEnabled"
                  :class="{ 'ai-disabled': def.group === 'agent' && !agentEnabled }"
                >
                  {{ def.group === 'agent' ? `AI · ${def.label}` : def.label }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
        <div class="pane-scroll">
          <el-table
            :data="steps"
            size="small"
            :row-class-name="(data) => (data.row.key === selectedKey ? 'is-selected' : '')"
            empty-text="还没有步骤，点击右上角按钮添加"
            @row-click="(row) => openStepEditorByKey(row.key)"
          >
            <el-table-column label="#" width="46" align="center">
              <template #default="{ $index }">{{ $index + 1 }}</template>
            </el-table-column>
            <el-table-column label="启用" width="52" align="center">
              <!-- 通过带类型的数组下标绑定（插槽里的 row 是通用行类型，属性名写错不会被类型检查发现） -->
              <template #default="{ $index }">
                <el-checkbox v-model="steps[$index].enable" @click.stop />
              </template>
            </el-table-column>
            <el-table-column label="名称" min-width="140" show-overflow-tooltip>
              <template #default="{ row }">{{ row.name || '未命名' }}</template>
            </el-table-column>
            <el-table-column label="动作" width="120">
              <template #default="{ row }">
                <el-tag :type="isAgentAction(row.action) ? 'warning' : 'info'" size="small" disable-transitions>
                  {{ uiActionLabel(row.action) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="定位器" min-width="150" show-overflow-tooltip>
              <template #default="{ row }">
                <span v-if="row.locatorType" class="mono">{{ row.locatorType }} {{ row.locatorValue }}</span>
                <span v-else class="muted">—</span>
              </template>
            </el-table-column>
            <el-table-column label="值" min-width="150" show-overflow-tooltip>
              <template #default="{ row }">
                <span v-if="row.inputValue" class="mono">{{ row.inputValue }}</span>
                <span v-else class="muted">—</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="150" align="center">
              <template #default="{ row, $index }">
                <el-button link type="primary" :icon="Edit" title="编辑" @click.stop="openStepEditorByKey(row.key)" />
                <el-button link :icon="ArrowUp" title="上移" :disabled="$index === 0" @click.stop="moveStep(row.key, -1)" />
                <el-button link :icon="ArrowDown" title="下移" :disabled="$index === steps.length - 1" @click.stop="moveStep(row.key, 1)" />
                <el-button link type="danger" :icon="Delete" title="删除" @click.stop="removeStep(row.key)" />
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>

      <!-- 右：用例设置 / 调试结果 -->
      <div class="card editor-pane">
        <el-tabs v-model="rightTab" class="right-tabs">
          <el-tab-pane label="用例设置" name="settings">
            <div class="pane-scroll tab-scroll">
              <el-form label-position="top" @submit.prevent>
                <div class="setting-grid">
                  <el-form-item label="无头模式">
                    <el-switch v-model="form.headless" />
                    <span class="form-hint inline">关闭后执行时会弹出浏览器窗口</span>
                  </el-form-item>
                  <el-form-item label="步骤默认超时（毫秒）">
                    <el-input-number
                      :model-value="form.timeoutMs"
                      :min="STEP_TIMEOUT_MIN"
                      :max="STEP_TIMEOUT_MAX"
                      :step="500"
                      controls-position="right"
                      @update:model-value="onTimeoutChange"
                    />
                  </el-form-item>
                  <el-form-item label="用例总超时（毫秒）">
                    <el-input-number
                      :model-value="form.caseTimeoutMs"
                      :min="CASE_TIMEOUT_MIN"
                      :max="CASE_TIMEOUT_MAX"
                      :step="1000"
                      controls-position="right"
                      @update:model-value="onCaseTimeoutChange"
                    />
                  </el-form-item>
                </div>
                <el-form-item label="AI 屏面说明（agentContext）">
                  <el-input
                    v-model="form.agentContext"
                    type="textarea"
                    :rows="3"
                    maxlength="4000"
                    show-word-limit
                    placeholder="使用 AI 步骤时填写：页面结构、按钮位置、成功后的提示等，帮助模型理解页面"
                  />
                </el-form-item>
                <el-form-item label="描述">
                  <el-input v-model="form.description" type="textarea" :rows="2" maxlength="1000" show-word-limit placeholder="选填" />
                </el-form-item>
                <el-form-item label="用例变量">
                  <KeyValueEditor
                    v-model="form.variables"
                    :enableable="false"
                    key-label="变量名"
                    value-label="值"
                    key-placeholder="username"
                    value-placeholder="demo"
                  />
                  <div class="form-hint">{{ VARIABLE_HINT }}</div>
                </el-form-item>
              </el-form>
            </div>
          </el-tab-pane>

          <el-tab-pane label="调试结果" name="result">
            <div class="pane-scroll tab-scroll">
              <el-empty v-if="!debugResult && !debugError" description="点击“调试”后在这里查看结果" :image-size="90" />
              <el-alert v-else-if="debugError" type="error" :title="debugError" show-icon :closable="false" />
              <div v-else-if="debugResult" class="debug-result">
                <div class="result-header">
                  <StatusTag :status="debugResult.status" />
                  <span>耗时 <b>{{ formatDuration(debugResult.durationMs) }}</b></span>
                  <span class="ellipsis page-url">页面 <span class="mono">{{ debugResult.pageUrl || '—' }}</span></span>
                </div>
                <el-alert v-if="debugResult.errorMessage" type="error" :title="debugResult.errorMessage" :closable="false" show-icon class="result-error" />
                <ScreenshotViewer v-if="debugResult.screenshotBase64" :base64="debugResult.screenshotBase64" alt="用例截图" class="case-screenshot" />
                <el-collapse v-model="debugActive" class="result-collapse">
                  <el-collapse-item v-for="(step, index) in debugResult.steps" :key="index" :name="index">
                    <template #title>
                      <span class="step-index">{{ step.sort }}</span>
                      <span class="step-name ellipsis">{{ step.name }}</span>
                      <el-tag :type="isAgentAction(step.action) ? 'warning' : 'info'" size="small" disable-transitions>
                        {{ uiActionLabel(step.action) }}
                      </el-tag>
                      <StatusTag :status="step.status" size="small" />
                      <span class="muted">{{ formatDuration(step.durationMs) }}</span>
                    </template>
                    <el-descriptions :column="1" size="small" border>
                      <el-descriptions-item label="定位器">
                        <span class="mono">{{ step.selector || '—' }}</span>
                      </el-descriptions-item>
                      <el-descriptions-item label="页面 URL">
                        <span class="mono">{{ step.pageUrl || '—' }}</span>
                      </el-descriptions-item>
                      <el-descriptions-item v-if="step.log" label="日志">
                        <pre class="pre-block log-block">{{ step.log }}</pre>
                      </el-descriptions-item>
                      <el-descriptions-item v-if="step.errorMessage" label="错误">
                        <span class="danger-text">{{ step.errorMessage }}</span>
                      </el-descriptions-item>
                    </el-descriptions>
                    <!-- 失败步骤显示截图；成功步骤仅在设置了“成功后截图”时有图 -->
                    <ScreenshotViewer
                      v-if="step.status === 'FAILED' || step.screenshotBase64"
                      :base64="step.screenshotBase64"
                      :alt="`步骤 ${step.sort} 截图`"
                      class="step-screenshot"
                    />
                  </el-collapse-item>
                </el-collapse>
              </div>
            </div>
          </el-tab-pane>
        </el-tabs>
      </div>
    </div>

    <!-- 步骤配置抽屉 -->
    <el-drawer
      v-model="drawer"
      :title="editingIndex < 0 ? '新增步骤' : '编辑步骤'"
      size="520px"
      append-to-body
      destroy-on-close
      :close-on-click-modal="false"
    >
      <UiStepEditor
        v-if="drawer"
        ref="stepEditorRef"
        v-model="draft"
        :agent-enabled="agentEnabled"
        :defined-variables="definedVariables"
      />
      <template #footer>
        <el-button @click="drawer = false">取消</el-button>
        <el-button type="primary" @click="confirmStep">确定</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped>
.inline-form :deep(.el-form-item) {
  margin-bottom: 0;
}

.name-input {
  width: 220px;
}

.env-select {
  width: 160px;
}

.browser-select {
  width: 130px;
}

.tooltip-anchor {
  display: inline-block;
}

.editor-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 12px;
}

.editor-pane {
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.pane-header {
  padding-bottom: 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  margin-bottom: 8px;
}

.pane-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.right-tabs {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.right-tabs :deep(.el-tabs__content) {
  flex: 1;
  min-height: 0;
}

.right-tabs :deep(.el-tab-pane) {
  height: 100%;
}

.tab-scroll {
  padding-right: 4px;
}

/* AI 步骤未启用时整组置灰 */
:deep(.ai-disabled),
:deep(.ai-disabled.is-disabled) {
  --el-button-text-color: var(--el-text-color-disabled);
  --el-button-border-color: var(--el-border-color-lighter);
  --el-button-bg-color: var(--el-fill-color-lighter);
  opacity: 0.7;
}

.setting-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  column-gap: 16px;
}

.form-hint {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.form-hint.inline {
  margin-top: 0;
  margin-left: 10px;
}

.result-header {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--el-text-color-regular);
}

.result-header b {
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.page-url {
  min-width: 0;
}

.result-error {
  margin-bottom: 8px;
}

.case-screenshot {
  margin-bottom: 8px;
}

.step-screenshot {
  margin-top: 8px;
}

.result-collapse {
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
  max-width: 180px;
  margin-right: 8px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.result-collapse :deep(.el-tag) {
  margin-right: 8px;
}

.log-block {
  max-height: 200px;
}

:deep(.el-table__row.is-selected > td.el-table__cell) {
  background: var(--el-color-primary-light-9);
}

:deep(.el-table__row) {
  cursor: pointer;
}
</style>
