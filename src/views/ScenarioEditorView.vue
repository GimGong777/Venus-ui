<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import { ArrowDown, ArrowUp, Back, Check, Delete, Plus, Timer } from '@element-plus/icons-vue';
import { getApi, getApis } from '@/api/apiDefinition';
import { getErrorMessage } from '@/api/request';
import {
  DELAY_MAX_MS,
  DELAY_MIN_MS,
  FAILURE_STRATEGY_OPTIONS,
  SCENARIO_STEP_MAX,
  addScenarioStep,
  createScenario,
  deleteScenario,
  deleteScenarioStep,
  getScenario,
  newScenarioStep,
  stepFromDto,
  stepToRequest,
  updateScenario,
  updateScenarioStep,
  updateScenarioStepOrder,
  validateScenarioStep,
  validateScenarioVariables,
} from '@/api/scenario';
import type { ScenarioStepDraft } from '@/api/scenario';
import type { ApiDefinitionDTO, FailureStrategy, Id, KeyValue, ScenarioDTO, ScenarioRequest, ScenarioStepType } from '@/api/types';
import KeyValueEditor from '@/components/KeyValueEditor.vue';
import { useProjectStore } from '@/store/project';
import { confirmAction, keyValuesToRecord, recordToKeyValues, routeParam, validateForm } from '@/utils/common';

/**
 * 场景编排：顶部场景名 / 环境 / 失败策略 / 保存；左侧步骤列表（上移 / 下移 / 删除），右侧步骤配置。
 * 步骤在本地编辑，点击“保存”时统一同步到后端：
 * 已移除的调用删除接口，新增的调用新增接口，内容变化的调用更新接口，最后按当前顺序调用排序接口。
 */
const route = useRoute();
const router = useRouter();
const projectStore = useProjectStore();

const projectId = computed(() => routeParam(route.params.projectId));
const routeScenarioId = computed(() => routeParam(route.params.scenarioId));

/** 当前场景 ID：新建保存成功后立即写入，之后的保存走更新接口（即使地址栏还没替换完成） */
const currentId = ref<Id | null>(routeScenarioId.value || null);
const isEdit = computed(() => currentId.value !== null);

interface ScenarioForm {
  name: string;
  description: string;
  environmentId: Id | null;
  variables: KeyValue[];
  failureStrategy: FailureStrategy;
}

interface StepRow extends ScenarioStepDraft {
  /** 界面内唯一键，用于选中与列表渲染（新步骤没有 id） */
  key: string;
}

/** 花括号写法放在脚本里，避免被模板当成插值解析 */
const VARIABLE_HINT = '仅本步骤生效，优先级高于场景变量和环境变量；在接口的路径、Header、Query、Body 中用 {{变量名}} 引用。';

const form = reactive<ScenarioForm>({
  name: '',
  description: '',
  environmentId: null,
  variables: [],
  failureStrategy: 'STOP',
});
const steps = ref<StepRow[]>([]);
const selectedKey = ref<string | null>(null);
const rightTab = ref<'step' | 'scenario'>('step');

const loading = ref(false);
const saving = ref(false);
const loadError = ref(false);
const loadErrorMessage = ref('');

// ---------------------------------------------------------------------------
// 脏状态：记录最近一次加载 / 保存时的表单快照、各步骤请求体快照与被移除的步骤
// ---------------------------------------------------------------------------

const baseSnapshot = ref('');
const savedBodies = ref<Map<string, string>>(new Map());
const removedStepIds = ref<Set<string>>(new Set());

function serializeBase(): string {
  return JSON.stringify({
    name: form.name,
    description: form.description,
    environmentId: form.environmentId,
    variables: form.variables,
    failureStrategy: form.failureStrategy,
  });
}

function serializeStep(step: ScenarioStepDraft): string {
  return JSON.stringify(stepToRequest(step));
}

function snapshotAll(): void {
  baseSnapshot.value = serializeBase();
  const bodies = new Map<string, string>();
  for (const step of steps.value) {
    if (step.id !== null) bodies.set(step.id, serializeStep(step));
  }
  savedBodies.value = bodies;
}

const dirty = computed(
  () =>
    serializeBase() !== baseSnapshot.value ||
    removedStepIds.value.size > 0 ||
    steps.value.some((step) => step.id === null || serializeStep(step) !== savedBodies.value.get(step.id)),
);

// ---------------------------------------------------------------------------
// 加载
// ---------------------------------------------------------------------------

let seq = 0;

