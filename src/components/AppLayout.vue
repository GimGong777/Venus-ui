<script setup lang="ts">
import { computed, markRaw, onMounted, reactive, ref, watch } from 'vue';
import type { Component } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import {
  ArrowDown,
  Collection,
  Connection,
  Document,
  Expand,
  Fold,
  Folder,
  Key,
  Monitor,
  Share,
  SwitchButton,
  User,
  VideoPlay,
} from '@element-plus/icons-vue';
import { resetPassword } from '@/api/auth';
import { useAuthStore } from '@/store/auth';
import { useProjectStore } from '@/store/project';
import { confirmAction, routeParam, validateForm } from '@/utils/common';

interface MenuSection {
  /** 项目内菜单为路径段，项目外菜单为完整路径 */
  key: string;
  title: string;
  icon: Component;
  /** 仅系统管理员可见 */
  adminOnly?: boolean;
}

interface MenuEntry extends MenuSection {
  disabled?: boolean;
}

/** 项目内业务菜单：与项目列表同级展示，点击时带上当前选中项目 */
const PROJECT_SECTIONS: MenuSection[] = [
  { key: 'apis', title: '接口', icon: markRaw(Document) },
  { key: 'scenarios', title: '场景', icon: markRaw(Share) },
  { key: 'ui-cases', title: 'UI 用例', icon: markRaw(Monitor) },
  { key: 'executions', title: '执行', icon: markRaw(VideoPlay) },
];

/** 顶层菜单：项目列表、用例管理；环境为全局菜单；系统管理员额外有用户管理 */
const TOP_SECTIONS: MenuSection[] = [
  { key: '/projects', title: '项目列表', icon: markRaw(Folder) },
  { key: '/cases', title: '用例管理', icon: markRaw(Collection) },
];
const ENV_SECTION: MenuSection = { key: '/environments', title: '环境', icon: markRaw(Connection) };
const ADMIN_SECTIONS: MenuSection[] = [
  { key: '/admin/users', title: '用户管理', icon: markRaw(User), adminOnly: true },
];

/** 项目内菜单段 → 切换项目后跳转的列表路由 */
const SECTION_LIST_ROUTE: Record<string, string> = {
  apis: 'api-list',
  scenarios: 'scenario-list',
  'ui-cases': 'ui-case-list',
  executions: 'execution-list',
};

/** 路由名 → 项目内菜单段，用于计算高亮的菜单项 */
const SECTION_BY_ROUTE: Record<string, string> = {
  'api-list': 'apis',
  'api-create': 'apis',
  'api-editor': 'apis',
  'scenario-list': 'scenarios',
  'scenario-create': 'scenarios',
  'scenario-editor': 'scenarios',
  'ui-case-list': 'ui-cases',
  'ui-case-create': 'ui-cases',
  'ui-case-editor': 'ui-cases',
  'execution-list': 'executions',
  'execution-detail': 'executions',
  'report-detail': 'executions',
};

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const projectStore = useProjectStore();

const collapsed = ref(false);

const projectId = computed(() => routeParam(route.params.projectId));
const inProject = computed(() => projectId.value !== '');
const pageTitle = computed(() => route.meta.title ?? '');
/** 当前项目：项目路由用路由参数，其余页面用全局选中项目（本地持久化） */
const activeProjectId = computed(() => projectId.value || projectStore.selectedProjectId);

const userInitial = computed(() => {
  const source = auth.displayName || auth.user?.username || 'V';
  return source.trim().slice(0, 1).toUpperCase();
});
const roleLabel = computed(() => (auth.isSystemAdmin ? '系统管理员' : '项目成员'));

const projectMenus = computed<MenuEntry[]>(() =>
  PROJECT_SECTIONS.map((section) => ({
    ...section,
    key: `/projects/${encodeURIComponent(activeProjectId.value || '_')}/${section.key}`,
    disabled: !activeProjectId.value,
  })),
);

/** 侧栏菜单：项目列表、用例管理 + 项目业务菜单（同级） + 环境（全局） + 用户管理（管理员） */
const sidebarMenus = computed<MenuEntry[]>(() => [
  ...TOP_SECTIONS,
  ...projectMenus.value,
  ENV_SECTION,
  ...ADMIN_SECTIONS.filter((section) => !section.adminOnly || auth.isSystemAdmin),
]);

