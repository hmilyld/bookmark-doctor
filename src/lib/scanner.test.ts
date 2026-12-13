import { describe, expect, it, vi } from 'vitest';
import { Scanner } from './scanner';
import { DEFAULT_SETTINGS } from './settings';
import type { BookmarkItem, CheckResult, Settings } from './types';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function item(id: string, host: string): BookmarkItem {
  return { id, title: id, url: `https://${host}/page`, path: '书签栏', parentId: '1', index: 0 };
}

function result(id: string): CheckResult {
  return { id, verdict: 'ok', reason: 'HTTP 200', ms: 1, checkedAt: 0 };
}

function settings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

/** 启动扫描并等到 onIdle，收集结果 */
async function run(
  items: BookmarkItem[],
  options: {
    concurrency?: number;
    check: (entry: BookmarkItem) => Promise<CheckResult>;
  },
): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  await new Promise<void>((resolve) => {
    const scanner = new Scanner(
      settings({ concurrency: options.concurrency ?? 6 }),
      { onResult: (entry) => results.push(entry), onIdle: resolve },
      options.check,
    );
    scanner.start(items);
  });
  return results;
}

describe('Scanner', () => {
  it('同一域名同时只跑一个请求', async () => {
    const items = [
      item('a1', 'same.example'),
      item('a2', 'same.example'),
      item('a3', 'same.example'),
    ];
    const perHost = new Map<string, number>();
    let maxPerHost = 0;

    const results = await run(items, {
      concurrency: 4,
      check: async (entry) => {
        const host = new URL(entry.url).host;
        const next = (perHost.get(host) ?? 0) + 1;
        perHost.set(host, next);
        maxPerHost = Math.max(maxPerHost, next);
        await sleep(5);
        perHost.set(host, (perHost.get(host) ?? 1) - 1);
        return result(entry.id);
      },
    });

    expect(maxPerHost).toBe(1);
    expect(results).toHaveLength(3);
  });

  it('全局并发不超过配置值', async () => {
    const items = Array.from({ length: 12 }, (_, index) =>
      item(`b${index}`, `host${index}.example`),
    );
    let inFlight = 0;
    let maxInFlight = 0;

    const results = await run(items, {
      concurrency: 3,
      check: async (entry) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await sleep(5);
        inFlight -= 1;
        return result(entry.id);
      },
    });

    expect(maxInFlight).toBeLessThanOrEqual(3);
    expect(results).toHaveLength(12);
  });

  it('暂停后不再派发，继续后跑完', async () => {
    const items = [item('c1', 'p1.example'), item('c2', 'p2.example')];
    const results: CheckResult[] = [];

    let finish: () => void = () => undefined;
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });

    const scanner = new Scanner(
      settings({ concurrency: 2 }),
      { onResult: (entry) => results.push(entry), onIdle: () => finish() },
      async (entry) => result(entry.id),
    );

    scanner.pause();
    scanner.start(items);
    await sleep(20);
    expect(results).toHaveLength(0);

    scanner.resume();
    await finished;
    expect(results).toHaveLength(2);
  });

  it('单条检测抛错时记一条可疑，队列继续', async () => {
    const items = [item('d1', 'e1.example'), item('d2', 'e2.example')];

    const results = await run(items, {
      concurrency: 1,
      check: async (entry) => {
        if (entry.id === 'd1') throw new Error('boom');
        return result(entry.id);
      },
    });

    expect(results).toHaveLength(2);
    expect(results.find((entry) => entry.id === 'd1')?.verdict).toBe('suspect');
    expect(results.some((entry) => entry.id === 'd2')).toBe(true);
  });

  it('空列表直接触发 idle', () => {
    const onIdle = vi.fn();
    const scanner = new Scanner(settings(), { onResult: () => undefined, onIdle }, async () =>
      result('x'),
    );

    scanner.start([]);

    expect(onIdle).toHaveBeenCalledTimes(1);
    expect(scanner.total).toBe(0);
  });
});
