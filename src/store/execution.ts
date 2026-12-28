import { ref } from 'vue';
import { defineStore } from 'pinia';
import { createExecTask, getExecTask } from '@/api/execution';
import type { ExecTaskCreateRequest, ExecTaskDTO, Id } from '@/api/types';

/** 轮询间隔与连续失败上限：超过后停止轮询，避免后端不可用时无限请求 */
const POLL_INTERVAL_MS = 2000;
const MAX_FAILURES = 5;

/** 终态：到达后不再轮询 */
const FINAL_STATUSES: ReadonlySet<string> = new Set(['SUCCESS', 'FAILED', 'STOPPED']);

export function isFinalTaskStatus(status: string): boolean {
  return FINAL_STATUSES.has(status);
}

interface PollingSession {
  taskId: string;
  timer: number | undefined;
  inflight: boolean;
  failures: number;
}

export const useExecutionStore = defineStore('execution', () => {
  /** 当前查看的任务（详情接口，含任务项） */
  const task = ref<ExecTaskDTO | null>(null);
  /** 是否正在轮询 */
  const polling = ref(false);

  let session: PollingSession | null = null;

  async function createTask(projectId: Id, payload: ExecTaskCreateRequest): Promise<Id> {
    const result = await createExecTask(projectId, payload);
    return result.id;
  }

  /** 加载任务详情并写入 state */
  async function loadTask(taskId: Id): Promise<ExecTaskDTO> {
    const latest = await getExecTask(taskId);
    task.value = latest;
    return latest;
  }

  /**
   * 每 2s 轮询任务详情，进入终态后自动停止。
   * 立即执行一次；上一次请求未返回时跳过本次，避免请求堆积；对同一任务重复调用无副作用。
   */
  function startPolling(taskId: Id): void {
    if (session && session.taskId === taskId) return;
    stopPolling();

    const current: PollingSession = { taskId, timer: undefined, inflight: false, failures: 0 };
    session = current;
    polling.value = true;

    const tick = async (): Promise<void> => {
      if (session !== current || current.inflight) return;
      current.inflight = true;
      try {
        // 首次失败弹一次提示，之后静默重试
        const latest = await getExecTask(taskId, { skipErrorToast: current.failures > 0 });
        if (session !== current) return;
        current.failures = 0;
        task.value = latest;
        if (isFinalTaskStatus(latest.status)) stopPolling();
      } catch {
        if (session !== current) return;
        current.failures += 1;
        if (current.failures >= MAX_FAILURES) stopPolling();
      } finally {
        current.inflight = false;
      }
    };

    void tick();
    current.timer = window.setInterval(() => {
      void tick();
    }, POLL_INTERVAL_MS);
  }

  function stopPolling(): void {
    if (session?.timer !== undefined) window.clearInterval(session.timer);
    session = null;
    polling.value = false;
  }

  /** 清空任务（离开详情页后不再保留引用） */
  function clear(): void {
    stopPolling();
    task.value = null;
  }

  return { task, polling, createTask, loadTask, startPolling, stopPolling, clear };
});
