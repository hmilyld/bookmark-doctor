import { checkBookmark } from './checker';
import type { BookmarkItem, CheckResult, Settings } from './types';
import { hostOf } from './urls';

interface ScannerCallbacks {
  onResult: (result: CheckResult) => void;
  onIdle: () => void;
}

export type CheckFn = (item: BookmarkItem) => Promise<CheckResult>;

/**
 * 按域名分组的调度器：全局并发受 settings.concurrency 限制，
 * 同一域名同时只跑一个请求，避免把某个站点打挂。
 * check 默认用真实的 checkBookmark，测试里可以注入假的。
 */
export class Scanner {
  private readonly queues = new Map<string, BookmarkItem[]>();
  private hostOrder: string[] = [];
  private cursor = 0;
  private readonly inFlight = new Set<string>();
  private running = 0;
  private done = 0;
  private totalCount = 0;
  private paused = false;
  private stopped = false;
  private idleNotified = false;
  private readonly settings: Settings;
  private readonly callbacks: ScannerCallbacks;
  private readonly check: CheckFn;

  constructor(settings: Settings, callbacks: ScannerCallbacks, check?: CheckFn) {
    this.settings = settings;
    this.callbacks = callbacks;
    this.check = check ?? ((item) => checkBookmark(item, settings.rules, settings.timeoutMs));
  }

  get total(): number {
    return this.totalCount;
  }

  get finished(): number {
    return this.done;
  }

  start(items: BookmarkItem[]): void {
    this.totalCount = items.length;
    for (const item of items) {
      const host = hostOf(item.url) || 'invalid';
      const queue = this.queues.get(host);
      if (queue) {
        queue.push(item);
      } else {
        this.queues.set(host, [item]);
        this.hostOrder.push(host);
      }
    }
    this.pump();
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.pump();
  }

  stop(): void {
    this.stopped = true;
    this.queues.clear();
    this.hostOrder = [];
  }

  private pump(): void {
    if (this.stopped) return;

    while (!this.paused && this.running < this.settings.concurrency) {
      const host = this.nextHost();
      if (host === null) break;
      const queue = this.queues.get(host);
      const item = queue?.shift();
      if (!item) {
        this.queues.delete(host);
        continue;
      }
      this.inFlight.add(host);
      this.running += 1;
      void this.runOne(host, item);
    }

    if (this.running === 0 && this.done >= this.totalCount && !this.idleNotified) {
      this.idleNotified = true;
      this.callbacks.onIdle();
    }
  }

  private nextHost(): string | null {
    const size = this.hostOrder.length;
    if (size === 0) return null;

    for (let i = 0; i < size; i += 1) {
      const index = (this.cursor + i) % size;
      const host = this.hostOrder[index];
      const queue = this.queues.get(host);
      if (!queue || queue.length === 0) continue;
      if (this.inFlight.has(host)) continue;
      this.cursor = (index + 1) % size;
      return host;
    }
    return null;
  }

  private async runOne(host: string, item: BookmarkItem): Promise<void> {
    try {
      const result = await this.check(item);
      this.done += 1;
      this.callbacks.onResult(result);
    } catch (err) {
      console.error('检测失败', item.url, err);
      this.done += 1;
      this.callbacks.onResult({
        id: item.id,
        verdict: 'suspect',
        reason: '检测时出现异常',
        ms: 0,
        checkedAt: Date.now(),
      });
    } finally {
      this.inFlight.delete(host);
      this.running -= 1;
      const queue = this.queues.get(host);
      if (queue && queue.length === 0) this.queues.delete(host);
      if (this.done > 0 && this.done % 500 === 0) this.compact();
      this.pump();
    }
  }

  /** hostOrder 只增不减会拖慢调度，定期收一遍 */
  private compact(): void {
    this.hostOrder = this.hostOrder.filter((host) => (this.queues.get(host)?.length ?? 0) > 0);
    this.cursor = 0;
  }
}
