import { http } from './request';
import { keyValuesToRecord, recordToKeyValues, validateKeyValues } from '@/utils/common';
import type {
  FailureStrategy,
  Id,
  KeyValue,
  ScenarioDTO,
  ScenarioRequest,
  ScenarioStepDTO,
  ScenarioStepRequest,
  ScenarioStepType,
} from './types';

/** 场景步骤数上限与延时范围（见详细设计 6.2.2） */
export const SCENARIO_STEP_MAX = 100;
export const DELAY_MIN_MS = 1;
export const DELAY_MAX_MS = 60000;

export const FAILURE_STRATEGY_OPTIONS: ReadonlyArray<{ value: FailureStrategy; label: string }> = [
  { value: 'STOP', label: '失败即停' },
  { value: 'CONTINUE', label: '失败继续' },
];

/** 编辑器里的步骤草稿：已保存的步骤带 id，未保存的新步骤 id 为 null */
export interface ScenarioStepDraft {
  id: Id | null;
  name: string;
  type: ScenarioStepType;
  apiId: Id | null;
  delayMs: number | null;
  variables: KeyValue[];
  enable: boolean;
}

export function newScenarioStep(type: ScenarioStepType, index: number): ScenarioStepDraft {
  return {
    id: null,
    name: type === 'API' ? `API 步骤 ${index}` : `延时 ${index}`,
    type,
    apiId: null,
    delayMs: type === 'DELAY' ? 1000 : null,
    variables: [],
    enable: true,
  };
}

export function stepFromDto(dto: ScenarioStepDTO): ScenarioStepDraft {
  return {
    id: dto.id,
    name: dto.name,
    type: dto.type,
    apiId: dto.apiId,
    delayMs: dto.delayMs,
    variables: recordToKeyValues(dto.variables),
    enable: dto.enable,
  };
}

/** 草稿 → 步骤请求体；与类型无关的字段置空 */
export function stepToRequest(step: ScenarioStepDraft): ScenarioStepRequest {
  const isApi = step.type === 'API';
  return {
    name: step.name.trim(),
    type: step.type,
    apiId: isApi ? step.apiId : null,
    delayMs: isApi ? null : step.delayMs,
    variables: isApi ? keyValuesToRecord(step.variables) : null,
    enable: step.enable,
  };
}

/** 校验单个步骤草稿：返回第一条错误信息，合法时返回 null。label 形如“步骤 3” */
export function validateScenarioStep(step: ScenarioStepDraft, label: string): string | null {
  if (!step.name.trim()) return `${label}：请填写步骤名称`;
  if (step.name.trim().length > 100) return `${label}：步骤名称不能超过 100 个字符`;
  if (step.type === 'API') {
    if (!step.apiId) return `${label}：请选择要执行的接口`;
    return validateKeyValues(step.variables, { label: `${label}的变量`, unique: true, variableName: true });
  }
  if (step.delayMs === null || step.delayMs < DELAY_MIN_MS || step.delayMs > DELAY_MAX_MS) {
    return `${label}：延时时长须在 ${DELAY_MIN_MS} ~ ${DELAY_MAX_MS} 毫秒之间`;
  }
  return null;
}

/** 校验场景变量表格（编辑器里变量以 KeyValue 行编辑） */
export function validateScenarioVariables(variables: KeyValue[]): string | null {
  return validateKeyValues(variables, { label: '场景变量', unique: true, variableName: true });
}

// ---------------------------------------------------------------------------
// 场景 CRUD
// ---------------------------------------------------------------------------

/** 场景列表：不带步骤（steps 为空数组） */
export function getScenarios(projectId: Id): Promise<ScenarioDTO[]> {
  return http.get<ScenarioDTO[]>(`/projects/${encodeURIComponent(projectId)}/scenarios`);
}

export function createScenario(projectId: Id, data: ScenarioRequest): Promise<{ id: Id }> {
  return http.post<{ id: Id }>(`/projects/${encodeURIComponent(projectId)}/scenarios`, data);
}

/** 场景详情：含步骤 */
export function getScenario(id: Id): Promise<ScenarioDTO> {
  return http.get<ScenarioDTO>(`/scenarios/${encodeURIComponent(id)}`);
}

export function updateScenario(id: Id, data: ScenarioRequest): Promise<null> {
  return http.put<null>(`/scenarios/${encodeURIComponent(id)}`, data);
}

export function deleteScenario(id: Id): Promise<null> {
  return http.delete<null>(`/scenarios/${encodeURIComponent(id)}`);
}

// ---------------------------------------------------------------------------
// 场景步骤
// ---------------------------------------------------------------------------

export function addScenarioStep(scenarioId: Id, data: ScenarioStepRequest): Promise<{ id: Id }> {
  return http.post<{ id: Id }>(`/scenarios/${encodeURIComponent(scenarioId)}/steps`, data);
}

export function updateScenarioStep(scenarioId: Id, stepId: Id, data: ScenarioStepRequest): Promise<null> {
  return http.put<null>(`/scenarios/${encodeURIComponent(scenarioId)}/steps/${encodeURIComponent(stepId)}`, data);
}

export function deleteScenarioStep(scenarioId: Id, stepId: Id): Promise<null> {
  return http.delete<null>(`/scenarios/${encodeURIComponent(scenarioId)}/steps/${encodeURIComponent(stepId)}`);
}

/** 调整步骤顺序：stepIds 为有序的完整步骤 ID 列表 */
export function updateScenarioStepOrder(scenarioId: Id, stepIds: Id[]): Promise<null> {
  return http.put<null>(`/scenarios/${encodeURIComponent(scenarioId)}/steps/order`, { stepIds });
}