/** 当前应高亮的菜单：项目路由按路由名归到对应菜单，其余直接用当前路径 */
const activeIndex = computed(() => {
  const name = typeof route.name === 'string' ? route.name : '';
  const section = SECTION_BY_ROUTE[name];
  if (section && projectId.value) return `/projects/${encodeURIComponent(projectId.value)}/${section}`;
  return route.path;
});

const projectName = computed(() => projectStore.current?.name || projectStore.selectedProject?.name || '项目');

/** 顶栏切换当前项目：在项目内页面时跳到新项目的同一列表页，其余页面只更新选中项目 */
async function onProjectSwitch(id: string): Promise<void> {
  projectStore.selectProject(id);
  const name = typeof route.name === 'string' ? route.name : '';
  const section = SECTION_BY_ROUTE[name];
  if (!section) return;
  try {
    await router.push({ name: SECTION_LIST_ROUTE[section], params: { projectId: id } });
  } catch {
    // 路由跳转失败由导航守卫处理
  }
}

onMounted(() => {
  // 顶栏项目切换器与侧栏菜单需要项目列表；失败不阻塞页面
  projectStore.loadProjects().catch(() => {
    // 请求层已提示
  });
});

// 进入项目时加载项目信息（顶栏显示项目名）；离开项目时清空详情缓存，保留全局选中项目
watch(
  projectId,
  async (id) => {
    if (!id) {
      projectStore.clear();
      return;
    }
    projectStore.selectProject(id);
    try {
      await projectStore.loadProject(id);
    } catch {
      // 请求层已提示；顶栏回落显示“项目”
    }
  },
  { immediate: true },
);

// ---------------------------------------------------------------------------
// 右上角：当前用户、修改密码、退出登录
// ---------------------------------------------------------------------------

const loggingOut = ref(false);

async function onCommand(command: string | number | object): Promise<void> {
  if (command === 'password') {
    openPasswordDialog();
    return;
  }
  if (command === 'logout') {
    const confirmed = await confirmAction('确定退出登录吗？', '退出登录', { confirmButtonText: '退出' });
    if (!confirmed) return;
    loggingOut.value = true;
    try {
      await auth.logout();
      projectStore.reset();
      await router.replace('/login');
    } finally {
      loggingOut.value = false;
    }
  }
}

const passwordDialog = ref(false);
const changingPassword = ref(false);
const passwordFormRef = ref<FormInstance>();
const passwordForm = reactive({ newPassword: '', confirm: '' });

const passwordRules: FormRules<typeof passwordForm> = {
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 6, max: 72, message: '密码长度须为 6 ~ 72 位', trigger: 'blur' },
  ],
  confirm: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      validator: (_rule: unknown, value: string, callback: (error?: string | Error) => void) => {
        callback(value === passwordForm.newPassword ? undefined : new Error('两次输入的密码不一致'));
      },
      trigger: 'blur',
    },
  ],
};

function openPasswordDialog(): void {
  passwordForm.newPassword = '';
  passwordForm.confirm = '';
  passwordDialog.value = true;
}

/** 修改自己的密码（PUT /api/users/{id}/password 允许本人调用） */
async function submitPassword(): Promise<void> {
  const me = auth.user;
  if (!me) return;
  if (!(await validateForm(passwordFormRef.value))) return;
  changingPassword.value = true;
  try {
    await resetPassword(me.id, passwordForm.newPassword);
    ElMessage.success('密码修改成功');
    passwordDialog.value = false;
  } catch {
    // 请求层已提示
  } finally {
    changingPassword.value = false;
  }
}
</script>

