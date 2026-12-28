/** 登录态在浏览器中的持久化：Token 存放在 localStorage，键名固定为 venus_token */

export const TOKEN_KEY = 'venus_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}
