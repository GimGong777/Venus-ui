import { http } from './request';
import { isAbsoluteUrl, parseJsonSafe, validateKeyValues } from '@/utils/common';
import type {
  ApiDefinitionDTO,
  ApiDefinitionRequest,
  ApiDebugRequest,
  AssertionType,
  BodyType,
  ExtractorType,
  HttpMethod,
  Id,
  PageQuery,
  PageResult,
  StepResultDTO,
} from './types';

export type TagType = 'primary' | 'success' | 'info' | 'warning' | 'danger';

/** 请求方法（t_api_definition.method） */
export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'] as const;

export function isHttpMethod(value: string): value is HttpMethod {
  return (HTTP_METHODS as readonly string[]).includes(value);
}

/** 请求方法的标签颜色 */
export const HTTP_METHOD_TAG: Record<HttpMethod, TagType> = {
  GET: 'success',
  POST: 'primary',
  PUT: 'warning',
  DELETE: 'danger',
  PATCH: 'warning',
  HEAD: 'info',
  OPTIONS: 'info',
};

/** 请求体类型 */
export const BODY_TYPE_OPTIONS: ReadonlyArray<{ value: BodyType; label: string }> = [
  { value: 'NONE', label: '无' },
  { value: 'JSON', label: 'JSON' },
  { value: 'FORM', label: '表单' },
  { value: 'RAW', label: '原始文本' },
];

/** 各断言类型支持的操作符（见详细设计 8.7） */
export const ASSERTION_OPERATORS: Record<AssertionType, readonly string[]> = {
  STATUS_CODE: ['EQ', 'NE'],
  JSON_PATH: ['EQ', 'NE', 'CONTAINS', 'EXISTS', 'GT', 'LT', 'REGEX'],
  BODY_CONTAINS: ['CONTAINS', 'NOT_CONTAINS'],
  HEADER: ['EQ', 'CONTAINS', 'EXISTS'],
  RESPONSE_TIME: ['LT', 'GT'],
};

export interface AssertionTypeOption {
  value: AssertionType;
  label: string;
  /** 需要表达式时的字段名（JSONPath / 响应头名称），不需要时为 null */
  expressionLabel: string | null;
  expressionPlaceholder: string;
}

export const ASSERTION_TYPE_OPTIONS: ReadonlyArray<AssertionTypeOption> = [
  { value: 'STATUS_CODE', label: '状态码', expressionLabel: null, expressionPlaceholder: '' },
  { value: 'JSON_PATH', label: 'JSONPath', expressionLabel: 'JSONPath', expressionPlaceholder: '$.data.id' },
  { value: 'BODY_CONTAINS', label: '响应体包含', expressionLabel: null, expressionPlaceholder: '' },
  { value: 'HEADER', label: '响应头', expressionLabel: '响应头名称', expressionPlaceholder: 'Content-Type' },
  { value: 'RESPONSE_TIME', label: '响应时间', expressionLabel: null, expressionPlaceholder: '' },
];

export function isAssertionType(value: string): value is AssertionType {
  return Object.prototype.hasOwnProperty.call(ASSERTION_OPERATORS, value);
}

/** 提取器类型（见详细设计 8.8） */
export const EXTRACTOR_TYPE_OPTIONS: ReadonlyArray<{ value: ExtractorType; label: string; placeholder: string }> = [
  { value: 'JSON_PATH', label: 'JSONPath', placeholder: '$.data.token' },
  { value: 'REGEX', label: '正则', placeholder: '"token":"(.+?)"' },
  { value: 'HEADER', label: '响应头', placeholder: 'Set-Cookie' },
];

export function isExtractorType(value: string): value is ExtractorType {
  return EXTRACTOR_TYPE_OPTIONS.some((option) => option.value === value);
}

/** 保存接口定义时的各项上限（见详细设计 6.2.1） */
export const API_LIMITS = {
  nameLength: 100,
  pathLength: 500,
  keyValueMax: 50,
  ruleMax: 50,
  bodyBytes: 512 * 1024,
  timeoutMin: 1000,
  timeoutMax: 120000,
  descriptionLength: 1000,
} as const;

