import { http } from './request';
import type {
  ExecTaskCreateRequest,
  ExecTaskDTO,
  Id,
  PageQuery,
  PageResult,
  ReportDTO,
  ReportStepDTO,
  TaskReportDTO,
} from './types';

// ---------------------------------------------------------------------------
// 执行任务
// ---------------------------------------------------------------------------

export function createExecTask(projectId: Id, data: ExecTaskCreateRequest): Promise<{ id: Id }> {
  return http.post<{ id: Id }>(`/projects/${encodeURIComponent(projectId)}/exec-tasks`, data);
}

/** 任务列表：不带任务项（items 为空数组） */
export function getExecTasks(projectId: Id, query: PageQuery = {}): Promise<PageResult<ExecTaskDTO>> {
  return http.get<PageResult<ExecTaskDTO>>(`/projects/${encodeURIComponent(projectId)}/exec-tasks`, {
    params: { page: query.page ?? 1, pageSize: query.pageSize ?? 20 },
  });
}

/** 任务详情：含任务项。轮询时可传 skipErrorToast，避免失败时反复弹提示 */
export function getExecTask(taskId: Id, config?: { skipErrorToast?: boolean }): Promise<ExecTaskDTO> {
  return http.get<ExecTaskDTO>(`/exec-tasks/${encodeURIComponent(taskId)}`, config);
}

/** 停止任务：仅 PENDING / RUNNING 可停止 */
export function stopExecTask(taskId: Id): Promise<null> {
  return http.post<null>(`/exec-tasks/${encodeURIComponent(taskId)}/stop`);
}

/** 任务汇总报告 */
export function getTaskReport(taskId: Id): Promise<TaskReportDTO> {
  return http.get<TaskReportDTO>(`/exec-tasks/${encodeURIComponent(taskId)}/report`);
}

// ---------------------------------------------------------------------------
// 报告
// ---------------------------------------------------------------------------

export function getReport(reportId: Id): Promise<ReportDTO> {
  return http.get<ReportDTO>(`/reports/${encodeURIComponent(reportId)}`);
}

/** 报告步骤明细分页：页面固定按 pageSize=200 请求 */
export function getReportSteps(reportId: Id, page = 1, pageSize = 200): Promise<PageResult<ReportStepDTO>> {
  return http.get<PageResult<ReportStepDTO>>(`/reports/${encodeURIComponent(reportId)}/steps`, {
    params: { page, pageSize },
  });
}

/**
 * 读取 UI 步骤截图（PNG 二进制）。该接口需要 Bearer token，<img src> 带不了，
 * 所以用 axios 以 blob 方式取回，再生成 object URL 展示。
 */
export function getReportScreenshot(reportId: Id, stepId: Id): Promise<Blob> {
  return http.get<Blob>(`/reports/${encodeURIComponent(reportId)}/screenshots/${encodeURIComponent(stepId)}`, {
    responseType: 'blob',
    skipErrorToast: true,
  });
}
