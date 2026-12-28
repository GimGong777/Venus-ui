<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import { Back, CaretRight, Check, Delete } from '@element-plus/icons-vue';
import {
  BODY_TYPE_OPTIONS,
  HTTP_METHODS,
  createApi,
  debugApi,
  deleteApi,
  getApi,
  updateApi,
  validateApiDefinition,
} from '@/api/apiDefinition';
import { getErrorMessage } from '@/api/request';
import type { ApiDefinitionDTO, ApiDefinitionRequest, ApiStatus, AssertionDef, BodyType, ExtractorDef, Id, KeyValue, StepResultDTO } from '@/api/types';
import AssertionEditor from '@/components/AssertionEditor.vue';
import ExtractorEditor from '@/components/ExtractorEditor.vue';
import JsonBodyEditor from '@/components/JsonBodyEditor.vue';
import KeyValueEditor from '@/components/KeyValueEditor.vue';
import StepResultPanel from '@/components/StepResultPanel.vue';
import { useProjectStore } from '@/store/project';
import { cloneJson, confirmAction, isAbsoluteUrl, routeParam, validateForm } from '@/utils/common';

/**
 * 接口编辑器：新建 / 编辑接口定义 + 调试。
 * 左侧请求配置（Method + Path + 环境、Header / Query / Body、断言、提取），右侧调试结果。
 * 调试直接把当前表单内容作为 definition 发给后端，未保存的修改也可以调试。
 */
const route = useRoute();
const router = useRouter();
const projectStore = useProjectStore();

const projectId = computed(() => routeParam(route.params.projectId));
/** 为空表示新建 */
const apiId = computed(() => routeParam(route.params.apiId));
const isEdit = computed(() => apiId.value !== '');

// ---------------------------------------------------------------------------
// 表单
// ---------------------------------------------------------------------------

interface ApiForm {
  name: string;
  method: string;
  path: string;
  headers: KeyValue[];
  queryParams: KeyValue[];
  bodyType: BodyType;
  /** 界面里请求体用字符串编辑，NONE 类型保存时置为 null */
  body: string;
  assertions: AssertionDef[];
  extractors: ExtractorDef[];
  timeoutMs: number;
  status: ApiStatus;
  description: string;
}

function emptyForm(): ApiForm {
  return {
    name: '',
    method: 'GET',
    path: '/',
    headers: [],
    queryParams: [],
    bodyType: 'NONE',
    body: '',
    assertions: [{ type: 'STATUS_CODE', expression: null, operator: 'EQ', expected: '200' }],
    extractors: [],
    timeoutMs: 30000,
    status: 'READY',
    description: '',
  };
}

/** 详情 → 表单（逐字段拷贝，去掉 id / projectId / 时间） */
function formFromDto(dto: ApiDefinitionDTO): ApiForm {
  return {
    name: dto.name,
    method: dto.method,
    path: dto.path,
    headers: cloneJson(dto.headers ?? []),
    queryParams: cloneJson(dto.queryParams ?? []),
    bodyType: dto.bodyType,
    body: dto.body ?? '',
    assertions: cloneJson(dto.assertions ?? []),
    extractors: cloneJson(dto.extractors ?? []),
    timeoutMs: dto.timeoutMs,
    status: dto.status,
    description: dto.description ?? '',
  };
}

/** 表单 → 请求体 */
function formToRequest(form: ApiForm): ApiDefinitionRequest {
  const trimRows = (rows: KeyValue[]): KeyValue[] => rows.map((row) => ({ key: row.key.trim(), value: row.value, enabled: row.enabled }));
  return {
    name: form.name.trim(),
    method: form.method,
    path: form.path.trim(),
    headers: trimRows(form.headers),
    queryParams: trimRows(form.queryParams),
    bodyType: form.bodyType,
    body: form.bodyType === 'NONE' ? null : form.body,
    assertions: cloneJson(form.assertions).map((item) => ({
      ...item,
      expression: item.expression?.trim() || null,
      expected: item.expected.trim(),
    })),
    extractors: cloneJson(form.extractors).map((item) => ({
      ...item,
      name: item.name.trim(),
      expression: item.expression.trim(),
    })),
    timeoutMs: form.timeoutMs,
    status: form.status,
    description: form.description.trim() || null,
  };
}