function byteLength(text: string): number {
  return new Blob([text]).size;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 校验接口定义（创建 / 更新 / 调试前调用）：返回第一条错误信息，全部合法时返回 null */
export function validateApiDefinition(request: ApiDefinitionRequest): string | null {
  const name = request.name.trim();
  if (!name) return '请填写接口名称';
  if (name.length > API_LIMITS.nameLength) return `接口名称不能超过 ${API_LIMITS.nameLength} 个字符`;
  if (!isHttpMethod(request.method)) return '请选择请求方法';

  const path = request.path.trim();
  if (!path) return '请填写请求路径';
  if (path.length > API_LIMITS.pathLength) return `请求路径不能超过 ${API_LIMITS.pathLength} 个字符`;
  if (!path.startsWith('/') && !isAbsoluteUrl(path)) return '请求路径必须以 / 开头，或者是 http(s):// 开头的完整 URL';

  const headerError = validateKeyValues(request.headers, { label: '请求头', max: API_LIMITS.keyValueMax });
  if (headerError) return headerError;
  const queryError = validateKeyValues(request.queryParams, { label: 'Query 参数', max: API_LIMITS.keyValueMax });
  if (queryError) return queryError;

  if (request.bodyType === 'JSON') {
    if (!request.body?.trim()) return '请求体类型为 JSON 时，请求体不能为空；不需要请求体请选择“无”';
    const parsed = parseJsonSafe(request.body);
    if (!parsed.ok) return `请求体不是合法 JSON：${parsed.error}`;
  }
  if (request.bodyType === 'FORM') {
    if (!request.body?.trim()) return '请求体类型为表单时，请填写 JSON 对象，如 {"page": "1"}';
    const parsed = parseJsonSafe(request.body);
    if (!parsed.ok) return `表单请求体不是合法 JSON：${parsed.error}`;
    if (!isPlainObject(parsed.value)) return '表单请求体必须是 JSON 对象，如 {"page": "1"}';
  }
  if (request.body && byteLength(request.body) > API_LIMITS.bodyBytes) return '请求体不能超过 512KB';

  if (request.assertions.length > API_LIMITS.ruleMax) return `断言不能超过 ${API_LIMITS.ruleMax} 条`;
  for (const [index, assertion] of request.assertions.entries()) {
    const position = `断言第 ${index + 1} 行`;
    if (!isAssertionType(assertion.type)) return `${position}：断言类型无效`;
    const operators = ASSERTION_OPERATORS[assertion.type];
    if (!operators.includes(assertion.operator)) return `${position}：请选择操作符`;
    if (assertion.type === 'JSON_PATH' && !assertion.expression?.trim()) return `${position}：请填写 JSONPath 表达式`;
    if (assertion.type === 'HEADER' && !assertion.expression?.trim()) return `${position}：请填写响应头名称`;
    const expected = assertion.expected.trim();
    if (assertion.operator !== 'EXISTS' && !expected) return `${position}：请填写期望值`;
    if (assertion.type === 'STATUS_CODE' && expected && !/^\d{3}$/.test(expected)) return `${position}：状态码应为 3 位数字，如 200`;
    if (assertion.type === 'RESPONSE_TIME' && expected && !/^\d+(\.\d+)?$/.test(expected)) {
      return `${position}：响应时间的期望值应为毫秒数`;
    }
  }

  if (request.extractors.length > API_LIMITS.ruleMax) return `提取规则不能超过 ${API_LIMITS.ruleMax} 条`;
  const extractorNames = new Set<string>();
  for (const [index, extractor] of request.extractors.entries()) {
    const position = `提取第 ${index + 1} 行`;
    const variableName = extractor.name.trim();
    if (!variableName) return `${position}：请填写变量名`;
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(variableName)) {
      return `${position}：变量名须以字母或下划线开头，只能包含字母、数字、下划线、点和横线`;
    }
    if (extractorNames.has(variableName)) return `${position}：变量名“${variableName}”重复`;
    extractorNames.add(variableName);
    if (!isExtractorType(extractor.type)) return `${position}：提取类型无效`;
    if (!extractor.expression.trim()) return `${position}：请填写表达式`;
  }

  if (request.timeoutMs < API_LIMITS.timeoutMin || request.timeoutMs > API_LIMITS.timeoutMax) {
    return `超时时间须在 ${API_LIMITS.timeoutMin} ~ ${API_LIMITS.timeoutMax} 毫秒之间`;
  }
  if (request.description && request.description.length > API_LIMITS.descriptionLength) {
    return `描述不能超过 ${API_LIMITS.descriptionLength} 个字符`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 接口 CRUD
// ---------------------------------------------------------------------------

export function getApis(projectId: Id, query: PageQuery = {}): Promise<PageResult<ApiDefinitionDTO>> {
  return http.get<PageResult<ApiDefinitionDTO>>(`/projects/${encodeURIComponent(projectId)}/apis`, {
    params: {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      keyword: query.keyword?.trim() || undefined,
    },
  });
}

export function getApi(id: Id): Promise<ApiDefinitionDTO> {
  return http.get<ApiDefinitionDTO>(`/apis/${encodeURIComponent(id)}`);
}

export function createApi(projectId: Id, data: ApiDefinitionRequest): Promise<{ id: Id }> {
  return http.post<{ id: Id }>(`/projects/${encodeURIComponent(projectId)}/apis`, data);
}

export function updateApi(id: Id, data: ApiDefinitionRequest): Promise<null> {
  return http.put<null>(`/apis/${encodeURIComponent(id)}`, data);
}

export function deleteApi(id: Id): Promise<null> {
  return http.delete<null>(`/apis/${encodeURIComponent(id)}`);
}

/** 接口单次调试（保存或未保存的定义均可），后端同步返回结果，超时设为 120s */
export function debugApi(projectId: Id, data: ApiDebugRequest): Promise<StepResultDTO> {
  return http.post<StepResultDTO>(`/projects/${encodeURIComponent(projectId)}/debug`, data, { timeout: 120000 });
}