function applyDto(dto: ScenarioDTO): void {
  Object.assign(form, {
    name: dto.name,
    description: dto.description ?? '',
    environmentId: dto.environmentId,
    variables: recordToKeyValues(dto.variables),
    failureStrategy: dto.failureStrategy,
  });
  const previousKey = selectedKey.value;
  steps.value = [...dto.steps]
    .sort((a, b) => a.sort - b.sort)
    .map((step) => ({ ...stepFromDto(step), key: `step-${step.id}` }));
  removedStepIds.value = new Set();
  snapshotAll();
  if (!steps.value.some((step) => step.key === previousKey)) selectedKey.value = steps.value[0]?.key ?? null;
}

async function load(): Promise<void> {
  const id = currentId.value;
  if (!id) return;
  loading.value = true;
  loadError.value = false;
  try {
    const dto = await getScenario(id);
    if (dto.projectId !== projectId.value) throw new Error('该场景不属于当前项目');
    applyDto(dto);
    await loadExtraApiOptions();
  } catch (error) {
    loadError.value = true;
    loadErrorMessage.value = getErrorMessage(error);
  } finally {
    loading.value = false;
  }
}

// 地址栏里的场景 ID 变化时重新加载（新建保存后替换地址的情况除外，currentId 已同步）
watch(routeScenarioId, (id) => {
  if (id && id !== currentId.value) {
    currentId.value = id;
    void load();
  }
});

// ---------------------------------------------------------------------------
// 接口选择器（远程搜索）
// ---------------------------------------------------------------------------

interface ApiOption {
  id: Id;
  name: string;
  method: string;
  path: string;
}

const API_SEARCH_PAGE_SIZE = 50;
const apiOptions = ref<ApiOption[]>([]);
/** 场景里已引用、但不在当前搜索结果中的接口，保证已选项能显示名称 */
const extraApiOptions = ref<ApiOption[]>([]);
const apiLoading = ref(false);
const apiTotal = ref(0);

function toApiOption(api: ApiDefinitionDTO): ApiOption {
  return { id: api.id, name: api.name, method: api.method, path: api.path };
}

const apiChoices = computed(() => {
  const map = new Map<string, ApiOption>();
  for (const option of apiOptions.value) map.set(option.id, option);
  for (const option of extraApiOptions.value) map.set(option.id, option);
  // 引用了但加载不到的接口：保留为占位项，避免下拉框直接显示 ID
  for (const step of steps.value) {
    if (step.apiId && !map.has(step.apiId)) map.set(step.apiId, { id: step.apiId, name: '（接口不存在或已删除）', method: '', path: '' });
  }
  return [...map.values()];
});

/** 搜索结果变化前，把步骤正在引用的接口记到 extraApiOptions，名称不会丢 */
function rememberReferencedApis(): void {
  const referenced = new Set<string>();
  for (const step of steps.value) {
    if (step.apiId) referenced.add(step.apiId);
  }
  const extra = [...extraApiOptions.value];
  for (const option of apiOptions.value) {
    if (referenced.has(option.id) && !extra.some((item) => item.id === option.id)) extra.push(option);
  }
  extraApiOptions.value = extra;
}

async function searchApis(keyword: string): Promise<void> {
  apiLoading.value = true;
  try {
    const result = await getApis(projectId.value, {
      keyword: keyword.trim() || undefined,
      page: 1,
      pageSize: API_SEARCH_PAGE_SIZE,
    });
    rememberReferencedApis();
    apiOptions.value = result.list.map(toApiOption);
    apiTotal.value = result.total;
  } catch {
    apiOptions.value = [];
    apiTotal.value = 0;
  } finally {
    apiLoading.value = false;
  }
}

/** 步骤引用的接口不在首批搜索结果里时，逐个补全名称 */
async function loadExtraApiOptions(): Promise<void> {
  const known = new Set<string>([...apiOptions.value, ...extraApiOptions.value].map((option) => option.id));
  const missing = new Set<string>();
  for (const step of steps.value) {
    if (step.apiId && !known.has(step.apiId)) missing.add(step.apiId);
  }
  const extra = [...extraApiOptions.value];
  await Promise.all(
    [...missing].map(async (id) => {
      try {
        extra.push(toApiOption(await getApi(id)));
      } catch {
        // 接口已删除或无权访问，下拉框显示占位项
      }
    }),
  );
  extraApiOptions.value = extra;
}

function apiName(apiId: Id | null): string {
  if (!apiId) return '—';
  return apiChoices.value.find((option) => option.id === apiId)?.name ?? '（接口不存在或已删除）';
}

// ---------------------------------------------------------------------------
// 步骤编辑
// ---------------------------------------------------------------------------

const selectedStep = computed<StepRow | null>(() => steps.value.find((step) => step.key === selectedKey.value) ?? null);

