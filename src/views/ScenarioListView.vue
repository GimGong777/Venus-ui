<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Plus, Refresh, Search } from '@element-plus/icons-vue';
import { deleteScenario, getScenarios } from '@/api/scenario';
import type { ScenarioDTO } from '@/api/types';
import { useProjectStore } from '@/store/project';
import { confirmAction, routeParam } from '@/utils/common';
import { formatDateTime } from '@/utils/format';

/** 场景列表：接口不分页，关键字在页面内按名称 / 描述过滤；projectId 可由顶层“用例管理”传入 */
const props = defineProps<{ projectId?: string }>();
const route = useRoute();
const router = useRouter();
const projectStore = useProjectStore();
const projectId = computed(() => props.projectId || routeParam(route.params.projectId));

const list = ref<ScenarioDTO[]>([]);
const loading = ref(false);
const keyword = ref('');

const filtered = computed(() => {
  const text = keyword.value.trim().toLowerCase();
  if (!text) return list.value;
  return list.value.filter(
    (item) => item.name.toLowerCase().includes(text) || (item.description ?? '').toLowerCase().includes(text),
  );
});

function strategyLabel(value: string): string {
  return value === 'CONTINUE' ? '失败继续' : '失败即停';
}

function variableCount(item: ScenarioDTO): number {
  return Object.keys(item.variables ?? {}).length;
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    const [scenarios] = await Promise.all([
      getScenarios(projectId.value),
      // 环境列表用于把默认环境 ID 显示成名称，失败不影响列表
      projectStore.loadEnvironments().catch(() => []),
    ]);
    list.value = [...scenarios].sort((a, b) => new Date(b.updateTime).getTime() - new Date(a.updateTime).getTime());
  } catch {
    list.value = [];
  } finally {
    loading.value = false;
  }
}

function openCreate(): void {
  void router.push({ name: 'scenario-create', params: { projectId: projectId.value } });
}

function openEditor(id: string): void {
  void router.push({ name: 'scenario-editor', params: { projectId: projectId.value, scenarioId: id } });
}

async function remove(row: ScenarioDTO): Promise<void> {
  const confirmed = await confirmAction(`确定删除场景“${row.name}”吗？`, '删除场景', {
    type: 'error',
    confirmButtonText: '删除',
  });
  if (!confirmed) return;
  try {
    await deleteScenario(row.id);
    await load();
  } catch {
    // 请求层已提示
  }
}

/** 表格行的类型是 Element Plus 的通用行类型，这里按 id 找回完整对象再执行删除 */
async function removeById(id: string): Promise<void> {
  const target = list.value.find((item) => item.id === id);
  if (target) await remove(target);
}

onMounted(load);
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <span class="card-title">场景</span>
      <el-input v-model="keyword" placeholder="按名称或描述过滤" clearable class="search-input">
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <span class="flex-spacer" />
      <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
      <el-button type="primary" :icon="Plus" @click="openCreate">新建场景</el-button>
    </div>

    <div class="card">
      <el-table
        v-loading="loading"
        :data="filtered"
        stripe
        empty-text="暂无场景，点击右上角“新建场景”开始"
        @row-click="(row) => openEditor(row.id)"
      >
        <el-table-column label="场景名称" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">
            <el-link type="primary" underline="never">{{ row.name }}</el-link>
          </template>
        </el-table-column>
        <el-table-column label="描述" min-width="260" show-overflow-tooltip>
          <template #default="{ row }">{{ row.description || '—' }}</template>
        </el-table-column>
        <el-table-column label="默认环境" width="140" show-overflow-tooltip>
          <template #default="{ row }">{{ projectStore.environmentName(row.environmentId) }}</template>
        </el-table-column>
        <el-table-column label="失败策略" width="110" align="center">
          <template #default="{ row }">
            <el-tag :type="row.failureStrategy === 'CONTINUE' ? 'warning' : 'info'" size="small" disable-transitions>
              {{ strategyLabel(row.failureStrategy) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="变量" width="80" align="center">
          <template #default="{ row }">{{ variableCount(row as ScenarioDTO) }}</template>
        </el-table-column>
        <el-table-column label="更新时间" width="165">
          <template #default="{ row }">{{ formatDateTime(row.updateTime) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click.stop="openEditor(row.id)">编辑</el-button>
            <el-button link type="danger" @click.stop="removeById(row.id)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<style scoped>
.search-input {
  width: 260px;
}

:deep(.el-table__row) {
  cursor: pointer;
}
</style>