const form = reactive<ApiForm>(emptyForm());

function serialize(): string {
  return JSON.stringify(form);
}

/** 最近一次加载 / 保存时的表单快照，用于判断是否有未保存修改 */
const snapshot = ref(serialize());
const dirty = computed(() => serialize() !== snapshot.value);

const loading = ref(false);
const loadError = ref(false);
const loadErrorMessage = ref('');

async function load(): Promise<void> {
  if (!apiId.value) {
    Object.assign(form, emptyForm());
    snapshot.value = serialize();
    loadError.value = false;
    return;
  }
  loading.value = true;
  loadError.value = false;
  try {
    const dto = await getApi(apiId.value);
    if (dto.projectId !== projectId.value) throw new Error('该接口不属于当前项目');
    Object.assign(form, formFromDto(dto));
    snapshot.value = serialize();
  } catch (error) {
    loadError.value = true;
    loadErrorMessage.value = getErrorMessage(error);
  } finally {
    loading.value = false;
  }
}

watch(apiId, load, { immediate: true });

// 调试用的环境列表
void projectStore.loadEnvironments().catch(() => {
  // 请求层已提示；环境下拉为空
});

// ---------------------------------------------------------------------------
// 基础校验
// ---------------------------------------------------------------------------

const basicFormRef = ref<FormInstance>();
const basicRules: FormRules<ApiForm> = {
  name: [
    { required: true, message: '请输入接口名称', trigger: 'blur' },
    { max: 100, message: '接口名称不能超过 100 个字符', trigger: 'blur' },
  ],
  path: [{ required: true, message: '请输入请求路径', trigger: 'blur' }],
};

const environmentId = ref<Id | null>(null);
const requestTab = ref<'headers' | 'queryParams' | 'body'>('headers');
const bodyMode = computed<'JSON' | 'FORM' | 'RAW'>(() => (form.bodyType === 'FORM' ? 'FORM' : form.bodyType === 'RAW' ? 'RAW' : 'JSON'));

/** JSON / 表单的示例内容（放在脚本里，避免属性值里出现转义引号） */
const BODY_PLACEHOLDER: Record<'JSON' | 'FORM', string> = { JSON: '{"name": "demo"}', FORM: '{"page": "1"}' };

