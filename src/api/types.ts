/**
 * 接口契约类型（与后端 DTO 字段一一对应，见详细设计 7.3）。
 *
 * 约定：
 * - 所有响应为 { code, message, data }，请求层已解包，接口函数直接返回 data；
 * - ID 为字符串，时间为 ISO-8601 字符串；
 * - 以 Request 结尾的类型是请求体，以 DTO 结尾的类型是响应数据。
 */

export type Id = string;

export interface KeyValue {
  key: string;
  value: string;
  enabled: boolean;
}

export interface PageResult<T> {
  list: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** 分页查询参数：page 默认 1，pageSize 默认 20（上限 100），keyword 可选 */
export interface PageQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
}

// ---------------------------------------------------------------------------
// 用户 / 项目
// ---------------------------------------------------------------------------

export interface UserDTO {
  id: Id;
  username: string;
  displayName: string;
  email: string | null;
  systemAdmin: boolean;
  enable: boolean;
  createBy: Id;
  updateBy: Id;
  createTime: string;
  updateTime: string;
}

export interface ProjectDTO {
  id: Id;
  name: string;
  description: string | null;
  enable: boolean;
  createBy: Id;
  updateBy: Id;
  createTime: string;
  updateTime: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  expiresAt: string;
  user: UserDTO;
}

export interface UserCreateRequest {
  username: string;
  password: string;
  displayName: string;
  email: string | null;
  systemAdmin: boolean;
}

export interface UserUpdateRequest {
  displayName: string;
  email: string | null;
  systemAdmin: boolean;
  enable: boolean;
}

export interface ProjectRequest {
  name: string;
  description: string | null;
}

export interface ProjectUpdateRequest extends ProjectRequest {
  enable: boolean;
}

// ---------------------------------------------------------------------------
// 环境
// ---------------------------------------------------------------------------

export interface EnvironmentDTO {
  id: Id;
  name: string;
  baseUrl: string;
  headers: KeyValue[];
  variables: Record<string, string>;
  enable: boolean;
  createBy: Id;
  updateBy: Id;
  createTime: string;
  updateTime: string;
}

export interface EnvironmentRequest {
  name: string;
  baseUrl: string;
  headers: KeyValue[];
  variables: Record<string, string>;
  enable: boolean;
}

// ---------------------------------------------------------------------------
// 接口定义
// ---------------------------------------------------------------------------

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD' | 'OPTIONS';
export type BodyType = 'NONE' | 'JSON' | 'FORM' | 'RAW';
export type ApiStatus = 'DRAFT' | 'READY';
export type AssertionType = 'STATUS_CODE' | 'JSON_PATH' | 'BODY_CONTAINS' | 'HEADER' | 'RESPONSE_TIME';
export type ExtractorType = 'JSON_PATH' | 'REGEX' | 'HEADER';

export interface AssertionDef {
  type: AssertionType;
  expression: string | null;
  operator: string;
  expected: string;
}

export interface ExtractorDef {
  name: string;
  type: ExtractorType;
  expression: string;
  required: boolean;
}

export interface ApiDefinitionDTO {
  id: Id;
  projectId: Id;
  name: string;
  method: string;
  path: string;
  headers: KeyValue[];
  queryParams: KeyValue[];
  bodyType: BodyType;
  body: string | null;
  assertions: AssertionDef[];
  extractors: ExtractorDef[];
  timeoutMs: number;
  status: ApiStatus;
  description: string | null;
  createBy: Id;
  updateBy: Id;
  createTime: string;
  updateTime: string;
}

/** 创建/更新接口的请求体：ApiDefinitionDTO 去掉 id、projectId 与时间字段 */
export interface ApiDefinitionRequest {
  name: string;
  method: string;
  path: string;
  headers: KeyValue[];
  queryParams: KeyValue[];
  bodyType: BodyType;
  body: string | null;
  assertions: AssertionDef[];
  extractors: ExtractorDef[];
  timeoutMs: number;
  status: ApiStatus;
  description: string | null;
}

export interface ApiDebugRequest {
  environmentId: Id | null;
  apiId: Id | null;
  definition: ApiDefinitionRequest | null;
}

// ---------------------------------------------------------------------------
// 场景
// ---------------------------------------------------------------------------

export type FailureStrategy = 'STOP' | 'CONTINUE';
export type ScenarioStepType = 'API' | 'DELAY';

