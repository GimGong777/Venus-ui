<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Plus, Refresh, Search } from '@element-plus/icons-vue';
import { deleteUiCase, getUiCases } from '@/api/uiCase';
import type { UiCaseDTO } from '@/api/types';
import { useProjectStore } from '@/store/project';
import { confirmAction, routeParam } from '@/utils/common';
import { formatDateTime } from '@/utils/format';

/** UI 用例列表：分页 + 关键字（后端按名称模糊匹配），不带步骤；projectId 可由顶层“用例管理”传入 */
const props = defineProps<{ projectId?: string }>();
const route = useRoute();
const router = useRouter();
const projectStore = useProjectStore();
const projectId = computed(() => props.projectId || routeParam(route.params.projectId));

const list = ref<UiCaseDTO[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
/** 输入框内容 */
const keywordInput = ref('');
/** 已生效的搜索关键字 */
const keyword = ref('');
const loading = ref(false);

async function load(): Promise<void> {
  loading.value = true;
  try {
    const [result] = await Promise.all([
      getUiCases(projectId.value, {
        page: page.value,
        pageSize: pageSize.value,
        keyword: keyword.value || undefined,
      }),
      // 环境列表用于把默认环境 ID 显示成名称，失败不影响列表
      projectStore.loadEnvironments().catch(() => []),
    ]);
    list.value = result.list;
    total.value = result.total;
  } catch {
    list.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

function search(): void {
  page.value = 1;
  keyword.value = keywordInput.value.trim();
  void load();
}

function onSizeChange(): void {
  page.value = 1;
  void load();
}

function strategyLabel(value: string): string {
  return value === 'CONTINUE' ? '失败继续' : '失败即停';
}

function openCreate(): void {
  void router.push({ name: 'ui-case-create', params: { projectId: projectId.value } });
}

function openEditor(id: string): void {
  void router.push({ name: 'ui-case-editor', params: { projectId: projectId.value, caseId: id } });
}

async function removeById(id: string): Promise<void> {
  const target = list.value.find((item) => item.id === id);
  if (!target) return;
  const confirmed = await confirmAction(`确定删除 UI 用例“${target.name}”吗？`, '删除 UI 用例', {
    type: 'error',
    confirmButtonText: '删除',
  });
  if (!confirmed) return;
  try {
    await deleteUiCase(target.id);
    // 删掉当前页最后一条时回退一页
    if (list.value.length === 1 && page.value > 1) page.value -= 1;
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
      <span class="card-title">UI 用例</span>
      <el-input
        v-model="keywordInput"
        placeholder="按用例名称搜索"
        clearable
        class="search-input"
        @keyup.enter="search"
        @clear="search"
      >
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <el-button :icon="Search" @click="search">搜索</el-button>
      <span class="flex-spacer" />
      <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
      <el-button type="primary" :icon="Plus" @click="openCreate">新建 UI 用例</el-button>
    </div>

    <div class="card">
      <el-table
        v-loading="loading"
        :data="list"
        stripe
        empty-text="暂无 UI 用例，点击右上角“新建 UI 用例”开始"
        @row-click="(row) => openEditor(row.id)"
      >
        <el-table-column label="用例名称" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">
            <el-link type="primary" underline="never">{{ row.name }}</el-link>
          </template>
        </el-table-column>
        <el-table-column label="描述" min-width="240" show-overflow-tooltip>
          <template #default="{ row }">{{ row.description || '—' }}</template>
        </el-table-column>
        <el-table-column label="默认环境" width="140" show-overflow-tooltip>
          <template #default="{ row }">{{ projectStore.environmentName(row.environmentId) }}</template>
        </el-table-column>
        <el-table-column label="浏览器" width="110" align="center">
          <template #default="{ row }">{{ row.browser }}{{ row.headless ? '（无头）' : '（有界面）' }}</template>
        </el-table-column>
        <el-table-column label="失败策略" width="110" align="center">
          <template #default="{ row }">
            <el-tag :type="row.failureStrategy === 'CONTINUE' ? 'warning' : 'info'" size="small" disable-transitions>
              {{ strategyLabel(row.failureStrategy) }}
            </el-tag>
          </template>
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
  </div>
</template>

<style scoped>
.search-input {
  width: 260px;
}

.pagination {
  justify-content: flex-end;
  margin-top: 12px;
}

:deep(.el-table__row) {
  cursor: pointer;
}
</style>
