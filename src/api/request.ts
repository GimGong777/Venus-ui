import axios from 'axios';
import type { AxiosError, AxiosRequestConfig, AxiosResponse } from 'axios';
import { ElMessage } from 'element-plus';
import router from '@/router';
import { useAuthStore } from '@/store/auth';
import { getToken } from '@/utils/auth';

declare module 'axios' {
  export interface AxiosRequestConfig {
    /** 为 true 时不弹出全局错误提示，由调用方自行处理 */
    skipErrorToast?: boolean;
  }
}

/** 后端统一响应体：code === 0 成功 */
export interface ApiResult<T = unknown> {
  code: number;
  message: string;
  data: T;
}

/** 未登录 / Token 失效的业务码 */
const UNAUTHORIZED_CODE = 1002;

/** 业务码对应的默认文案；后端 message 为空时兜底（含义见概要设计 8.3） */
const CODE_MESSAGES: Record<number, string> = {
  1001: '参数校验失败',
  1002: '未登录或登录已过期',
  1003: '权限不足',
  1004: '资源不存在',
  1005: '状态冲突',
  2001: '用户名或密码错误',
  2002: '账号已禁用',
  3001: '非项目成员',
  3002: '需要项目管理员权限',
  4001: '接口不存在',
  4002: 'UI 用例不存在',
  5001: '任务不存在',
  5002: '任务当前状态不允许该操作',
  6001: '执行器错误',
  6002: '执行超时',
  7001: 'UI 执行错误',
  7002: 'UI 运行时不可用',
  7003: '截图保存失败',
  7004: '被测地址不被允许',
  7005: 'UI 执行器忙',
  9001: '服务器内部错误',
};

/** HTTP 状态码对应的默认文案 */
const HTTP_STATUS_MESSAGES: Record<number, string> = {
  400: '请求参数错误',
  401: '未登录或登录已过期',
  403: '权限不足',
  404: '请求的资源不存在',
  405: '请求方法不被允许',
  408: '请求超时',
  409: '资源冲突',
  413: '请求体过大',
  415: '不支持的请求内容类型',
  500: '服务器内部错误',
  502: '上游服务错误',
  503: '服务暂不可用',
  504: '网关超时',
};

/** 请求失败的统一错误：业务错误（code !== 0）与 HTTP / 网络错误都转成它 */
export class ApiError extends Error {
  /** 业务错误码；非业务错误（网络异常等）为 0 */
  readonly code: number;
  /** HTTP 状态码；没有收到响应时为 0 */
  readonly status: number;
  /** 业务错误附带的 data（如参数校验的字段错误） */
  readonly data: unknown;

