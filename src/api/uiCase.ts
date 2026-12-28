import { http } from './request';
import { keyValuesToRecord, recordToKeyValues, validateKeyValues } from '@/utils/common';
import type {
  FailureStrategy,
  Id,
  KeyValue,
  PageQuery,
  PageResult,
  UiCaseDTO,
  UiCaseDebugRequest,
  UiCaseRequest,
  UiCaseResultDTO,
  UiLocatorType,
  UiStepDTO,
  UiStepRequest,
} from './types';

/** 各项上限（见详细设计 6.3.3） */
export const UI_STEP_MAX = 100;
export const STEP_TIMEOUT_MIN = 1000;
export const STEP_TIMEOUT_MAX = 60000;
export const CASE_TIMEOUT_MIN = 1000;
export const CASE_TIMEOUT_MAX = 300000;
export const AGENT_CONTEXT_MAX_BYTES = 16 * 1024;

export const FAILURE_STRATEGY_OPTIONS: ReadonlyArray<{ value: FailureStrategy; label: string }> = [
  { value: 'STOP', label: '失败即停' },
  { value: 'CONTINUE', label: '失败继续' },
];

/** MVP 浏览器固定为 chromium */
export const BROWSER_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'chromium', label: 'Chromium' },
];

// ---------------------------------------------------------------------------
// 定位器
// ---------------------------------------------------------------------------

export const UI_LOCATOR_OPTIONS: ReadonlyArray<{ value: UiLocatorType; label: string; placeholder: string }> = [
  { value: 'CSS', label: 'CSS', placeholder: '#username' },
  { value: 'XPATH', label: 'XPath', placeholder: '//input[@id="username"]' },
  { value: 'TEXT', label: '文本', placeholder: '登录' },
  { value: 'TEST_ID', label: 'data-testid', placeholder: 'submit-btn' },
];

export function isUiLocatorType(value: string): value is UiLocatorType {
  return UI_LOCATOR_OPTIONS.some((option) => option.value === value);
}

// ---------------------------------------------------------------------------
// 步骤动作（见详细设计 6.3.4）
// ---------------------------------------------------------------------------

export type UiActionGroup = 'deterministic' | 'agent';

export interface UiActionDef {
  action: string;
  label: string;
  group: UiActionGroup;
  /** 是否必须带定位器 */
  needsLocator: boolean;
  /** 是否必须填写输入值 / 期望值 / 指令 */
  needsInput: boolean;
  /** 输入框的名称与提示，随动作变化 */
  inputLabel: string;
  inputPlaceholder: string;
  /** AI 指令用多行文本 */
  inputKind: 'text' | 'textarea';
  /** 新建该动作步骤时的默认超时，null 表示取用例默认超时 */
  defaultTimeoutMs: number | null;
  description: string;
}

