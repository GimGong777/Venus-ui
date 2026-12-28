<script setup lang="ts">
import { computed } from 'vue';
import { Loading } from '@element-plus/icons-vue';

type TagType = 'primary' | 'success' | 'info' | 'warning' | 'danger';
type TagEffect = 'light' | 'plain';

interface StatusMeta {
  label: string;
  type: TagType;
  effect?: TagEffect;
  /** 运行中状态带旋转图标（设计规范：运行中 = 主色 + 旋转） */
  spinning?: boolean;
}

/** 状态 → 中文与颜色：成功绿、失败红、运行中蓝（旋转）、跳过/停止橙、等待/草稿灰 */
const STATUS_META: Record<string, StatusMeta> = {
  SUCCESS: { label: '成功', type: 'success' },
  FAILED: { label: '失败', type: 'danger' },
  RUNNING: { label: '运行中', type: 'primary', spinning: true },
  PENDING: { label: '等待中', type: 'info' },
  STOPPED: { label: '已停止', type: 'warning' },
  SKIPPED: { label: '已跳过', type: 'warning' },
  // 接口定义的状态
  DRAFT: { label: '草稿', type: 'info' },
  READY: { label: '就绪', type: 'success' },
};

const props = withDefaults(
  defineProps<{
    status: string | null | undefined;
    size?: 'large' | 'default' | 'small';
  }>(),
  { size: 'default' },
);

const meta = computed(() => (props.status ? STATUS_META[props.status] : undefined));
const label = computed(() => meta.value?.label ?? props.status ?? '—');
</script>

<template>
  <el-tag class="status-tag" :type="meta?.type ?? 'info'" :effect="meta?.effect ?? 'light'" :size="size" disable-transitions>
    <el-icon v-if="meta?.spinning" class="is-loading spin-icon"><Loading /></el-icon>
    <span>{{ label }}</span>
  </el-tag>
</template>

<style scoped>
.status-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.spin-icon {
  font-size: 12px;
}
</style>