  constructor(code: number, message: string, status = 0, data: unknown = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

/** 从任意异常中取出可展示的错误信息 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

function isApiResult(value: unknown): value is ApiResult {
  return typeof value === 'object' && value !== null && 'code' in value && typeof (value as ApiResult).code === 'number';
}

/** 把参数校验的字段错误（1001，data 为字段错误 Map）拼到提示里 */
function formatFieldErrors(data: unknown): string {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return '';
  const values = Object.values(data as Record<string, unknown>);
  const parts = values.flatMap((item) => (Array.isArray(item) ? item.map(String) : [String(item)])).filter(Boolean);
  return parts.length ? `：${parts.join('；')}` : '';
}

/** 组装错误文案：后端 message → 业务码默认文案 → 调用方兜底文案 */
function buildMessage(body: ApiResult | null, fallback: string): string {
  const base = body?.message?.trim() || CODE_MESSAGES[body?.code ?? -1] || fallback;
  return `${base}${formatFieldErrors(body?.data)}`;
}

/** 读取错误响应体：普通 JSON 直接返回；二进制请求（截图）失败时响应体是 Blob，需要先读成文本 */
async function readErrorBody(data: unknown): Promise<ApiResult | null> {
  if (data instanceof Blob) {
    if (!data.type.includes('json')) return null;
    try {
      const parsed: unknown = JSON.parse(await data.text());
      return isApiResult(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return isApiResult(data) ? data : null;
}

let lastToastMessage = '';
let lastToastAt = 0;

/** 弹出错误提示；短时间内相同文案只提示一次（并发请求同时失败时不刷屏） */
function toastError(message: string): void {
  const now = Date.now();
  if (message === lastToastMessage && now - lastToastAt < 2000) return;
  lastToastMessage = message;
  lastToastAt = now;
  ElMessage.error(message);
}

let redirectingToLogin = false;

/** 清空登录态并跳到登录页，登录后回到当前页面 */
function handleUnauthorized(): void {
  useAuthStore().clear();
  const current = router.currentRoute.value;
  if (current.path === '/login' || redirectingToLogin) return;
  redirectingToLogin = true;
  void router
    .push({ path: '/login', query: { redirect: current.fullPath } })
    .finally(() => {
      redirectingToLogin = false;
    });
}

/**
 * 请求失败的统一出口：401 清空登录态并跳登录页，其余按需弹出错误提示。
 * 业务错误（HTTP 200 但 code !== 0）在响应拦截器里抛出后不会再进入错误拦截器，
 * 所以提示与 401 处理必须集中在这里，两条路径都经过它。
 */
function fail(error: ApiError, config: AxiosRequestConfig | undefined): ApiError {
  if (error.status === 401 || error.code === UNAUTHORIZED_CODE) handleUnauthorized();
  if (config?.skipErrorToast !== true) toastError(error.message);
  return error;
}

/** 二进制响应（截图）：图片原样返回；如果拿到的是 JSON，说明后端返回的是业务错误 */
function handleBlobResponse(res: AxiosResponse): unknown {
  const blob: Blob = res.data;
  if (!(blob instanceof Blob) || !blob.type.includes('json')) return res.data;
  return blob.text().then((text: string) => {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    const body = isApiResult(parsed) ? parsed : null;
    if (!body || body.code === 0) return res.data;
    return Promise.reject(fail(new ApiError(body.code, buildMessage(body, '截图读取失败'), res.status, body.data), res.config));
  });
}

/**
 * 接口地址：前后端各自启动，默认同源 /api（开发时由 Vite 代理到后端）；
 * 独立部署时在构建前设置 VITE_API_BASE_URL，如 http://10.0.0.8:8080/api。
 */
const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

const service = axios.create({ baseURL, timeout: 60000 });

service.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

service.interceptors.response.use(
  (res) => {
    if (res.config.responseType === 'blob') return handleBlobResponse(res);
    const body: ApiResult | null = isApiResult(res.data) ? res.data : null;
    if (!body) return res.data;
    if (body.code === 0) return body.data;
    return Promise.reject(fail(new ApiError(body.code, buildMessage(body, '请求失败'), res.status, body.data), res.config));
  },
  async (err: AxiosError<ApiResult>) => {
    const status = err.response?.status ?? 0;
    const body = await readErrorBody(err.response?.data);

    let fallback = '请求失败';
    if (HTTP_STATUS_MESSAGES[status]) fallback = HTTP_STATUS_MESSAGES[status];
    else if (err.code === 'ECONNABORTED' || /timeout/i.test(err.message ?? '')) fallback = '请求超时，请稍后重试';
    else if (err.code === 'ERR_NETWORK' || /network error/i.test(err.message ?? '')) fallback = '网络异常，无法连接服务器';
    else if (err.message) fallback = err.message;

    const error = new ApiError(body?.code ?? 0, buildMessage(body, fallback), status, body?.data);
    return Promise.reject(fail(error, err.config));
  },
);

export default service;

/**
 * 类型安全的请求方法。响应拦截器已经把 Result<T> 解包成 data，
 * 这里把返回类型声明为 T（axios 的类型仍然认为是 AxiosResponse，因此需要一次类型断言）。
 */
export const http = {
  get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    return service.get(url, config) as Promise<T>;
  },
  post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return service.post(url, data, config) as Promise<T>;
  },
  put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return service.put(url, data, config) as Promise<T>;
  },
  delete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    return service.delete(url, config) as Promise<T>;
  },
};
