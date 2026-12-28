<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Refresh } from '@element-plus/icons-vue';
import { useProjectStore } from '@/store/project';
import ApiListView from '@/views/ApiListView.vue';
import ScenarioListView from '@/views/ScenarioListView.vue';
import UiCaseListView from '@/views/UiCaseListView.vue';

/**
 * 用例管理（顶层独立菜单）：先选择项目，再用标签页管理该项目的接口、场景、UI 用例。
 * 项目列表与当前选中项目统一放在 projectStore，与顶栏项目切换器保持同步；
 * 三个标签复用各项目的列表视图（通过 projectId prop 传入项目，不再依赖路由参数）。
 */
const router = useRouter();
const projectStore = useProjectStore();
const loading = ref(false);
const loadError = ref(false);
const activeTab = ref<'apis' | 'scenarios' | 'ui-cases'>('apis');

const projects = computed(() => projectStore.projects);
const selectedProjectId = computed(() => projectStore.selectedProjectId);
const selectedProject = computed(() => projectStore.selectedProject);

async function load(force = false): Promise<void> {
  loading.value = true;
  loadError.value = false;
  try {
    await projectStore.loadProjects(force);
  } catch {
    loadError.value = true;
  } finally {
    loading.value = false;
  }
}

function onProjectChange(id: string): void {
  projectStore.selectProject(id);
}

function goProjects(): void {
  void router.push('/projects');
}

onMounted(() => {
  void load();
});
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <span class="card-title">用例管理</span>
      <el-select
        :model-value="selectedProjectId"
        filterable
        placeholder="请选择项目"
        class="project-select"
        :loading="loading"
        @change="onProjectChange"
      >
        <el-option v-for="project in projects" :key="project.id" :label="project.name" :value="project.id" />
      </el-select>
      <span v-if="selectedProject" class="muted">当前项目：{{ selectedProject.name }}</span>
      <span class="flex-spacer" />
      <el-button :icon="Refresh" :loading="loading" @click="load(true)">刷新</el-button>
    </div>

    <el-alert v-if="loadError" type="error" title="项目列表加载失败，请点击“刷新”重试" show-icon :closable="false" />

    <div v-else-if="!loading && !projects.length" class="card empty-card">
      <el-empty description="还没有可管理的项目，请先在项目列表中创建或加入项目">
        <el-button type="primary" @click="goProjects">前往项目列表</el-button>
      </el-empty>
    </div>

    <div v-else v-loading="loading" class="card case-card">
      <el-tabs v-if="selectedProjectId" v-model="activeTab" class="case-tabs">
        <el-tab-pane label="接口" name="apis" lazy>
          <ApiListView :project-id="selectedProjectId" :key="`apis-${selectedProjectId}`" />
        </el-tab-pane>
        <el-tab-pane label="场景" name="scenarios" lazy>
          <ScenarioListView :project-id="selectedProjectId" :key="`scenarios-${selectedProjectId}`" />
        </el-tab-pane>
        <el-tab-pane label="UI 用例" name="ui-cases" lazy>
          <UiCaseListView :project-id="selectedProjectId" :key="`ui-cases-${selectedProjectId}`" />
        </el-tab-pane>
      </el-tabs>
    </div>
  </div>
</template>

<style scoped>
.project-select {
  width: 260px;
}

.empty-card {
  padding: 32px 16px;
}

.case-card {
  padding: 8px 16px 16px;
}

.case-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
}

/* 复用的列表视图已有外层 .page / 工具条 / 卡片样式，嵌套时压平避免双层卡片 */
.case-tabs :deep(.page) {
  gap: 12px;
}

.case-tabs :deep(.page > .toolbar:not(.card)) {
  padding: 0;
  border: none;
  background: transparent;
  box-shadow: none;
}

.case-tabs :deep(.page > .toolbar .card-title) {
  display: none;
}

.case-tabs :deep(.page > .card),
.case-tabs :deep(.page > .card:hover) {
  padding: 0;
  border: none;
  box-shadow: none;
}
</style>