<template>
  <el-container class="layout">
    <el-aside :width="collapsed ? '64px' : '228px'" class="aside" :class="{ 'is-collapsed': collapsed }">
      <div class="brand" title="Venus 测试平台" @click="router.push('/projects')">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
            />
          </svg>
        </span>
        <span v-if="!collapsed" class="brand-text">Venus 测试平台</span>
      </div>

      <el-scrollbar class="menu-scrollbar">
        <div v-if="!collapsed" class="menu-section-label">工作台</div>
        <el-menu :default-active="activeIndex" :collapse="collapsed" :collapse-transition="false" router class="menu">
          <el-menu-item
            v-for="section in sidebarMenus"
            :key="section.key"
            :index="section.key"
            :disabled="section.disabled"
            :title="section.disabled ? '请先在项目列表创建或选择项目' : undefined"
          >
            <el-icon><component :is="section.icon" /></el-icon>
            <template #title><span>{{ section.title }}</span></template>
          </el-menu-item>
        </el-menu>
      </el-scrollbar>

      <div class="aside-footer">
        <div class="aside-user" :title="`${auth.displayName} · ${roleLabel}`">
          <div class="aside-avatar">
            {{ userInitial }}
            <span class="online-dot"></span>
          </div>
          <div v-if="!collapsed" class="aside-user-meta">
            <div class="aside-user-name">{{ auth.displayName }}</div>
            <div class="aside-user-role">{{ roleLabel }}</div>
          </div>
        </div>
      </div>
    </el-aside>

    <el-container class="body">
      <el-header class="header" height="56px">
        <div class="header-left">
          <el-button link class="collapse-btn" :icon="collapsed ? Expand : Fold" title="收起 / 展开菜单" @click="collapsed = !collapsed" />
          <el-breadcrumb separator="/" class="breadcrumb">
            <el-breadcrumb-item :to="{ path: '/projects' }">Venus 测试平台</el-breadcrumb-item>
            <el-breadcrumb-item v-if="inProject">{{ projectName }}</el-breadcrumb-item>
            <el-breadcrumb-item>{{ pageTitle }}</el-breadcrumb-item>
          </el-breadcrumb>
        </div>
        <div class="header-right">
          <el-select
            v-if="projectStore.projects.length"
            :model-value="activeProjectId"
            filterable
            placeholder="选择项目"
            class="project-switch"
            @change="onProjectSwitch"
          >
            <el-option
              v-for="project in projectStore.projects"
              :key="project.id"
              :label="project.name"
              :value="project.id"
            />
          </el-select>
          <el-dropdown trigger="click" @command="onCommand">
            <span class="user-entry">
              <span class="header-avatar">{{ userInitial }}</span>
              <span class="user-meta">
                <span class="user-name">{{ auth.displayName }}</span>
                <span class="user-role">{{ roleLabel }}</span>
              </span>
              <el-icon class="user-arrow"><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="password" :icon="Key">修改密码</el-dropdown-item>
                <el-dropdown-item command="logout" :icon="SwitchButton" divided :disabled="loggingOut">
                  {{ loggingOut ? '退出中…' : '退出登录' }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </el-header>
      <el-main class="main">
        <!-- 按路径 key 强制重建页面：切换项目/资源时同一路由记录参数变化也能重新加载数据 -->
        <router-view :key="route.path" />
      </el-main>
    </el-container>

    <el-dialog v-model="passwordDialog" title="修改密码" width="420px" :close-on-click-modal="false" destroy-on-close>
      <el-form ref="passwordFormRef" :model="passwordForm" :rules="passwordRules" label-width="96px" @submit.prevent>
        <el-form-item label="新密码" prop="newPassword">
          <el-input v-model="passwordForm.newPassword" type="password" show-password maxlength="72" autocomplete="new-password" />
        </el-form-item>
        <el-form-item label="确认新密码" prop="confirm">
          <el-input v-model="passwordForm.confirm" type="password" show-password maxlength="72" autocomplete="new-password" @keyup.enter="submitPassword" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="passwordDialog = false">取消</el-button>
        <el-button type="primary" :loading="changingPassword" @click="submitPassword">确定</el-button>
      </template>
    </el-dialog>
  </el-container>
</template>

<style scoped>
.layout {
  height: 100vh;
  background-color: var(--el-bg-color-page);
}

.aside {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background-color: #1f2d3d;
  transition: width 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 56px;
  padding: 0 16px;
  flex: none;
  overflow: hidden;
  color: #fff;
  white-space: nowrap;
  cursor: pointer;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 4px;
  background: var(--el-color-primary);
  color: #fff;
}

.brand-mark svg {
  width: 18px;
  height: 18px;
}

.brand-text {
  font-size: 16px;
  font-weight: 600;
}

.menu-scrollbar {
  flex: 1;
}

.menu-section-label {
  padding: 14px 16px 6px;
  overflow: hidden;
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.05em;
  color: #6e7e91;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.menu {
  border-right: none;
  background-color: transparent;
  --el-menu-bg-color: transparent;
  --el-menu-text-color: #bfcbd9;
  --el-menu-hover-bg-color: #263445;
  --el-menu-active-color: #fff;
  --el-menu-item-height: 40px;
}

.menu :deep(.el-menu-item) {
  height: 40px;
  line-height: 40px;
  margin: 2px 8px;
  padding-left: 12px !important;
  border-radius: 4px;
  font-size: 14px;
  color: #bfcbd9;
}

.menu :deep(.el-menu-item:hover) {
  background-color: #263445;
  color: #fff;
}

.menu :deep(.el-menu-item.is-active) {
  background-color: var(--el-color-primary);
  color: #fff;
}

.menu :deep(.el-menu-item.is-disabled) {
  opacity: 0.45;
  background-color: transparent;
  cursor: not-allowed;
}

.menu.el-menu--collapse :deep(.el-menu-item) {
  justify-content: center;
  margin: 2px 6px;
  padding: 0 !important;
}

.menu.el-menu--collapse :deep(.el-menu-item .el-icon) {
  width: auto;
  margin: 0;
}

.aside-footer {
  padding: 12px;
  flex: none;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.aside.is-collapsed .aside-footer {
  padding: 12px 10px;
}

.aside.is-collapsed .aside-user {
  justify-content: center;
  padding: 4px;
}

.aside.is-collapsed .aside-avatar {
  width: 32px;
  height: 32px;
}

.aside-user {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px;
  overflow: hidden;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.05);
  transition: background-color 0.15s ease;
}

.aside-user:hover {
  background: rgba(255, 255, 255, 0.1);
}

.aside-avatar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: none;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 50%;
  background: var(--el-color-primary);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}