/** 实际请求地址预览：完整 URL 原样使用，否则拼上环境 Base URL */
const urlPreview = computed(() => {
  const path = form.path.trim();
  if (!path) return '';
  if (isAbsoluteUrl(path)) return path;
  const environment = projectStore.environments.find((item) => item.id === environmentId.value);
  if (!environment) return path;
  return `${environment.baseUrl.replace(/\/+$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
});

// ---------------------------------------------------------------------------
// 保存 / 删除
// ---------------------------------------------------------------------------

const saving = ref(false);

async function save(): Promise<void> {
  if (!(await validateForm(basicFormRef.value))) return;
  const definition = formToRequest(form);
  const error = validateApiDefinition(definition);
  if (error) {
    ElMessage.error(error);
    return;
  }
  const savedSnapshot = serialize();
  saving.value = true;
  try {
    if (apiId.value) {
      await updateApi(apiId.value, definition);
      snapshot.value = savedSnapshot;
      ElMessage.success('保存成功');
    } else {
      const { id } = await createApi(projectId.value, definition);
      ElMessage.success('创建成功');
      // 切到编辑地址，之后的保存走更新接口；路由参数变化会重新加载
      snapshot.value = savedSnapshot;
      await router.replace({ name: 'api-editor', params: { projectId: projectId.value, apiId: id } });
    }
  } catch {
    // 请求层已提示
  } finally {
    saving.value = false;
  }
}

async function remove(): Promise<void> {
  const confirmed = await confirmAction(`确定删除接口“${form.name.trim()}”吗？`, '删除接口', {
    type: 'error',
    confirmButtonText: '删除',
  });
  if (!confirmed) return;
  try {
    await deleteApi(apiId.value);
    snapshot.value = serialize();
    ElMessage.success('接口已删除');
    void router.push({ name: 'api-list', params: { projectId: projectId.value } });
  } catch {
    // 请求层已提示
  }
}

function back(): void {
  void router.push({ name: 'api-list', params: { projectId: projectId.value } });
}

// 有未保存修改时离开前确认
onBeforeRouteLeave(async () => {
  if (!dirty.value) return true;
  return confirmAction('有未保存的修改，离开后将丢失，确定离开吗？', '未保存的修改', {
    confirmButtonText: '离开',
    cancelButtonText: '留在本页',
  });
});

// ---------------------------------------------------------------------------
// 调试
// ---------------------------------------------------------------------------

const debugging = ref(false);
const debugResult = ref<StepResultDTO | null>(null);
const debugError = ref<string | null>(null);

async function runDebug(): Promise<void> {
  if (debugging.value) return;
  const definition = formToRequest(form);
  const error = validateApiDefinition(definition);
  if (error) {
    ElMessage.error(error);
    return;
  }
  if (!environmentId.value && !isAbsoluteUrl(definition.path)) {
    ElMessage.error('未选择环境时，请求路径必须是 http(s):// 开头的完整 URL');
    return;
  }
  debugging.value = true;
  debugError.value = null;
  try {
    // 当前表单内容（可能未保存）作为 definition 发送；单次调试最长 120s
    debugResult.value = await debugApi(projectId.value, {
      environmentId: environmentId.value,
      apiId: null,
      definition,
    });
  } catch (reason) {
    debugResult.value = null;
    debugError.value = getErrorMessage(reason);
  } finally {
    debugging.value = false;
  }
}
</script>

<template>
  <div v-loading="loading" element-loading-text="加载中…" class="page-fill">
    <div class="toolbar card">
      <el-button :icon="Back" @click="back">返回</el-button>
      <el-input
        v-model="form.name"
        class="title-input"
        placeholder="接口名称（必填）"
        maxlength="100"
        :disabled="loadError"
      />
      <el-tag v-if="dirty" type="warning" size="small" disable-transitions>未保存</el-tag>
      <span class="flex-spacer" />
      <el-select v-model="environmentId" placeholder="调试环境" clearable class="env-select" :disabled="loadError">
        <el-option v-for="environment in projectStore.environments" :key="environment.id" :label="environment.name" :value="environment.id">
          <span>{{ environment.name }}</span>
          <span class="option-hint">{{ environment.enable ? '' : '已停用' }}</span>
        </el-option>
      </el-select>
      <el-button type="primary" :icon="Check" :loading="saving" :disabled="loadError" @click="save">保存</el-button>
      <el-button type="success" plain :icon="CaretRight" :loading="debugging" :disabled="loadError" @click="runDebug">
        {{ debugging ? '调试中…' : '调试' }}
      </el-button>
      <el-button v-if="isEdit" link type="danger" :icon="Delete" :disabled="loadError" @click="remove">删除</el-button>
    </div>

    <div v-if="loadError" class="card">
      <el-result icon="error" title="接口加载失败" :sub-title="loadErrorMessage">
        <template #extra>
          <el-button type="primary" @click="back">返回列表</el-button>
          <el-button @click="load">重试</el-button>
        </template>
      </el-result>
    </div>

    <div v-else class="editor-body">
      <!-- 左：请求配置 -->
      <div class="card editor-pane">
        <div class="pane-scroll">
          <el-form ref="basicFormRef" :model="form" :rules="basicRules" label-width="96px" label-position="left" @submit.prevent="save">
            <div class="request-line">
              <el-form-item label="请求" prop="method" class="method-item">
                <el-select v-model="form.method" class="full">
                  <el-option v-for="method in HTTP_METHODS" :key="method" :label="method" :value="method" />
                </el-select>
              </el-form-item>
              <el-form-item label-width="0" prop="path" class="path-item">
                <el-input v-model="form.path" class="mono" placeholder="/api/users/{{userId}} 或完整 URL" maxlength="500" />
              </el-form-item>
            </div>
            <div class="form-hint">
              实际请求地址：<span class="mono">{{ urlPreview || '—' }}</span>
            </div>

            <el-tabs v-model="requestTab" class="request-tabs">
              <el-tab-pane label="Header" name="headers">
                <KeyValueEditor
                  v-model="form.headers"
                  key-label="Header"
                  value-label="值"
                  key-placeholder="Content-Type"
                  value-placeholder="application/json"
                />
              </el-tab-pane>
              <el-tab-pane label="Query" name="queryParams">
                <KeyValueEditor v-model="form.queryParams" key-label="参数名" value-label="值" key-placeholder="page" value-placeholder="1" />
              </el-tab-pane>
              <el-tab-pane label="Body" name="body">
                <div class="body-toolbar">
                  <el-radio-group v-model="form.bodyType">
                    <el-radio-button v-for="option in BODY_TYPE_OPTIONS" :key="option.value" :value="option.value">
                      {{ option.label }}
                    </el-radio-button>
                  </el-radio-group>
                  <span class="muted">
                    {{ form.bodyType === 'FORM' ? '填写 JSON 对象，发送时转换为 k=v&k2=v2' : form.bodyType === 'RAW' ? '原样发送' : '' }}
                  </span>
                </div>
                <JsonBodyEditor
                  v-if="form.bodyType !== 'NONE'"
                  v-model="form.body"
                  :mode="bodyMode"
                  :placeholder="BODY_PLACEHOLDER[form.bodyType === 'FORM' ? 'FORM' : 'JSON']"
                />
                <div v-else class="muted">该请求不带请求体</div>
              </el-tab-pane>
            </el-tabs>

            <el-divider content-position="left">断言</el-divider>
            <AssertionEditor v-model="form.assertions" />

            <el-divider content-position="left">提取</el-divider>
            <ExtractorEditor v-model="form.extractors" />

            <el-collapse class="more-settings">
              <el-collapse-item title="更多设置" name="more">
                <el-form-item label="超时（毫秒）">
                  <el-input-number v-model="form.timeoutMs" :min="1000" :max="120000" :step="1000" controls-position="right" />
                  <span class="form-hint inline">范围 1000 ~ 120000</span>
                </el-form-item>
                <el-form-item label="状态">
                  <el-radio-group v-model="form.status">
                    <el-radio value="DRAFT">草稿</el-radio>
                    <el-radio value="READY">就绪</el-radio>
                  </el-radio-group>
                </el-form-item>
                <el-form-item label="描述">
                  <el-input v-model="form.description" type="textarea" :rows="2" maxlength="1000" show-word-limit placeholder="选填" />
                </el-form-item>
              </el-collapse-item>
            </el-collapse>
          </el-form>
        </div>
      </div>

      <!-- 右：调试结果 -->
      <div class="card editor-pane">
        <div class="toolbar pane-header">
          <span class="card-title">调试结果</span>
          <span class="flex-spacer" />
          <el-button type="success" plain size="small" :icon="CaretRight" :loading="debugging" @click="runDebug">调试</el-button>
        </div>
        <div class="pane-scroll">
          <el-empty v-if="!debugResult && !debugError" description="点击“调试”后在这里查看结果" :image-size="90" />
          <el-alert v-else-if="debugError" type="error" :title="debugError" description="请求未能完成，请检查环境地址、网络或后端服务" show-icon :closable="false" />
          <StepResultPanel v-else-if="debugResult" :result="debugResult" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.title-input {
  width: 320px;
}

.title-input :deep(.el-input__inner) {
  font-size: 16px;
  font-weight: 500;
}

.env-select {
  width: 200px;
}

.editor-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 16px;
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

.request-line {
  display: flex;
  gap: 8px;
}

.method-item {
  width: 196px;
  flex: none;
}

.path-item {
  flex: 1;
  min-width: 0;
}

.form-hint {
  margin: -8px 0 12px 96px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.form-hint.inline {
  margin: 0 0 0 10px;
}

.body-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}

.request-tabs {
  --el-tabs-header-height: 40px;
}

.more-settings {
  margin-top: 8px;
}

.option-hint {
  float: right;
  margin-left: 16px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

:deep(.el-form-item) {
  margin-bottom: 18px;
}

:deep(.el-form--label-left .el-form-item__label) {
  justify-content: flex-start;
}
</style>
