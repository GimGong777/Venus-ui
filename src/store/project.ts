import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { getEnvironments } from '@/api/environment';
import { getProject, getProjects } from '@/api/project';
import type { EnvironmentDTO, ProjectDTO } from '@/api/types';

const SELECTED_PROJECT_KEY = 'venus_selected_project_id';

function readStoredProjectId(): string {
  try {
    return localStorage.getItem(SELECTED_PROJECT_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeStoredProjectId(id: string): void {
  try {
    if (id) {
      localStorage.setItem(SELECTED_PROJECT_KEY, id);
    } else {
      localStorage.removeItem(SELECTED_PROJECT_KEY);
    }
  } catch {
    // 本地存储不可用时忽略，仅影响下次默认选中项目
  }
}

export const useProjectStore = defineStore('project', () => {
  /** 当前用户可见的项目列表（顶层项目切换器与用例管理共用） */
  const projects = ref<ProjectDTO[]>([]);
  const projectsLoaded = ref(false);
  /** 全局当前项目 ID（顶层菜单跳转项目内页面时使用，持久化到本地） */
  const selectedProjectId = ref<string>(readStoredProjectId());
  /** 当前项目（由布局在进入项目路由时加载） */
  const current = ref<ProjectDTO | null>(null);
  /** 全局环境列表（环境不再关联项目，所有项目共用） */
  const environments = ref<EnvironmentDTO[]>([]);

  let environmentsLoaded = false;
  let environmentsRequest: Promise<EnvironmentDTO[]> | null = null;
  let projectsRequest: Promise<ProjectDTO[]> | null = null;

  const selectedProject = computed(() => projects.value.find((item) => item.id === selectedProjectId.value) ?? null);

  /** 可用于调试 / 执行的环境（已启用） */
  const enabledEnvironments = computed(() => environments.value.filter((item) => item.enable));

  function environmentName(id: string | null | undefined): string {
    if (!id) return '—';
    return environments.value.find((item) => item.id === id)?.name ?? '未知环境';
  }

  /** 加载项目列表；选中项目不在列表里时回退到第一个项目 */
  async function loadProjects(force = false): Promise<ProjectDTO[]> {
    if (!force && projectsLoaded.value) return projects.value;
    if (!force && projectsRequest) return projectsRequest;
    const request = getProjects().then((list) => {
      projects.value = list;
      projectsLoaded.value = true;
      const ids = new Set(list.map((item) => item.id));
      if (selectedProjectId.value && !ids.has(selectedProjectId.value)) {
        selectProject(list[0]?.id ?? '');
      } else if (!selectedProjectId.value && list.length > 0) {
        selectProject(list[0].id);
      }
      return list;
    });
    projectsRequest = request;
    try {
      return await request;
    } finally {
      if (projectsRequest === request) projectsRequest = null;
    }
  }

  /** 切换全局当前项目：持久化并清掉旧项目的详情缓存（环境为全局数据，不清空） */
  function selectProject(id: string): void {
    const next = (id || '').trim();
    writeStoredProjectId(next);
    if (selectedProjectId.value === next) return;
    selectedProjectId.value = next;
    current.value = null;
  }

  /** 加载项目详情；已是当前项目时不重复请求（force 为 true 时强制刷新） */
  async function loadProject(projectId: string, force = false): Promise<ProjectDTO> {
    if (!force && current.value?.id === projectId) return current.value;
    const project = await getProject(projectId);
    current.value = project;
    return project;
  }

  /** 加载全局环境列表；已加载时不重复请求（force 为 true 时强制刷新，用于增删改之后） */
  async function loadEnvironments(force = false): Promise<EnvironmentDTO[]> {
    if (!force && environmentsLoaded) return environments.value;
    if (!force && environmentsRequest) return environmentsRequest;
    const request = getEnvironments();
    environmentsRequest = request;
    try {
      const list = await request;
      environments.value = list;
      environmentsLoaded = true;
      return list;
    } finally {
      if (environmentsRequest === request) environmentsRequest = null;
    }
  }

  /** 离开项目路由时清掉当前项目详情缓存（全局选中项目与环境列表保留） */
  function clear(): void {
    current.value = null;
  }

  /** 退出登录：清空项目列表、当前项目与环境列表，避免下一个登录用户看到上一个用户的缓存 */
  function reset(): void {
    projects.value = [];
    projectsLoaded.value = false;
    projectsRequest = null;
    environments.value = [];
    environmentsLoaded = false;
    environmentsRequest = null;
    writeStoredProjectId('');
    selectedProjectId.value = '';
    clear();
  }

  return {
    projects,
    projectsLoaded,
    selectedProjectId,
    selectedProject,
    current,
    environments,
    enabledEnvironments,
    environmentName,
    loadProjects,
    selectProject,
    loadProject,
    loadEnvironments,
    clear,
    reset,
  };
});