export const UI_ACTION_DEFS: readonly UiActionDef[] = [
  {
    action: 'NAVIGATE',
    label: '打开页面',
    group: 'deterministic',
    needsLocator: false,
    needsInput: true,
    inputLabel: '页面地址',
    inputPlaceholder: '如 {{baseUrl}}/login',
    inputKind: 'text',
    defaultTimeoutMs: null,
    description: '打开页面，支持 {{baseUrl}} 等变量；不要写死被测主机。',
  },
  {
    action: 'CLICK',
    label: '点击',
    group: 'deterministic',
    needsLocator: true,
    needsInput: false,
    inputLabel: '',
    inputPlaceholder: '',
    inputKind: 'text',
    defaultTimeoutMs: null,
    description: '点击元素，要求定位器唯一匹配。',
  },
  {
    action: 'FILL',
    label: '输入',
    group: 'deterministic',
    needsLocator: true,
    needsInput: true,
    inputLabel: '输入文本',
    inputPlaceholder: '如 {{username}}',
    inputKind: 'text',
    defaultTimeoutMs: null,
    description: '清空并输入文本。',
  },
  {
    action: 'SELECT',
    label: '选择下拉项',
    group: 'deterministic',
    needsLocator: true,
    needsInput: true,
    inputLabel: '选项文本',
    inputPlaceholder: '按可见文本选择',
    inputKind: 'text',
    defaultTimeoutMs: null,
    description: '按可见文本选择下拉项。',
  },
  {
    action: 'PRESS',
    label: '按键',
    group: 'deterministic',
    needsLocator: true,
    needsInput: true,
    inputLabel: '按键',
    inputPlaceholder: '如 Enter',
    inputKind: 'text',
    defaultTimeoutMs: null,
    description: '在元素上按键，如 Enter。',
  },
  {
    action: 'WAIT',
    label: '固定等待',
    group: 'deterministic',
    needsLocator: false,
    needsInput: false,
    inputLabel: '',
    inputPlaceholder: '',
    inputKind: 'text',
    defaultTimeoutMs: 3000,
    description: '固定等待，时长取“步骤超时”；不建议使用，优先用“等待元素可见”。',
  },
  {
    action: 'WAIT_FOR',
    label: '等待元素可见',
    group: 'deterministic',
    needsLocator: true,
    needsInput: false,
    inputLabel: '',
    inputPlaceholder: '',
    inputKind: 'text',
    defaultTimeoutMs: null,
    description: '等待元素可见。',
  },
  {
    action: 'ASSERT_TEXT',
    label: '断言文本',
    group: 'deterministic',
    needsLocator: true,
    needsInput: true,
    inputLabel: '期望文本',
    inputPlaceholder: '元素文本应包含的内容',
    inputKind: 'text',
    defaultTimeoutMs: null,
    description: '元素文本包含期望值。',
  },
  {
    action: 'ASSERT_VISIBLE',
    label: '断言可见',
    group: 'deterministic',
    needsLocator: true,
    needsInput: false,
    inputLabel: '',
    inputPlaceholder: '',
    inputKind: 'text',
    defaultTimeoutMs: null,
    description: '元素可见。',
  },
  {
    action: 'ASSERT_URL',
    label: '断言 URL',
    group: 'deterministic',
    needsLocator: false,
    needsInput: true,
    inputLabel: '期望 URL',
    inputPlaceholder: '当前 URL 应包含的内容',
    inputKind: 'text',
    defaultTimeoutMs: null,
    description: '当前 URL 包含期望值。',
  },
  {
    action: 'ASSERT_TITLE',
    label: '断言标题',
    group: 'deterministic',
    needsLocator: false,
    needsInput: true,
    inputLabel: '期望标题',
    inputPlaceholder: '页面标题应包含的内容',
    inputKind: 'text',
    defaultTimeoutMs: null,
    description: '页面标题包含期望值。',
  },
  {
    action: 'SCREENSHOT',
    label: '截图',
    group: 'deterministic',
    needsLocator: false,
    needsInput: false,
    inputLabel: '',
    inputPlaceholder: '',
    inputKind: 'text',
    defaultTimeoutMs: null,
    description: '主动截图，可在调试结果与报告中查看。',
  },
  {
    action: 'AGENT_ACT',
    label: 'AI 操作',
    group: 'agent',
    needsLocator: false,
    needsInput: true,
    inputLabel: 'AI 指令（目标）',
    inputPlaceholder: '如：点「新增」，客户名称填 {username} 后保存',
    inputKind: 'textarea',
    defaultTimeoutMs: 60000,
    description: '自然语言目标，由模型规划并执行一组动作；首次执行会录制，之后回放。每个 AI 操作后应紧跟一条精确断言。',
  },
  {
    action: 'AGENT_ASSERT',
    label: 'AI 断言',
    group: 'agent',
    needsLocator: false,
    needsInput: true,
    inputLabel: 'AI 指令（断言）',
    inputPlaceholder: '如：页面右上角出现绿色“保存成功”提示',
    inputKind: 'textarea',
    defaultTimeoutMs: 60000,
    description: '自然语言断言，由模型判断当前页面。',
  },
  {
    action: 'AGENT_WAIT',
    label: 'AI 等待',
    group: 'agent',
    needsLocator: false,
    needsInput: true,
    inputLabel: 'AI 指令（条件）',
    inputPlaceholder: '如：等待列表加载完成并出现“订单号”表头',
    inputKind: 'textarea',
    defaultTimeoutMs: 60000,
    description: '等待自然语言描述的状态成立。',
  },
];

