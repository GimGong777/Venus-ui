import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';
import AppLayout from '@/components/AppLayout.vue';
import { useAuthStore } from '@/store/auth';

declare module 'vue-router' {
  interface RouteMeta {
    /** 页面标题：显示在布局顶栏与浏览器标签页 */
    title?: string;
    /** 仅系统管理员可访问 */
    requiresAdmin?: boolean;
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录' },
  },
  {
    path: '/',
    component: AppLayout,
    children: [
      { path: '', redirect: '/projects' },
      {
        path: 'projects',
        name: 'projects',
        component: () => import('@/views/ProjectListView.vue'),
        meta: { title: '项目列表' },
      },
      {
        path: 'cases',
        name: 'case-management',
        component: () => import('@/views/CaseManagementView.vue'),
        meta: { title: '用例管理' },
      },
      {
        path: 'environments',
        name: 'environment-list',
        component: () => import('@/views/EnvironmentView.vue'),
        meta: { title: '环境' },
      },
      {
        path: 'projects/:projectId/apis',
        name: 'api-list',
        component: () => import('@/views/ApiListView.vue'),
        meta: { title: '接口列表' },
      },
      {
        // 新建与编辑共用 ApiEditorView。新建用固定的 new 段而不是可省略的 :apiId?：
        // 可省略参数缺省时路径与列表路由完全相同，实测 Vue Router 会把 /apis 解析成编辑器，
        // 导致刷新页面或点击菜单“接口”时看到的是新建页而不是列表。
        path: 'projects/:projectId/apis/new',
        name: 'api-create',
        component: () => import('@/views/ApiEditorView.vue'),
        meta: { title: '新建接口' },
      },
      {
        // apiId 为接口 ID（编辑 + 调试）
        path: 'projects/:projectId/apis/:apiId',
        name: 'api-editor',
        component: () => import('@/views/ApiEditorView.vue'),
        meta: { title: '接口编辑' },
      },
      {
        path: 'projects/:projectId/scenarios',
        name: 'scenario-list',
        component: () => import('@/views/ScenarioListView.vue'),
        meta: { title: '场景列表' },
      },
      {
        path: 'projects/:projectId/scenarios/new',
        name: 'scenario-create',
        component: () => import('@/views/ScenarioEditorView.vue'),
        meta: { title: '新建场景' },
      },
      {
        path: 'projects/:projectId/scenarios/:scenarioId',
        name: 'scenario-editor',
        component: () => import('@/views/ScenarioEditorView.vue'),
        meta: { title: '场景编排' },
      },
      {
        path: 'projects/:projectId/ui-cases',
        name: 'ui-case-list',
        component: () => import('@/views/UiCaseListView.vue'),
        meta: { title: 'UI 用例列表' },
      },
      {
        path: 'projects/:projectId/ui-cases/new',
        name: 'ui-case-create',
        component: () => import('@/views/UiCaseEditorView.vue'),
        meta: { title: '新建 UI 用例' },
      },
      {
        path: 'projects/:projectId/ui-cases/:caseId',
        name: 'ui-case-editor',
        component: () => import('@/views/UiCaseEditorView.vue'),
        meta: { title: 'UI 用例编排' },
      },
      {
        path: 'projects/:projectId/executions',
        name: 'execution-list',
        component: () => import('@/views/ExecutionListView.vue'),
        meta: { title: '执行任务' },
      },
      {
        path: 'projects/:projectId/executions/:taskId',
        name: 'execution-detail',
        component: () => import('@/views/ExecutionDetailView.vue'),
        meta: { title: '任务详情' },
      },
      {
        path: 'projects/:projectId/reports/:reportId',
        name: 'report-detail',
        component: () => import('@/views/ReportDetailView.vue'),
        meta: { title: '报告详情' },
      },
      {
        path: 'admin/users',
        name: 'admin-users',
        component: () => import('@/views/UserAdminView.vue'),
        meta: { title: '用户管理', requiresAdmin: true },
      },
    ],
  },
  // 未匹配的路径回到项目列表
  { path: '/:pathMatch(.*)*', redirect: '/projects' },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (to.path === '/login') return true;
  if (!auth.token) return { path: '/login', query: { redirect: to.fullPath } };

  // 刷新页面后内存里没有用户信息：先补加载一次，菜单与管理员路由都依赖它
  if (!auth.user) {
    try {
      await auth.loadMe();
    } catch {
      // 请求层已提示；401 时登录态已被清空
    }
    if (!auth.token) return { path: '/login', query: { redirect: to.fullPath } };
  }

  if (to.meta.requiresAdmin && !auth.isSystemAdmin) return '/projects';
  return true;
});

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} - Venus 测试平台` : 'Venus 测试平台';
});

export default router;
