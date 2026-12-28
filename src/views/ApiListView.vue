<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Plus, Refresh, Search } from '@element-plus/icons-vue';
import { HTTP_METHOD_TAG, deleteApi, getApis, isHttpMethod } from '@/api/apiDefinition';
import type { ApiDefinitionDTO } from '@/api/types';
import StatusTag from '@/components/StatusTag.vue';
import { confirmAction, routeParam } from '@/utils/common';
import { formatDateTime, formatDuration } from '@/utils/format';

/** 接口列表：分页 + 关键字（后端按名称模糊匹配）；projectId 可由顶层“用例管理”传入 */
const props = defineProps<{ projectId?: string }>();
const route = useRoute();
const router = useRouter();
const projectId = computed(() => props.projectId || routeParam(route.params.projectId));

const list = ref<ApiDefinitionDTO[]>([]);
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
    const result = await getApis(projectId.value, {
      page: page.value,
      pageSize: pageSize.value,
      keyword: keyword.value || undefined,
    });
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

function methodTagType(method: string) {
  return isHttpMethod(method) ? HTTP_METHOD_TAG[method] : 'info';
}

function openCreate(): void {
  void router.push({ name: 'api-create', params: { projectId: projectId.value } });
}

function openEditor(id: string): void {
  void router.push({ name: 'api-editor', params: { projectId: projectId.value, apiId: id } });
}

async function remove(row: ApiDefinitionDTO): Promise<void> {
  const confirmed = await confirmAction(`确定删除接口“${row.name}”吗？`, '删除接口', {
    type: 'error',
    confirmButtonText: '删除',
  });
  if (!confirmed) return;
  try {
    await deleteApi(row.id);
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
      <span class="card-title">接口</span>
      <el-input
        v-model="keywordInput"
        placeholder="按接口名称搜索"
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
      <el-button type="primary" :icon="Plus" @click="openCreate">新建接口</el-button>
    </div>

    <div class="card">
      <el-table
        v-loading="loading"
        :data="list"
        stripe
        empty-text="暂无接口，点击右上角“新建接口”开始"
        @row-click="(row) => openEditor(row.id)"
      >
        <el-table-column label="名称" min-width="180" show-overflow-tooltip>
          <template #default="{ row }">
            <el-link type="primary" underline="never">{{ row.name }}</el-link>
          </template>
        </el-table-column>
        <el-table-column label="方法" width="100">
          <template #default="{ row }">
            <el-tag :type="methodTagType(row.method)" size="small" disable-transitions class="mono">{{ row.method }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="路径" min-width="240" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="mono">{{ row.path }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90" align="center">
          <template #default="{ row }"><StatusTag :status="row.status" size="small" /></template>
        </el-table-column>
        <el-table-column label="断言" width="70" align="center">
          <template #default="{ row }">{{ row.assertions?.length ?? 0 }}</template>
        </el-table-column>
        <el-table-column label="提取" width="70" align="center">
          <template #default="{ row }">{{ row.extractors?.length ?? 0 }}</template>
        </el-table-column>
        <el-table-column label="超时" width="90" align="right">
          <template #default="{ row }">{{ formatDuration(row.timeoutMs) }}</template>
        </el-table-column>
        <el-table-column label="更新时间" width="165">
          <template #default="{ row }">{{ formatDateTime(row.updateTime) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click.stop="openEditor(row.id)">编辑</el-button>
            <el-button link type="danger" @click.stop="remove(row as ApiDefinitionDTO)">删除</el-button>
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
