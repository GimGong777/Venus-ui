import { http } from './request';
import type { UiRuntimeStatus } from './types';

/** UI 运行时状态（Node / e2e / 浏览器 / 模型）；已登录即可访问 */
export function getUiRuntimeStatus(): Promise<UiRuntimeStatus> {
  return http.get<UiRuntimeStatus>('/ui/runtime-status');
}
