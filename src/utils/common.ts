import type { RouteParams } from 'vue-router';
import { ElMessageBox } from 'element-plus';
import type { FormInstance } from 'element-plus';
import type { KeyValue } from '@/api/types';

/** 深拷贝纯 JSON 数据（接口定义、步骤等），切断与原对象的引用 */
export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export type JsonParseResult = { ok: true; value: unknown } | { ok: false; error: string };

/** 解析 JSON，不抛异常：合法时返回解析结果，否则返回错误信息 */
export function parseJsonSafe(text: string): JsonParseResult {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** 校验表单；表单实例不存在或校验不通过时返回 false，不抛异常 */
export async function validateForm(formRef: FormInstance | undefined): Promise<boolean> {
  if (!formRef) return false;
  try {
    await formRef.validate();
    return true;
  } catch {
    return false;
  }
}

export interface ConfirmOptions {
  type?: 'warning' | 'error' | 'info' | 'success';
  confirmButtonText?: string;
  cancelButtonText?: string;
}

/** 确认框：用户点击“确定”返回 true，取消或关闭返回 false */
export async function confirmAction(message: string, title = '请确认', options: ConfirmOptions = {}): Promise<boolean> {
  try {
    await ElMessageBox.confirm(message, title, {
      type: options.type ?? 'warning',
      confirmButtonText: options.confirmButtonText ?? '确定',
      cancelButtonText: options.cancelButtonText ?? '取消',
      confirmButtonClass: options.type === 'error' ? 'el-button--danger' : undefined,
      closeOnClickModal: false,
      closeOnPressEscape: true,
    });
    return true;
  } catch {
    return false;
  }
}

/** 取路由参数中的字符串值（可选参数缺失时返回空字符串） */
export function routeParam(value: RouteParams[string] | undefined): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value[0] ?? '';
  return '';
}

// ---------------------------------------------------------------------------
// KeyValue / 变量
// ---------------------------------------------------------------------------

/** 变量名规则：字母或下划线开头，其后可为字母、数字、下划线、点、横线 */
export const VARIABLE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

export function newKeyValue(): KeyValue {
  return { key: '', value: '', enabled: true };
}

/** Record → 键值表格行（加载到编辑器） */
export function recordToKeyValues(record: Record<string, string> | null | undefined): KeyValue[] {
  return Object.entries(record ?? {}).map(([key, value]) => ({ key, value, enabled: true }));
}

/** 键值表格行 → Record（保存时）；Key 为空白的行被忽略 */
export function keyValuesToRecord(list: KeyValue[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const row of list) {
    const key = row.key.trim();
    if (key) result[key] = row.value;
  }
  return result;
}

export interface KeyValueRules {
  /** 名称，用于拼错误提示，如“请求头” */
  label: string;
  /** Key 是否必须唯一（变量名） */
  unique?: boolean;
  /** Key 是否必须符合变量名规则 */
  variableName?: boolean;
  /** 最多行数 */
  max?: number;
}

/** 校验键值表格：返回第一条错误信息，全部合法时返回 null */
export function validateKeyValues(list: KeyValue[], rules: KeyValueRules): string | null {
  const { label, unique = false, variableName = false, max = 50 } = rules;
  if (list.length > max) return `${label}不能超过 ${max} 项`;
  const seen = new Set<string>();
  for (const [index, row] of list.entries()) {
    const key = row.key.trim();
    const position = `${label}第 ${index + 1} 行`;
    if (!key) return `${position}：Key 不能为空`;
    if (variableName && !VARIABLE_NAME_PATTERN.test(key)) {
      return `${position}：变量名须以字母或下划线开头，只能包含字母、数字、下划线、点和横线`;
    }
    if (unique && seen.has(key)) return `${position}：Key“${key}”重复`;
    seen.add(key);
  }
  return null;
}

/** 是否为 http/https 开头的完整地址 */
export function isAbsoluteUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

/**
 * 生成 UUID v4。优先用 crypto.randomUUID；
 * 它只在安全上下文（HTTPS / localhost）存在，平台以纯 HTTP 部署在内网时退回 crypto.getRandomValues。
 */
export function randomUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // 版本 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // 变体 10xx
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
