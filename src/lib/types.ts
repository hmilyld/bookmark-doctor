export type Verdict = 'ok' | 'dead' | 'suspect' | 'skipped';

export type Preset = 'strict' | 'standard' | 'loose';

/** 清理方式：进备份文件夹，或直接删掉 */
export type DeleteMode = 'trash' | 'permanent';

export type ErrorKind = 'network' | 'timeout' | 'offline';

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  /** 从根到所在文件夹的路径，例如「书签栏 / 技术 / 前端」 */
  path: string;
  parentId: string;
  index: number;
}

export interface CheckResult {
  id: string;
  verdict: Verdict;
  status?: number;
  /** 给用户看的一句话说明 */
  reason: string;
  errorKind?: ErrorKind;
  /** 发生跨站跳转时的最终地址 */
  finalUrl?: string;
  ms: number;
  checkedAt: number;
}

/** 六类情况各自判成什么，预设和高级设置都落在这里 */
export interface RuleSet {
  /** 404 / 410 */
  notFound: Verdict;
  /** 401 / 403 */
  auth: Verdict;
  /** 429 */
  rateLimit: Verdict;
  /** 5xx */
  serverError: Verdict;
  timeout: Verdict;
  /** DNS 失败、连接被拒、证书错误 */
  network: Verdict;
}

export interface Settings {
  preset: Preset;
  rules: RuleSet;
  timeoutMs: number;
  concurrency: number;
  skipPrivate: boolean;
}

export interface ScanState {
  startedAt: number;
  finishedAt?: number;
  total: number;
  state: 'running' | 'paused' | 'done';
  results: Record<string, CheckResult>;
}