export interface ScenarioStepDTO {
  id: Id;
  scenarioId: Id;
  sort: number;
  name: string;
  type: ScenarioStepType;
  apiId: Id | null;
  delayMs: number | null;
  variables: Record<string, string> | null;
  enable: boolean;
  createTime: string;
}

export interface ScenarioDTO {
  id: Id;
  projectId: Id;
  name: string;
  description: string | null;
  environmentId: Id | null;
  variables: Record<string, string>;
  failureStrategy: FailureStrategy;
  createBy: Id;
  updateBy: Id;
  createTime: string;
  updateTime: string;
  /** 列表接口不带步骤（为空数组），详情接口包含步骤 */
  steps: ScenarioStepDTO[];
}

export interface ScenarioRequest {
  name: string;
  description: string | null;
  environmentId: Id | null;
  variables: Record<string, string>;
  failureStrategy: FailureStrategy;
}

export interface ScenarioStepRequest {
  name: string;
  type: ScenarioStepType;
  apiId: Id | null;
  delayMs: number | null;
  variables: Record<string, string> | null;
  enable: boolean;
}

// ---------------------------------------------------------------------------
// UI 用例
// ---------------------------------------------------------------------------

export type UiLocatorType = 'CSS' | 'XPATH' | 'TEXT' | 'TEST_ID';
export type UiAction =
  | 'NAVIGATE'
  | 'CLICK'
  | 'FILL'
  | 'SELECT'
  | 'PRESS'
  | 'WAIT'
  | 'WAIT_FOR'
  | 'ASSERT_TEXT'
  | 'ASSERT_VISIBLE'
  | 'ASSERT_URL'
  | 'ASSERT_TITLE'
  | 'SCREENSHOT'
  | 'AGENT_ACT'
  | 'AGENT_ASSERT'
  | 'AGENT_WAIT';

export interface UiStepDTO {
  id: Id;
  caseId: Id;
  sort: number;
  name: string;
  action: string;
  locatorType: UiLocatorType | null;
  locatorValue: string | null;
  inputValue: string | null;
  timeoutMs: number | null;
  screenshot: boolean;
  enable: boolean;
  createTime: string;
}

export interface UiCaseDTO {
  id: Id;
  projectId: Id;
  name: string;
  description: string | null;
  environmentId: Id | null;
  browser: string;
  headless: boolean;
  timeoutMs: number;
  caseTimeoutMs: number;
  variables: Record<string, string>;
  failureStrategy: FailureStrategy;
  agentContext: string | null;
  createBy: Id;
  updateBy: Id;
  createTime: string;
  updateTime: string;
  /** 列表接口不带步骤（为空数组），详情接口包含步骤 */
  steps: UiStepDTO[];
}

/** UI 步骤请求体：不带 id / caseId / sort / 时间，sort 由后端按数组顺序生成 */
export interface UiStepRequest {
  name: string;
  action: string;
  locatorType: UiLocatorType | null;
  locatorValue: string | null;
  inputValue: string | null;
  timeoutMs: number | null;
  screenshot: boolean;
  enable: boolean;
}

export interface UiCaseRequest {
  name: string;
  description: string | null;
  environmentId: Id | null;
  browser: string;
  headless: boolean;
  timeoutMs: number;
  caseTimeoutMs: number;
  failureStrategy: FailureStrategy;
  agentContext: string | null;
  variables: Record<string, string>;
  steps: UiStepRequest[];
}

/**
 * 调试时传给后端的用例：id + UiCaseRequest 的全部字段。
 * 后端用 id 定位 e2e 工作区（{runtime-dir}/workspaces/{projectId}/{caseId}），
 * AI 步骤的回放缓存按工作区复用，所以同一次编辑的多次调试必须复用同一个 id：
 * 已保存的用例用真实 id；未保存的新用例在编辑器创建草稿时生成一次 UUID。
 */
export type UiCaseDebugCase = UiCaseRequest & { id: Id };

export interface UiCaseDebugRequest {
  environmentId: Id | null;
  uiCaseId: Id | null;
  case: UiCaseDebugCase | null;
}

export interface UiRuntimeCheck {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  message: string | null;
}

export interface UiRuntimeStatus {
  ready: boolean;
  agentEnabled: boolean;
  nodeVersion: string | null;
  e2eVersion: string | null;
  checks: UiRuntimeCheck[];
}

