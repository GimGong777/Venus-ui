import { http } from './request';
import type { EnvironmentDTO, EnvironmentRequest, Id } from './types';

/** 全局环境：不再关联项目 */
export function getEnvironments(): Promise<EnvironmentDTO[]> {
  return http.get<EnvironmentDTO[]>('/environments');
}

export function createEnvironment(data: EnvironmentRequest): Promise<{ id: Id }> {
  return http.post<{ id: Id }>('/environments', data);
}

export function updateEnvironment(id: Id, data: EnvironmentRequest): Promise<null> {
  return http.put<null>(`/environments/${encodeURIComponent(id)}`, data);
}

export function deleteEnvironment(id: Id): Promise<null> {
  return http.delete<null>(`/environments/${encodeURIComponent(id)}`);
}