/** 动作下拉的分组：确定性步骤在前，AI 步骤在后 */
export const UI_ACTION_GROUPS: ReadonlyArray<{ group: UiActionGroup; label: string; actions: readonly UiActionDef[] }> = [
  { group: 'deterministic', label: '确定性步骤', actions: UI_ACTION_DEFS.filter((def) => def.group === 'deterministic') },
  { group: 'agent', label: 'AI 步骤', actions: UI_ACTION_DEFS.filter((def) => def.group === 'agent') },
];

/** 步骤列表快捷添加按钮：[+ 导航] [+ 点击] [+ 输入] [+ 断言] [+ AI] */
export const QUICK_ADD_ACTIONS: ReadonlyArray<{ action: string; label: string; group: UiActionGroup }> = [
  { action: 'NAVIGATE', label: '导航', group: 'deterministic' },
  { action: 'CLICK', label: '点击', group: 'deterministic' },
  { action: 'FILL', label: '输入', group: 'deterministic' },
  { action: 'ASSERT_TEXT', label: '断言', group: 'deterministic' },
  { action: 'AGENT_ACT', label: 'AI', group: 'agent' },
];

const ACTION_MAP = new Map<string, UiActionDef>(UI_ACTION_DEFS.map((def) => [def.action, def]));

export function getUiActionDef(action: string): UiActionDef | undefined {
  return ACTION_MAP.get(action);
}

export function uiActionLabel(action: string | null | undefined): string {
  if (!action) return '—';
  return ACTION_MAP.get(action)?.label ?? action;
}

export function isAgentAction(action: string): boolean {
  return action.startsWith('AGENT_');
}

// ---------------------------------------------------------------------------
// 步骤草稿
// ---------------------------------------------------------------------------

export function newUiStep(action: string, index: number): UiStepRequest {
  const def = getUiActionDef(action);
  return {
    name: `${def?.label ?? '步骤'} ${index}`,
    action,
    locatorType: def?.needsLocator ? 'CSS' : null,
    locatorValue: null,
    inputValue: null,
    timeoutMs: def?.defaultTimeoutMs ?? null,
    screenshot: false,
    enable: true,
  };
}

/** 详情 DTO → 请求体（去掉 id / caseId / sort / 时间） */
export function stepFromDto(dto: UiStepDTO): UiStepRequest {
  return {
    name: dto.name,
    action: dto.action,
    locatorType: dto.locatorType,
    locatorValue: dto.locatorValue,
    inputValue: dto.inputValue,
    timeoutMs: dto.timeoutMs,
    screenshot: dto.screenshot,
    enable: dto.enable,
  };
}

/** 只保留请求体需要的字段（去掉界面用的 key 等附加属性） */
function pickStep(step: UiStepRequest): UiStepRequest {
  return {
    name: step.name,
    action: step.action,
    locatorType: step.locatorType,
    locatorValue: step.locatorValue,
    inputValue: step.inputValue,
    timeoutMs: step.timeoutMs,
    screenshot: step.screenshot,
    enable: step.enable,
  };
}

/** 规范化步骤：动作不需要的定位器 / 输入值置空，文本去掉首尾空白 */
export function normalizeUiStep(step: UiStepRequest): UiStepRequest {
  const def = getUiActionDef(step.action);
  const base = { ...pickStep(step), name: step.name.trim() };
  if (!def) return base;
  return {
    ...base,
    locatorType: def.needsLocator ? step.locatorType : null,
    locatorValue: def.needsLocator ? step.locatorValue?.trim() || null : null,
    inputValue: def.needsInput ? step.inputValue?.trim() || null : null,
    timeoutMs: step.timeoutMs ?? null,
  };
}

