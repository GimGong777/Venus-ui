<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import { Delete, Edit, Plus, Refresh } from '@element-plus/icons-vue';
import { createEnvironment, deleteEnvironment, updateEnvironment } from '@/api/environment';
import { getErrorMessage } from '@/api/request';
import type { EnvironmentDTO, EnvironmentRequest, KeyValue } from '@/api/types';
import KeyValueEditor from '@/components/KeyValueEditor.vue';
import { useProjectStore } from '@/store/project';
import { cloneJson, confirmAction, keyValuesToRecord, recordToKeyValues, validateForm, validateKeyValues } from '@/utils/common';
import { formatDateTime } from '@/utils/format';

/** 花括号写法放在脚本里，避免被模板当成插值解析 */
const BASE_URL_HINT = '{{baseUrl}}';

/**
 * 环境管理（顶层独立菜单，全局环境）：环境的增删改查、启用切换与变量维护。
 * 环境不再关联项目，所有登录用户共用同一份环境列表；执行/调试时按 ID 引用。
 */
const router = useRouter();
const projectStore = useProjectStore();
const environments = computed(() => projectStore.environments);

const loading = ref(false);
const loadError = ref(false);
const loadErrorMessage = ref('');

async function loadAll(): Promise<void> {
  loading.value = true;
  loadError.value = false;
  try {
    await projectStore.loadEnvironments(true);
  } catch (error) {
    loadError.value = true;
    loadErrorMessage.value = getErrorMessage(error);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadAll();
});

// ---------------------------------------------------------------------------
// 环境表单
// ---------------------------------------------------------------------------

interface EnvForm {
  name: string;
  baseUrl: string;
  headers: KeyValue[];
  variables: KeyValue[];
  enable: boolean;
}

const environmentDialog = ref(false);
const environmentSaving = ref(false);
/** 非空表示编辑该环境 */
const editingEnvironment = ref<EnvironmentDTO | null>(null);
const environmentFormRef = ref<FormInstance>();
const environmentForm = reactive<EnvForm>({ name: '', baseUrl: '', headers: [], variables: [], enable: true });

