/** 展示用格式化工具（时间、耗时、百分比） */

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/**
 * ISO 时间 → `YYYY-MM-DD HH:mm:ss`（浏览器本地时区）。
 * 空值返回空字符串；无法解析时原样返回。
 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    ` ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** 毫秒 → 友好显示，如 `123 毫秒`、`5 秒`、`1.25 秒`、`2 分 05 秒`、`1 小时 03 分` */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  if (ms < 0) return `-${formatDuration(-ms)}`;
  if (ms < 1000) return `${Math.round(ms)} 毫秒`;
  const seconds = ms / 1000;
  // 整数秒不带小数，否则最多保留两位
  if (seconds < 60) return `${Number(seconds.toFixed(2))} 秒`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分 ${pad(Math.floor(seconds % 60))} 秒`;
  const hours = Math.floor(minutes / 60);
  return `${hours} 小时 ${pad(minutes % 60)} 分`;
}

/** 两个时间之间的耗时（毫秒）；任一缺失或无法解析返回 null */
export function durationBetween(start: string | null | undefined, end: string | null | undefined): number | null {
  if (!start || !end) return null;
  const from = new Date(start).getTime();
  const to = new Date(end).getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return null;
  return Math.max(0, to - from);
}

/** 通过率等百分比：分母为 0 时返回 `—` */
export function formatPercent(numerator: number, denominator: number): string {
  if (!denominator) return '—';
  return `${((numerator / denominator) * 100).toFixed(1)}%`;
}

/** 生成任务默认名用的紧凑时间戳：`20261213-101500` */
export function formatCompactDateTime(date: Date = new Date()): string {
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}