// ---------------------------------------------------------------------------
// 校验
// ---------------------------------------------------------------------------

export type UiStepField = 'name' | 'action' | 'locatorType' | 'locatorValue' | 'inputValue' | 'timeoutMs';

export interface UiStepValidationContext {
  /** venus.ui.agent.enabled，为 false 时不能使用 AGENT_* 步骤 */
  agentEnabled: boolean;
  /** 用例中已定义的变量名，用于校验 AI 指令里的 {参数} */
  definedVariables: readonly string[];
}

/** AI 指令里 {参数} 写法引用了、但未在用例变量中定义的参数名 */
export function findUndefinedParams(instruction: string, definedVariables: readonly string[]): string[] {
  const defined = new Set(definedVariables);
  const missing = new Set<string>();
  // 先去掉 {{变量}}，避免把双花括号里的内容当成 {参数}
  const withoutVariables = instruction.replace(/\{\{[^}]*\}\}/g, '');
  for (const match of withoutVariables.matchAll(/\{([A-Za-z_][A-Za-z0-9_.-]*)\}/g)) {
    const name = match[1];
    if (name && !defined.has(name)) missing.add(name);
  }
  return [...missing];
}

function isNavigateValue(value: string): boolean {
  return /^https?:\/\//i.test(value) || value.startsWith('/') || value.startsWith('{{');
}

/** 校验步骤的单个字段：返回错误信息，合法时返回 null */
export function validateUiStepField(step: UiStepRequest, field: UiStepField, ctx: UiStepValidationContext): string | null {
  const def = getUiActionDef(step.action);
  switch (field) {
    case 'name': {
      if (!step.name.trim()) return '请填写步骤名称';
      if (step.name.trim().length > 100) return '步骤名称不能超过 100 个字符';
      return null;
    }
    case 'action': {
      if (!def) return '请选择动作';
      if (def.group === 'agent' && !ctx.agentEnabled) {
        return 'AI 步骤未启用（venus.ui.agent.enabled=false），不能使用 AGENT_* 动作';
      }
      return null;
    }
    case 'locatorType':
      return def?.needsLocator && !step.locatorType ? '请选择定位器类型' : null;
    case 'locatorValue':
      return def?.needsLocator && !step.locatorValue?.trim() ? '请填写定位器值' : null;
    case 'inputValue': {
      if (!def?.needsInput) return null;
      const value = step.inputValue?.trim() ?? '';
      if (!value) return `请填写${def.inputLabel}`;
      if (step.action === 'NAVIGATE' && !isNavigateValue(value)) {
        return '页面地址必须以 / 开头，或为 http(s):// 开头的完整地址，也可以用 {{变量}} 引用';
      }
      if (def.group === 'agent') {
        const missing = findUndefinedParams(value, ctx.definedVariables);
        if (missing.length) return `指令中的参数未定义：${missing.join('、')}（请先在用例变量中定义）`;
      }
      return null;
    }
    case 'timeoutMs': {
      if (step.timeoutMs === null) return step.action === 'WAIT' ? '固定等待必须填写等待时长' : null;
      if (step.timeoutMs < STEP_TIMEOUT_MIN || step.timeoutMs > STEP_TIMEOUT_MAX) {
        return `步骤超时须在 ${STEP_TIMEOUT_MIN} ~ ${STEP_TIMEOUT_MAX} 毫秒之间`;
      }
      return null;
    }
    default:
      return null;
  }
}

const STEP_FIELDS: readonly UiStepField[] = ['name', 'action', 'locatorType', 'locatorValue', 'inputValue', 'timeoutMs'];