const environmentRules: FormRules<EnvForm> = {
  name: [
    { required: true, message: '请输入环境名称', trigger: 'blur' },
    { max: 50, message: '环境名称不能超过 50 个字符', trigger: 'blur' },
  ],
  baseUrl: [
    { required: true, message: '请输入 Base URL', trigger: 'blur' },
    { pattern: /^https?:\/\//i, message: 'Base URL 必须以 http:// 或 https:// 开头', trigger: 'blur' },
  ],
};

function openEnvironmentCreate(): void {
  editingEnvironment.value = null;
  Object.assign(environmentForm, { name: '', baseUrl: '', headers: [], variables: [], enable: true });
  environmentDialog.value = true;
}

function openEnvironmentEdit(environment: EnvironmentDTO): void {
  editingEnvironment.value = environment;
  Object.assign(environmentForm, {
    name: environment.name,
    baseUrl: environment.baseUrl,
    headers: cloneJson(environment.headers ?? []),
    variables: recordToKeyValues(environment.variables),
    enable: environment.enable,
  });
  environmentDialog.value = true;
}

/** 表单 → 请求体 */
function toEnvironmentRequest(form: EnvForm): EnvironmentRequest {
  return {
    name: form.name.trim(),
    // 去掉末尾的斜杠，避免与以 / 开头的接口路径拼出 //
    baseUrl: form.baseUrl.trim().replace(/\/+$/, ''),
    headers: form.headers.map((row) => ({ key: row.key.trim(), value: row.value, enabled: row.enabled })),
    variables: keyValuesToRecord(form.variables),
    enable: form.enable,
  };
}

/** 表单里的键值表格校验：返回第一条错误信息，合法时返回 null */
function validateEnvironmentForm(form: EnvForm): string | null {
  return (
    validateKeyValues(form.headers, { label: '公共 Header' }) ??
    validateKeyValues(form.variables, { label: '环境变量', unique: true, variableName: true })
  );
}

async function submitEnvironment(): Promise<void> {
  if (environmentSaving.value) return;
  if (!(await validateForm(environmentFormRef.value))) return;
  const error = validateEnvironmentForm(environmentForm);
  if (error) {
    ElMessage.error(error);
    return;
  }
  environmentSaving.value = true;
  try {
    const target = editingEnvironment.value;
    if (target) {
      await updateEnvironment(target.id, toEnvironmentRequest(environmentForm));
    } else {
      await createEnvironment(toEnvironmentRequest(environmentForm));
    }
    ElMessage.success(target ? '环境已更新' : '环境已创建');
    environmentDialog.value = false;
    await projectStore.loadEnvironments(true);
  } catch {
    // 请求层已提示
  } finally {
    environmentSaving.value = false;
  }
}

async function toggleEnvironment(environment: EnvironmentDTO, enable: boolean): Promise<void> {
  try {
    await updateEnvironment(environment.id, {
      name: environment.name,
      baseUrl: environment.baseUrl,
      headers: environment.headers ?? [],
      variables: environment.variables ?? {},
      enable,
    });
  } catch {
    // 请求层已提示
  }
  // 成功或失败都以服务端数据为准，刷新开关状态
  await projectStore.loadEnvironments(true).catch(() => {
    // 刷新失败时保持现状
  });
}

async function removeEnvironment(environment: EnvironmentDTO): Promise<void> {
  const confirmed = await confirmAction(
    `确定删除环境“${environment.name}”吗？引用该环境的接口调试、场景和执行任务将无法使用它。`,
    '删除环境',
    { type: 'error', confirmButtonText: '删除' },
  );
  if (!confirmed) return;
  try {
    await deleteEnvironment(environment.id);
    ElMessage.success('环境已删除');
    await projectStore.loadEnvironments(true);
  } catch {
    // 请求层已提示
  }
}

function variableCount(environment: EnvironmentDTO): number {
  return Object.keys(environment.variables ?? {}).length;
}
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <span class="card-title">环境</span>
      <span class="flex-spacer" />
      <el-button :icon="Refresh" :loading="loading" @click="loadAll">刷新</el-button>
      <el-button type="primary" :icon="Plus" @click="openEnvironmentCreate">新建环境</el-button>
    </div>

    <div v-if="loadError" class="card">
      <el-result icon="error" title="环境加载失败" :sub-title="loadErrorMessage">
        <template #extra>
          <el-button type="primary" @click="router.push({ name: 'projects' })">返回项目列表</el-button>
          <el-button @click="loadAll">重试</el-button>
        </template>
      </el-result>
    </div>

    <div v-else v-loading="loading" class="card">
      <div class="muted env-tip">全局共享环境：Base URL、公共 Header 与变量在接口调试、UI 调试和执行任务时生效</div>
      <el-table :data="environments" stripe empty-text="暂无环境，请先新建环境">
        <el-table-column label="名称" min-width="140" show-overflow-tooltip>
          <template #default="{ row }">
            <el-link type="primary" underline="never" @click="openEnvironmentEdit(row as EnvironmentDTO)">{{ row.name }}</el-link>
          </template>
        </el-table-column>
        <el-table-column label="Base URL" min-width="240" show-overflow-tooltip>
          <template #default="{ row }"><span class="mono">{{ row.baseUrl }}</span></template>
        </el-table-column>
        <el-table-column label="Header" width="80" align="center">
          <template #default="{ row }">{{ row.headers?.length ?? 0 }}</template>
        </el-table-column>
        <el-table-column label="变量" width="80" align="center">
          <template #default="{ row }">{{ variableCount(row as EnvironmentDTO) }}</template>
        </el-table-column>
        <el-table-column label="启用" width="90" align="center">
          <template #default="{ row }">
            <el-switch
              :model-value="row.enable"
              @change="(value: string | number | boolean) => toggleEnvironment(row as EnvironmentDTO, Boolean(value))"
            />
          </template>
        </el-table-column>
        <el-table-column label="更新时间" width="165">
          <template #default="{ row }">{{ formatDateTime(row.updateTime) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="140">
          <template #default="{ row }">
            <el-button link type="primary" :icon="Edit" @click="openEnvironmentEdit(row as EnvironmentDTO)">编辑</el-button>
            <el-button link type="danger" :icon="Delete" @click="removeEnvironment(row as EnvironmentDTO)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 新建 / 编辑环境 -->
    <el-dialog
      v-model="environmentDialog"
      :title="editingEnvironment ? '编辑环境' : '新建环境'"
      width="680px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form ref="environmentFormRef" :model="environmentForm" :rules="environmentRules" label-width="96px" @submit.prevent="submitEnvironment">
        <el-form-item label="名称" prop="name">
          <el-input v-model="environmentForm.name" maxlength="50" show-word-limit placeholder="如：测试环境" />
        </el-form-item>
        <el-form-item label="Base URL" prop="baseUrl">
          <el-input v-model="environmentForm.baseUrl" class="mono" placeholder="https://api.example.com" />
          <div class="form-hint">接口的相对路径会拼在它后面；UI 用例里用 {{ BASE_URL_HINT }} 引用。</div>
        </el-form-item>
        <el-form-item label="公共 Header">
          <KeyValueEditor v-model="environmentForm.headers" key-label="Header" value-label="值" key-placeholder="Authorization" value-placeholder="Bearer {{token}}" />
        </el-form-item>
        <el-form-item label="环境变量">
          <KeyValueEditor v-model="environmentForm.variables" :enableable="false" key-label="变量名" value-label="值" key-placeholder="username" value-placeholder="demo" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="environmentForm.enable" />
          <span class="form-hint inline">停用后不能用于执行任务</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="environmentDialog = false">取消</el-button>
        <el-button type="primary" :loading="environmentSaving" @click="submitEnvironment">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.env-tip {
  margin-bottom: 12px;
}

.form-hint {
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.form-hint.inline {
  margin-left: 10px;
}
</style>
