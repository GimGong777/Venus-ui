import { http } from './request';
import type { Id, ProjectDTO, ProjectRequest, ProjectUpdateRequest } from './types';

function path(...parts: string[]): string {
  return `/${parts.map(encodeURIComponent).join('/')}`;
}

// ---------------------------------------------------------------------------
// 项目
// ---------------------------------------------------------------------------

/** 项目列表：所有登录用户看到全部项目 */
export function getProjects(): Promise<ProjectDTO[]> {
  return http.get<ProjectDTO[]>('/projects');
}

export function createProject(data: ProjectRequest): Promise<{ id: Id }> {
  return http.post<{ id: Id }>('/projects', data);
}

export function getProject(id: Id): Promise<ProjectDTO> {
  return http.get<ProjectDTO>(path('projects', id));
}

export function updateProject(id: Id, data: ProjectUpdateRequest): Promise<null> {
  return http.put<null>(path('projects', id), data);
}

export function deleteProject(id: Id): Promise<null> {
  return http.delete<null>(path('projects', id));
}