/** 校验整个步骤：返回第一条错误信息，合法时返回 null */
export function validateUiStep(step: UiStepRequest, ctx: UiStepValidationContext): string | null {
  for (const field of STEP_FIELDS) {
    const message = validateUiStepField(step, field, ctx);
    if (message) return message;
  }
  return null;
}

/** AGENT_ACT 之后没有紧跟（启用的）精确断言步骤的下标：保存时给出提示，不阻断（见详细设计 6.3.3） */
export function findUnassertedAgentActs(steps: readonly UiStepRequest[]): number[] {
  const result: number[] = [];
  steps.forEach((step, index) => {
    if (step.action !== 'AGENT_ACT' || !step.enable) return;
    const next = steps[index + 1];
    if (!next || !next.action.startsWith('ASSERT_') || !next.enable) result.push(index);
  });
  return result;
}

/**
 * 校验整个用例：返回第一条错误信息，合法时返回 null。
 * variables 是编辑器里的变量表格行（请求体里的 Record 由它转换而来）。
 */
export function validateUiCaseRequest(
  request: UiCaseRequest,
  variables: KeyValue[],
  ctx: UiStepValidationContext,
): string | null {
  if (!request.name.trim()) return '请填写用例名称';
  if (request.name.trim().length > 100) return '用例名称不能超过 100 个字符';
  if (request.timeoutMs < STEP_TIMEOUT_MIN || request.timeoutMs > STEP_TIMEOUT_MAX) {
    return `步骤默认超时须在 ${STEP_TIMEOUT_MIN} ~ ${STEP_TIMEOUT_MAX} 毫秒之间`;
  }
  if (request.caseTimeoutMs < CASE_TIMEOUT_MIN || request.caseTimeoutMs > CASE_TIMEOUT_MAX) {
    return `用例总超时须在 ${CASE_TIMEOUT_MIN} ~ ${CASE_TIMEOUT_MAX} 毫秒之间`;
  }
  if (request.description && request.description.length > 1000) return '描述不能超过 1000 个字符';
  const variableError = validateKeyValues(variables, { label: '用例变量', unique: true, variableName: true });
  if (variableError) return variableError;
  if (request.agentContext && new Blob([request.agentContext]).size > AGENT_CONTEXT_MAX_BYTES) {
    return 'AI 屏面说明不能超过 16KB';
  }
  if (request.steps.length > UI_STEP_MAX) return `步骤不能超过 ${UI_STEP_MAX} 个`;
  if (!ctx.agentEnabled && request.steps.some((step) => isAgentAction(step.action))) {
    return 'AI 步骤未启用，不能保存 AGENT_* 步骤';
  }
  for (const [index, step] of request.steps.entries()) {
    const message = validateUiStep(step, ctx);
    if (message) return `步骤 ${index + 1}（${step.name.trim() || '未命名'}）：${message}`;
  }
  return null;
}

/** 编辑器里的用例表单：变量以键值表格行编辑，步骤单独维护 */
export type UiCaseForm = Omit<UiCaseRequest, 'variables' | 'steps'> & { variables: KeyValue[] };

/** 用例表单 → 请求体（逐字段拷贝，避免把界面状态带进请求） */
export function toUiCaseRequest(form: UiCaseForm, steps: UiStepRequest[]): UiCaseRequest {
  return {
    name: form.name.trim(),
    description: form.description?.trim() || null,
    environmentId: form.environmentId || null,
    browser: form.browser,
    headless: form.headless,
    timeoutMs: form.timeoutMs,
    caseTimeoutMs: form.caseTimeoutMs,
    failureStrategy: form.failureStrategy,
    agentContext: form.agentContext?.trim() || null,
    variables: keyValuesToRecord(form.variables),
    steps,
  };
}

/** 详情 DTO → 编辑器表单（不含步骤；去掉 id / projectId / 时间字段） */
export function uiCaseToForm(dto: UiCaseDTO): UiCaseForm {
  return {
    name: dto.name,
    description: dto.description,
    environmentId: dto.environmentId,
    browser: dto.browser,
    headless: dto.headless,
    timeoutMs: dto.timeoutMs,
    caseTimeoutMs: dto.caseTimeoutMs,
    failureStrategy: dto.failureStrategy,
    agentContext: dto.agentContext,
    variables: recordToKeyValues(dto.variables),
  };
}