.online-dot {
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 10px;
  height: 10px;
  border: 2px solid #1f2d3d;
  border-radius: 50%;
  background: var(--el-color-success);
}

.aside-user-meta {
  min-width: 0;
  line-height: 1.3;
}

.aside-user-name {
  overflow: hidden;
  font-size: 12px;
  font-weight: 500;
  color: #fff;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.aside-user-role {
  margin-top: 1px;
  overflow: hidden;
  font-size: 11px;
  color: #8fa0b5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.body {
  min-width: 0;
  flex-direction: column;
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 16px;
  background: #fff;
  border-bottom: 1px solid #ebeef5;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.collapse-btn {
  font-size: 18px;
  color: var(--el-text-color-regular);
}

.breadcrumb {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}

.breadcrumb :deep(.el-breadcrumb__inner) {
  color: var(--el-text-color-secondary);
  font-weight: 400;
}

.breadcrumb :deep(.el-breadcrumb__item:last-child .el-breadcrumb__inner) {
  color: var(--el-text-color-primary);
  font-weight: 500;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: none;
}

.project-switch {
  width: 190px;
}

.project-switch :deep(.el-select__wrapper) {
  background: var(--el-fill-color-light);
}

.user-entry {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 3px 6px;
  border-radius: 4px;
  cursor: pointer;
  outline: none;
  transition: background-color 0.15s ease;
}

.user-entry:hover {
  background: var(--el-fill-color-light);
}

.header-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: none;
  border: 1px solid #d9ecff;
  border-radius: 50%;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 12px;
  font-weight: 600;
}

.user-meta {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
  text-align: left;
}

.user-name {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.user-role {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.user-arrow {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.main {
  padding: 20px;
  background: var(--el-bg-color-page);
}

@media (max-width: 768px) {
  .project-switch {
    width: 140px;
  }
}

@media (max-width: 640px) {
  .user-meta {
    display: none;
  }
}
</style>