function findStep(key: string): StepRow | undefined {
  return steps.value.find((step) => step.key === key);
}

const basicFormRef = ref<FormInstance>();
const basicRules: FormRules<ScenarioForm> = {
  name: [
    { required: true, message: '请输入场景名称', trigger: 'blur' },
    { max: 100, message: '场景名称不能超过 100 个字符', trigger: 'blur' },
  ],
};

function isRowSelected(key: string): boolean {
  return key === selectedKey.value;
}

function addStep(type: ScenarioStepType): void {
  if (steps.value.length >= SCENARIO_STEP_MAX) {
    ElMessage.warning(`步骤不能超过 ${SCENARIO_STEP_MAX} 个`);
    return;
  }
  const step: StepRow = { ...newScenarioStep(type, steps.value.length + 1), key: `new-${++seq}` };
  steps.value = [...steps.value, step];
  selectedKey.value = step.key;
  rightTab.value = 'step';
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
  if (step.id) removedStepIds.value = new Set(removedStepIds.value).add(step.id);
  if (selectedKey.value === key) selectedKey.value = steps.value[0]?.key ?? null;
}

function moveStep(key: string, offset: -1 | 1): void {
  const index = steps.value.findIndex((item) => item.key === key);
  const target = index + offset;
  if (index < 0 || target < 0 || target >= steps.value.length) return;
  const next = [...steps.value];
  [next[index], next[target]] = [next[target], next[index]];
  steps.value = next;
}

function isStepType(value: unknown): value is ScenarioStepType {
  return value === 'API' || value === 'DELAY';
}

/** 切换步骤类型时清理另一种类型才有的字段 */
function changeSelectedStepType(value: unknown): void {
  const step = selectedStep.value;
  if (!step || !isStepType(value) || step.type === value) return;
  step.type = value;
  if (value === 'DELAY') {
    step.apiId = null;
    step.variables = [];
    if (step.delayMs === null) step.delayMs = 1000;
  } else {
    step.delayMs = null;
  }
}

function onDelayChange(value: number | undefined): void {
  const step = selectedStep.value;
  if (step) step.delayMs = value ?? null;
}

// ---------------------------------------------------------------------------
// 保存 / 删除
// ---------------------------------------------------------------------------

/** 把本地步骤变化同步到后端，最后按当前顺序重排 */
async function syncSteps(scenarioId: Id): Promise<void> {
  for (const stepId of removedStepIds.value) {
    await deleteScenarioStep(scenarioId, stepId);
    removedStepIds.value.delete(stepId);
  }
  const orderedIds: string[] = [];
  for (const step of steps.value) {
    if (step.id === null) {
      // 创建成功后立刻记下 id：中途失败再重试时不会重复创建
      step.id = (await addScenarioStep(scenarioId, stepToRequest(step))).id;
    } else if (serializeStep(step) !== savedBodies.value.get(step.id)) {
      await updateScenarioStep(scenarioId, step.id, stepToRequest(step));
    }
    if (step.id !== null) orderedIds.push(step.id);
  }
  if (orderedIds.length > 0) await updateScenarioStepOrder(scenarioId, orderedIds);
}

async function save(): Promise<void> {
  if (saving.value) return;
  if (!(await validateForm(basicFormRef.value))) return;
  const variableError = validateScenarioVariables(form.variables);
  if (variableError) {
    ElMessage.error(variableError);
    rightTab.value = 'scenario';
    return;
  }
  if (steps.value.length > SCENARIO_STEP_MAX) {
    ElMessage.error(`步骤不能超过 ${SCENARIO_STEP_MAX} 个`);
    return;
  }
  for (const [index, step] of steps.value.entries()) {
    const message = validateScenarioStep(step, `步骤 ${index + 1}`);
    if (message) {
      ElMessage.error(message);
      selectedKey.value = step.key;
      rightTab.value = 'step';
      return;
    }
  }

  const request: ScenarioRequest = {
    name: form.name.trim(),
    description: form.description.trim() || null,
    environmentId: form.environmentId,
    variables: keyValuesToRecord(form.variables),
    failureStrategy: form.failureStrategy,
  };
  saving.value = true;
  try {
    let id = currentId.value;
    if (id) {
      await updateScenario(id, request);
    } else {
      id = (await createScenario(projectId.value, request)).id;
      currentId.value = id;
    }
    await syncSteps(id);
    ElMessage.success('保存成功');
    if (routeScenarioId.value !== id) {
      void router.replace({ name: 'scenario-editor', params: { projectId: projectId.value, scenarioId: id } });
    }
    // 重新加载，拿到后端维护的 sort、步骤 id 与时间
    await load();
  } catch {
    // 请求层已提示；已成功的部分保留了状态，修正后可再次保存
  } finally {
    saving.value = false;
  }
}