/** 新建用例时的初始表单 */
export function emptyUiCaseForm(): UiCaseForm {
  return {
    name: '',
    description: '',
    environmentId: null,
    browser: 'chromium',
    headless: true,
    timeoutMs: 10000,
    caseTimeoutMs: 120000,
    failureStrategy: 'STOP',
    agentContext: '',
    variables: [],
  };
}

// ---------------------------------------------------------------------------
// UI 用例 CRUD（编辑器采用整体保存：带 steps 数组，sort 由后端按数组顺序生成）
// ---------------------------------------------------------------------------

/** 用例列表：不带步骤（steps 为空数组） */
export function getUiCases(projectId: Id, query: PageQuery = {}): Promise<PageResult<UiCaseDTO>> {
  return http.get<PageResult<UiCaseDTO>>(`/projects/${encodeURIComponent(projectId)}/ui-cases`, {
    params: {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      keyword: query.keyword?.trim() || undefined,
    },
  });
}

export function createUiCase(projectId: Id, data: UiCaseRequest): Promise<{ id: Id }> {
  return http.post<{ id: Id }>(`/projects/${encodeURIComponent(projectId)}/ui-cases`, data);
}

/** 用例详情：含步骤 */
export function getUiCase(id: Id): Promise<UiCaseDTO> {
  return http.get<UiCaseDTO>(`/ui-cases/${encodeURIComponent(id)}`);
}

export function updateUiCase(id: Id, data: UiCaseRequest): Promise<null> {
  return http.put<null>(`/ui-cases/${encodeURIComponent(id)}`, data);
}

export function deleteUiCase(id: Id): Promise<null> {
  return http.delete<null>(`/ui-cases/${encodeURIComponent(id)}`);
}

// ---------------------------------------------------------------------------
// UI 步骤（单步编辑与排序接口；编辑器使用整体保存，这里保留与后端契约一致的封装）
// ---------------------------------------------------------------------------

export function addUiStep(caseId: Id, data: UiStepRequest): Promise<{ id: Id }> {
  return http.post<{ id: Id }>(`/ui-cases/${encodeURIComponent(caseId)}/steps`, data);
}

export function updateUiStep(caseId: Id, stepId: Id, data: UiStepRequest): Promise<null> {
  return http.put<null>(`/ui-cases/${encodeURIComponent(caseId)}/steps/${encodeURIComponent(stepId)}`, data);
}

export function deleteUiStep(caseId: Id, stepId: Id): Promise<null> {
  return http.delete<null>(`/ui-cases/${encodeURIComponent(caseId)}/steps/${encodeURIComponent(stepId)}`);
}

/** 调整步骤顺序：stepIds 为有序的完整步骤 ID 列表 */
export function updateUiStepOrder(caseId: Id, stepIds: Id[]): Promise<null> {
  return http.put<null>(`/ui-cases/${encodeURIComponent(caseId)}/steps/order`, { stepIds });
}

// ---------------------------------------------------------------------------
// UI 调试
// ---------------------------------------------------------------------------

/**
 * UI 用例单次调试（保存或未保存的用例均可），同步返回步骤结果与截图，超时设为 330s。
 * 编辑器始终传 case（当前编辑器内容，可能未保存）：case 必须带 id，
 * 已保存的用例用真实 id，未保存的新用例用编辑器草稿的固定 UUID，保证 AI 步骤的回放缓存可复用。
 */
export function debugUiCase(projectId: Id, data: UiCaseDebugRequest): Promise<UiCaseResultDTO> {
  return http.post<UiCaseResultDTO>(`/projects/${encodeURIComponent(projectId)}/ui-debug`, data, { timeout: 330000 });
}
