<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import { Delete, Edit, Plus, Refresh, Right } from '@element-plus/icons-vue';
import {
  createProject,
  deleteProject,
  updateProject,
} from '@/api/project';
import type { ProjectDTO } from '@/api/types';
import { useProjectStore } from '@/store/project';
import { confirmAction, validateForm } from '@/utils/common';
import { formatDateTime } from '@/utils/format';

/**
 * 项目列表：项目已与成员解耦，所有登录用户看到全部项目并可管理。
 * 项目列表使用 projectStore，与顶栏项目切换器、侧栏菜单的当前项目保持同步。
 */
const router = useRouter();
const projectStore = useProjectStore();

const projects = computed(() => projectStore.projects);
const loading = ref(false);
const loadError = ref(false);

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = false;
  try {
    await projectStore.loadProjects(true);
  } catch {
    loadError.value = true;
  } finally {
    loading.value = false;
  }
}

function enterProject(projectId: string): void {
  void router.push({ name: 'api-list', params: { projectId } });
}

// ---------------------------------------------------------------------------
// 新建 / 编辑项目
// ---------------------------------------------------------------------------

const dialog = ref(false);
/** 非空表示编辑该项目 */
const editing = ref<ProjectDTO | null>(null);
const saving = ref(false);
const formRef = ref<FormInstance>();
const form = reactive({ name: '', description: '', enable: true });

const rules: FormRules<typeof form> = {
  name: [
    { required: true, message: '请输入项目名称', trigger: 'blur' },
    { max: 100, message: '项目名称不能超过 100 个字符', trigger: 'blur' },
  ],
  description: [{ max: 500, message: '描述不能超过 500 个字符', trigger: 'blur' }],
};

function openCreate(): void {
  editing.value = null;
  Object.assign(form, { name: '', description: '', enable: true });
  dialog.value = true;
}

function findProject(projectId: string): ProjectDTO | undefined {
  return projects.value.find((item) => item.id === projectId);
}

function openEdit(projectId: string): void {
  const project = findProject(projectId);
  if (!project) return;
  editing.value = project;
  Object.assign(form, { name: project.name, description: project.description ?? '', enable: project.enable });
  dialog.value = true;
}

async function submit(): Promise<void> {
  if (!(await validateForm(formRef.value))) return;
  const name = form.name.trim();
  const description = form.description.trim() || null;
  saving.value = true;
  try {
    const target = editing.value;
    if (target) {
      await updateProject(target.id, { name, description, enable: form.enable });
      ElMessage.success('项目已更新');
    } else {
      await createProject({ name, description });
      ElMessage.success('项目已创建');
    }
    dialog.value = false;
    await load();
  } catch {
    // 请求层已提示
  } finally {
    saving.value = false;
  }
}

async function removeProject(projectId: string): Promise<void> {
  const project = findProject(projectId);
  if (!project) return;
  const confirmed = await confirmAction(
    `确定删除项目“${project.name}”吗？项目下的接口、场景、UI 用例和报告将不再可见，该操作不可恢复。`,
    '删除项目',
    { type: 'error', confirmButtonText: '删除' },
  );
  if (!confirmed) return;
  try {
    await deleteProject(project.id);
    ElMessage.success('项目已删除');
    await load();
  } catch {
    // 请求层已提示
  }
}

onMounted(load);
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <span class="card-title">项目列表</span>
      <span class="flex-spacer" />
      <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
      <el-button type="primary" :icon="Plus" @click="openCreate()">新建项目</el-button>
    </div>

    <el-alert v-if="loadError" type="error" title="项目列表加载失败，请点击“刷新”重试" show-icon :closable="false" />
    <div v-else-if="!loading && !projects.length" class="card">
      <el-empty description="还没有项目，点击右上角新建" />
    </div>

    <div v-else v-loading="loading" class="card">
      <el-table :data="projects" stripe empty-text="暂无项目">
        <el-table-column label="项目名称" min-width="200">
          <template #default="{ row }">
            <el-link type="primary" underline="never" class="project-link" @click="enterProject(row.id)">
              {{ row.name }}
              <el-icon><Right /></el-icon>
            </el-link>
          </template>
        </el-table-column>
        <el-table-column label="描述" min-width="260" show-overflow-tooltip>
          <template #default="{ row }">{{ row.description || '—' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="row.enable ? 'success' : 'info'" size="small" disable-transitions>
              {{ row.enable ? '启用' : '停用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="创建时间" width="170">
          <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="230">
          <template #default="{ row }">
            <el-button link type="primary" @click="enterProject(row.id)">进入</el-button>
            <el-button link type="primary" :icon="Edit" @click="openEdit(row.id)">编辑</el-button>
            <el-button link type="danger" :icon="Delete" @click="removeProject(row.id)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog
      v-model="dialog"
      :title="editing ? '编辑项目' : '新建项目'"
      width="520px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="88px" @submit.prevent="submit">
        <el-form-item label="项目名称" prop="name">
          <el-input v-model="form.name" maxlength="100" show-word-limit placeholder="请输入项目名称" />
        </el-form-item>
        <el-form-item label="描述" prop="description">
          <el-input v-model="form.description" type="textarea" :rows="3" maxlength="500" show-word-limit placeholder="选填" />
        </el-form-item>
        <el-form-item v-if="editing" label="启用" prop="enable">
          <el-switch v-model="form.enable" />
          <span class="form-hint">停用后项目保留数据但无法执行</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialog = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submit">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.project-link {
  font-weight: 600;
  gap: 2px;
}

.form-hint {
  margin-left: 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