// ---------------------------------------------------------------------------
// 执行结果
// ---------------------------------------------------------------------------

export interface AssertionResult {
  type: string;
  operator: string;
  expected: string;
  actual: string | null;
  passed: boolean;
  message: string;
}

export interface ExtractorResult {
  name: string;
  value: string | null;
  success: boolean;
  message: string;
}

export interface StepResultDTO {
  status: 'SUCCESS' | 'FAILED';
  request: { method: string; url: string; headers: Record<string, string>; body: string | null };
  response: { status: number; headers: Record<string, string>; body: string; truncated: boolean } | null;
  durationMs: number;
  assertions: AssertionResult[];
  extractors: ExtractorResult[];
  errorMessage: string | null;
}

export interface UiStepResultDTO {
  sort: number;
  name: string;
  action: string;
  selector: string | null;
  status: 'SUCCESS' | 'FAILED';
  durationMs: number;
  pageUrl: string | null;
  screenshotPath: string | null;
  screenshotBase64: string | null;
  log: string | null;
  errorMessage: string | null;
}

export interface UiCaseResultDTO {
  status: 'SUCCESS' | 'FAILED';
  durationMs: number;
  pageUrl: string | null;
  screenshotPath: string | null;
  screenshotBase64: string | null;
  errorMessage: string | null;
  steps: UiStepResultDTO[];
}

export type TaskStatus = 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'STOPPED';
export type TaskItemStatus = 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'SKIPPED';
export type ResourceType = 'API' | 'SCENARIO' | 'UI_CASE';
export type ReportStatus = 'RUNNING' | 'SUCCESS' | 'FAILED';

export interface ExecTaskItemDTO {
  id: Id;
  sort: number;
  resourceType: ResourceType;
  resourceId: Id;
  resourceName: string;
  status: TaskItemStatus;
  reportId: Id | null;
  errorMessage: string | null;
  startTime: string | null;
  endTime: string | null;
}

export interface ExecTaskDTO {
  id: Id;
  projectId: Id;
  name: string;
  status: TaskStatus;
  total: number;
  success: number;
  failed: number;
  message: string | null;
  createBy: Id;
  updateBy: Id;
  createTime: string;
  startTime: string | null;
  endTime: string | null;
  /** 列表接口不带任务项（为空数组），详情接口包含任务项 */
  items: ExecTaskItemDTO[];
}

export interface ReportSummaryDTO {
  reportId: Id;
  name: string;
  resourceType: string;
  status: string;
  requestCount: number;
  successCount: number;
  failedCount: number;
  assertionCount: number;
  assertionSuccessCount: number;
  durationMs: number;
  message: string | null;
}

export interface TaskReportDTO {
  taskId: Id;
  taskName: string;
  status: string;
  total: number;
  success: number;
  failed: number;
  assertionCount: number;
  assertionSuccessCount: number;
  reports: ReportSummaryDTO[];
}

export interface ReportDTO {
  id: Id;
  taskId: Id;
  taskItemId: Id;
  projectId: Id;
  resourceType: string;
  resourceId: Id;
  name: string;
  status: ReportStatus;
  requestCount: number;
  successCount: number;
  failedCount: number;
  assertionCount: number;
  assertionSuccessCount: number;
  durationMs: number;
  startTime: string | null;
  endTime: string | null;
  message: string | null;
  createTime: string;
}

export interface ReportStepDTO {
  id: Id;
  reportId: Id;
  stepType: 'API' | 'UI';
  sort: number;
  name: string;
  method: string | null;
  url: string | null;
  requestHeaders: string | null;
  requestBody: string | null;
  responseStatus: number | null;
  responseHeaders: string | null;
  responseBody: string | null;
  action: string | null;
  selector: string | null;
  pageUrl: string | null;
  screenshotPath: string | null;
  log: string | null;
  durationMs: number | null;
  status: 'SUCCESS' | 'FAILED';
  assertionResult: AssertionResult[] | null;
  errorMessage: string | null;
  createTime: string;
}

export interface ExecTaskItemRequest {
  type: ResourceType;
  id: Id;
}

export interface ExecTaskCreateRequest {
  name: string;
  environmentId: Id;
  stopOnFailure: boolean;
  items: ExecTaskItemRequest[];
}
