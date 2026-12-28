import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import * as authApi from '@/api/auth';
import type { LoginRequest, LoginResponse, UserDTO } from '@/api/types';
import { clearToken, getToken, setToken } from '@/utils/auth';

export const useAuthStore = defineStore('auth', () => {
  /** 登录 Token，持久化在 localStorage（键名 venus_token） */
  const token = ref<string | null>(getToken());
  /** 当前用户，登录响应或 /api/auth/me 加载 */
  const user = ref<UserDTO | null>(null);

  let meRequest: Promise<UserDTO | null> | null = null;

  const isSystemAdmin = computed(() => user.value?.systemAdmin === true);
  const displayName = computed(() => user.value?.displayName || user.value?.username || '未知用户');

  async function login(payload: LoginRequest): Promise<LoginResponse> {
    const result = await authApi.login(payload);
    setToken(result.token);
    token.value = result.token;
    user.value = result.user;
    return result;
  }

  /**
   * 加载当前用户。已加载或已有进行中的请求时直接复用；没有 Token 时不请求。
   * 401 由请求层统一处理（清空登录态并跳登录页），这里把异常继续抛给调用方。
   */
  async function loadMe(force = false): Promise<UserDTO | null> {
    if (!token.value) return null;
    if (!force && user.value) return user.value;
    if (!force && meRequest) return meRequest;
    meRequest = authApi
      .getMe()
      .then((me) => {
        user.value = me;
        return me;
      })
      .finally(() => {
        meRequest = null;
      });
    return meRequest;
  }

  /** 退出登录：后端无状态，无论接口是否成功都清空本地登录态 */
  async function logout(): Promise<void> {
    try {
      if (token.value) await authApi.logout();
    } catch {
      // 登出失败不影响本地清理
    }
    clear();
  }

  function clear(): void {
    clearToken();
    token.value = null;
    user.value = null;
    meRequest = null;
  }

  return { token, user, isSystemAdmin, displayName, login, loadMe, logout, clear };
});
