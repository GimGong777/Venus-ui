import type { AxiosRequestConfig } from 'axios';
import { http } from './request';
import type {
  Id,
  LoginRequest,
  LoginResponse,
  UserCreateRequest,
  UserDTO,
  UserUpdateRequest,
} from './types';

/** 登录；错误不弹全局提示，由登录页在表单内展示 */
export function login(data: LoginRequest): Promise<LoginResponse> {
  return http.post<LoginResponse>('/auth/login', data, { skipErrorToast: true });
}

export function getMe(): Promise<UserDTO> {
  return http.get<UserDTO>('/auth/me');
}

/** 登出：后端无状态，失败也由前端丢弃 Token，所以不弹错误提示 */
export function logout(): Promise<null> {
  return http.post<null>('/auth/logout', {}, { skipErrorToast: true });
}

/** 用户列表（仅系统管理员有权访问），keyword 可选 */
export function getUsers(keyword?: string, config?: AxiosRequestConfig): Promise<UserDTO[]> {
  return http.get<UserDTO[]>('/users', { ...config, params: keyword ? { keyword } : undefined });
}

export function createUser(data: UserCreateRequest): Promise<{ id: Id }> {
  return http.post<{ id: Id }>('/users', data);
}

export function updateUser(id: Id, data: UserUpdateRequest): Promise<null> {
  return http.put<null>(`/users/${encodeURIComponent(id)}`, data);
}

/** 重置密码（管理员或本人） */
export function resetPassword(id: Id, newPassword: string): Promise<null> {
  return http.put<null>(`/users/${encodeURIComponent(id)}/password`, { newPassword });
}