async function remove(): Promise<void> {
  const id = currentId.value;
  if (!id) return;
  const confirmed = await confirmAction(`确定删除场景“${form.name.trim()}”吗？`, '删除场景', {
    type: 'error',
    confirmButtonText: '删除',
  });
  if (!confirmed) return;
  try {
    await deleteScenario(id);
    // 场景已不存在，离开时不再提示未保存
    snapshotAll();
    ElMessage.success('场景已删除');
    void router.push({ name: 'scenario-list', params: { projectId: projectId.value } });
  } catch {
    // 请求层已提示
  }
}

function back(): void {
  void router.push({ name: 'scenario-list', params: { projectId: projectId.value } });
}

onBeforeRouteLeave(async () => {
  if (!dirty.value) return true;
  return confirmAction('有未保存的修改，离开后将丢失，确定离开吗？', '未保存的修改', {
    confirmButtonText: '离开',
    cancelButtonText: '留在本页',
  });
});

onMounted(async () => {
  await Promise.all([
    load(),
    searchApis(''),
    projectStore.loadEnvironments().catch(() => {
      // 请求层已提示；环境下拉为空
    }),
  ]);
  await loadExtraApiOptions();
});
</script>

<template>
  <div v-loading="loading" element-loading-text="加载中…" class="page-fill">
    <div class="toolbar card">
      <el-button :icon="Back" @click="back">返回</el-button>
      <el-form ref="basicFormRef" :model="form" :rules="basicRules" inline class="inline-form" @submit.prevent="save">
        <el-form-item prop="name">
          <el-input v-model="form.name" placeholder="场景名称（必填）" maxlength="100" class="name-input" :disabled="loadError" />
        </el-form-item>
        <el-form-item label="环境">
          <el-select v-model="form.environmentId" clearable placeholder="默认环境（可选）" class="env-select" :disabled="loadError">
            <el-option
              v-for="environment in projectStore.environments"
              :key="environment.id"
              :label="environment.name"
              :value="environment.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="失败策略">
          <el-radio-group v-model="form.failureStrategy" :disabled="loadError">
            <el-radio v-for="option in FAILURE_STRATEGY_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <el-tag v-if="dirty" type="warning" size="small" disable-transitions>未保存</el-tag>
      <span class="flex-spacer" />
      <el-button v-if="isEdit" link type="danger" :icon="Delete" :disabled="loadError" @click="remove">删除</el-button>
      <el-button type="primary" :icon="Check" :loading="saving" :disabled="loadError" @click="save">保存</el-button>
    </div>

    <div v-if="loadError" class="card">
      <el-result icon="error" title="场景加载失败" :sub-title="loadErrorMessage">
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
            <span class="muted">{{ steps.length }}/{{ SCENARIO_STEP_MAX }}</span>
          </span>
          <span class="flex-spacer" />
          <el-button type="primary" plain size="small" :icon="Plus" @click="addStep('API')">API 步骤</el-button>
          <el-button plain size="small" :icon="Timer" @click="addStep('DELAY')">延时</el-button>
        </div>
        <div class="pane-scroll">
          <el-table
            :data="steps"
            size="small"
            row-key="key"
            :row-class-name="(data) => (isRowSelected(data.row.key) ? 'is-selected' : '')"
            empty-text="还没有步骤，点击右上角“API 步骤”或“延时”添加"
            @row-click="(row) => (selectedKey = row.key)"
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
            <el-table-column label="名称" min-width="150" show-overflow-tooltip>
              <template #default="{ row }">{{ row.name || '未命名' }}</template>
            </el-table-column>
            <el-table-column label="类型" width="76" align="center">
              <template #default="{ row }">
                <el-tag :type="row.type === 'DELAY' ? 'warning' : 'info'" size="small" disable-transitions>
                  {{ row.type === 'DELAY' ? '延时' : 'API' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="内容" min-width="200" show-overflow-tooltip>
              <template #default="{ row }">
                <span v-if="row.type === 'DELAY'">{{ row.delayMs ?? '—' }} 毫秒</span>
                <span v-else>{{ apiName(row.apiId) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="120" align="center">
              <template #default="{ row, $index }">
                <el-button link :icon="ArrowUp" title="上移" :disabled="$index === 0" @click.stop="moveStep(row.key, -1)" />
                <el-button link :icon="ArrowDown" title="下移" :disabled="$index === steps.length - 1" @click.stop="moveStep(row.key, 1)" />
                <el-button link type="danger" :icon="Delete" title="删除" @click.stop="removeStep(row.key)" />
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>

      <!-- 右：步骤配置 / 场景信息 -->
      <div class="card editor-pane">
        <el-tabs v-model="rightTab" class="right-tabs">
          <el-tab-pane label="步骤配置" name="step">
            <div class="pane-scroll tab-scroll">
              <el-empty v-if="!selectedStep" description="点击左侧步骤进行配置，或添加新步骤" :image-size="90" />
              <el-form v-else label-width="104px" @submit.prevent>
                <el-form-item label="步骤名称" required>
                  <el-input v-model="selectedStep.name" maxlength="100" placeholder="如：查询用户" />
                </el-form-item>
                <el-form-item label="类型" required>
                  <el-radio-group :model-value="selectedStep.type" @update:model-value="changeSelectedStepType">
                    <el-radio-button value="API">API 步骤</el-radio-button>
                    <el-radio-button value="DELAY">延时</el-radio-button>
                  </el-radio-group>
                </el-form-item>

                <template v-if="selectedStep.type === 'API'">
                  <el-form-item label="执行接口" required>
                    <el-select
                      v-model="selectedStep.apiId"
                      filterable
                      remote
                      :remote-method="searchApis"
                      :loading="apiLoading"
                      placeholder="输入接口名称关键字搜索"
                      class="full"
                    >
                      <el-option v-for="option in apiChoices" :key="option.id" :label="option.name" :value="option.id">
                        <div class="api-option">
                          <span class="api-option-name">{{ option.name }}</span>
                          <span class="muted mono ellipsis">{{ option.method }} {{ option.path }}</span>
                        </div>
                      </el-option>
                    </el-select>
                    <div class="form-hint">
                      最多显示前 {{ API_SEARCH_PAGE_SIZE }} 条（共 {{ apiTotal }} 条），可输入名称缩小范围。
                    </div>
                  </el-form-item>
                  <el-form-item label="步骤变量">
                    <KeyValueEditor
                      v-model="selectedStep.variables"
                      :enableable="false"
                      key-label="变量名"
                      value-label="值"
                      key-placeholder="token"
                      value-placeholder="abc"
                    />
                    <div class="form-hint">{{ VARIABLE_HINT }}</div>
                  </el-form-item>
                </template>

                <el-form-item v-else label="延时时长（毫秒）" required>
                  <el-input-number
                    :model-value="selectedStep.delayMs ?? undefined"
                    :min="DELAY_MIN_MS"
                    :max="DELAY_MAX_MS"
                    :step="100"
                    :precision="0"
                    controls-position="right"
                    @update:model-value="onDelayChange"
                  />
                  <span class="form-hint inline">范围 {{ DELAY_MIN_MS }} ~ {{ DELAY_MAX_MS }}</span>
                </el-form-item>

                <el-form-item label="启用">
                  <el-switch v-model="selectedStep.enable" />
                  <span class="form-hint inline">关闭后执行时跳过该步骤</span>
                </el-form-item>
              </el-form>
            </div>
          </el-tab-pane>

          <el-tab-pane label="场景信息" name="scenario">
            <div class="pane-scroll tab-scroll">
              <el-form label-width="104px" @submit.prevent>
                <el-form-item label="描述">
                  <el-input v-model="form.description" type="textarea" :rows="3" maxlength="1000" show-word-limit placeholder="选填" />
                </el-form-item>
                <el-form-item label="场景变量">
                  <KeyValueEditor
                    v-model="form.variables"
                    :enableable="false"
                    key-label="变量名"
                    value-label="值"
                    key-placeholder="username"
                    value-placeholder="demo"
                  />
                  <div class="form-hint">
                    场景变量对全部步骤生效；变量优先级：提取变量 &gt; 步骤变量 &gt; 场景变量 &gt; 环境变量。
                  </div>
                </el-form-item>
              </el-form>
            </div>
          </el-tab-pane>
        </el-tabs>
      </div>
    </div>
  </div>
</template>

<style scoped>
.inline-form :deep(.el-form-item) {
  margin-bottom: 0;
}

.name-input {
  width: 240px;
}

.env-select {
  width: 180px;
}

.editor-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 11fr) minmax(0, 9fr);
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

.api-option {
  display: flex;
  align-items: center;
  gap: 12px;
}

.api-option-name {
  flex: none;
  max-width: 60%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

:deep(.el-table__row.is-selected > td.el-table__cell) {
  background: var(--el-color-primary-light-9);
}

:deep(.el-table__row) {
  cursor: pointer;
}
</style>
