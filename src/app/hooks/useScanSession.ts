import { useCallback, useEffect, useRef, useState } from 'react';
import { type BookmarkTree, loadBookmarks } from '../../lib/bookmarks';
import { Scanner } from '../../lib/scanner';
import { saveScan } from '../../lib/store';
import type { BookmarkItem, CheckResult, ScanState, Settings } from '../../lib/types';
import { hostOf, isCheckable, isPrivateHost } from '../../lib/urls';

export type ScanPhase = 'idle' | 'running' | 'paused' | 'done';

type ScanMode = 'all' | 'missing' | 'failed';

interface Options {
  /** 首次加载完成前不允许开扫 */
  ready: boolean;
  settings: Settings;
  showToast: (message: string) => void;
  onTreeLoaded: (tree: BookmarkTree) => void;
}

/**
 * 扫描会话：结果表、进度、暂停/继续，以及每 200ms 合并结果、每 1.5s 落盘。
 * 调度器本身（Scanner）只在 startScan 里创建，暂停后 resume 复用同一个实例。
 */
export function useScanSession({ ready, settings, showToast, onTreeLoaded }: Options) {
  const [results, setResults] = useState<Map<string, CheckResult>>(new Map());
  const [phase, setPhase] = useState<ScanPhase>('idle');
  const [run, setRun] = useState({ done: 0, total: 0 });
  const [finishedAt, setFinishedAt] = useState<number | null>(null);

  const resultsRef = useRef<Map<string, CheckResult>>(new Map());
  const pendingRef = useRef<CheckResult[]>([]);
  const runDoneRef = useRef(0);
  const dirtyRef = useRef(false);
  const startedAtRef = useRef(0);
  const scannerRef = useRef<Scanner | null>(null);

  const persist = useCallback((state: ScanState['state'], total: number, finished?: number) => {
    const payload: ScanState = {
      startedAt: startedAtRef.current || Date.now(),
      total,
      state,
      results: Object.fromEntries(resultsRef.current),
    };
    if (finished) payload.finishedAt = finished;
    saveScan(payload).catch((err) => console.warn('保存扫描结果失败', err));
  }, []);

  // 把扫描结果分批并进状态，避免每条都触发一次渲染
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (pendingRef.current.length === 0) return;
      const batch = pendingRef.current.splice(0, pendingRef.current.length);
      const next = new Map(resultsRef.current);
      for (const result of batch) next.set(result.id, result);
      resultsRef.current = next;
      setResults(next);
      setRun((prev) => ({ done: runDoneRef.current, total: prev.total }));
      dirtyRef.current = true;
    }, 200);
    return () => window.clearInterval(timer);
  }, []);

  // 定期落盘，页面被关掉最多丢 1.5 秒的结果
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!dirtyRef.current) return;
      dirtyRef.current = false;
      persist(
        phase === 'done' ? 'done' : phase === 'running' ? 'running' : 'paused',
        run.total,
        finishedAt ?? undefined,
      );
    }, 1500);
    return () => window.clearInterval(timer);
  }, [persist, phase, run.total, finishedAt]);

  const startScan = useCallback(
    async (mode: ScanMode) => {
      if (!ready) return;

      let loaded: BookmarkTree;
      try {
        loaded = await loadBookmarks();
      } catch (err) {
        console.error('读取书签失败', err);
        showToast('读取书签失败，详情见控制台');
        return;
      }
      onTreeLoaded(loaded);

      let targets: BookmarkItem[];
      if (mode === 'all') {
        targets = loaded.items;
      } else if (mode === 'failed') {
        targets = loaded.items.filter(
          (item) => resultsRef.current.get(item.id)?.verdict === 'dead',
        );
      } else {
        targets = loaded.items.filter((item) => !resultsRef.current.has(item.id));
      }

      if (targets.length === 0) {
        showToast(mode === 'failed' ? '没有失效书签需要重测' : '没有需要检测的书签');
        return;
      }

      scannerRef.current?.stop();
      scannerRef.current = null;

      const skipped: CheckResult[] = [];
      const checkable: BookmarkItem[] = [];
      for (const item of targets) {
        if (!isCheckable(item.url)) {
          skipped.push({
            id: item.id,
            verdict: 'skipped',
            reason: '非 http/https 地址',
            ms: 0,
            checkedAt: Date.now(),
          });
        } else if (settings.skipPrivate && isPrivateHost(hostOf(item.url))) {
          skipped.push({
            id: item.id,
            verdict: 'skipped',
            reason: '内网地址，按设置跳过',
            ms: 0,
            checkedAt: Date.now(),
          });
        } else {
          checkable.push(item);
        }
      }

      if (mode === 'all') {
        resultsRef.current = new Map();
        setResults(new Map());
        pendingRef.current = [];
      }

      if (skipped.length > 0) {
        const next = new Map(resultsRef.current);
        for (const result of skipped) next.set(result.id, result);
        resultsRef.current = next;
        setResults(next);
      }

      startedAtRef.current = Date.now();
      runDoneRef.current = skipped.length;
      setFinishedAt(null);
      setRun({ done: skipped.length, total: targets.length });
      setPhase('running');
      dirtyRef.current = true;

      const scanner = new Scanner(settings, {
        onResult: (result) => {
          pendingRef.current.push(result);
          runDoneRef.current += 1;
        },
        onIdle: () => {
          const rest = pendingRef.current.splice(0, pendingRef.current.length);
          if (rest.length > 0) {
            const next = new Map(resultsRef.current);
            for (const result of rest) next.set(result.id, result);
            resultsRef.current = next;
            setResults(next);
          }
          scannerRef.current = null;
          const finished = Date.now();
          setRun({ done: runDoneRef.current, total: targets.length });
          setFinishedAt(finished);
          setPhase('done');
          persist('done', targets.length, finished);
        },
      });

      scannerRef.current = scanner;
      scanner.start(checkable);
    },
    [onTreeLoaded, persist, ready, settings, showToast],
  );

  const pause = useCallback(() => {
    scannerRef.current?.pause();
    setPhase('paused');
  }, []);

  const resume = useCallback(() => {
    if (scannerRef.current) {
      scannerRef.current.resume();
      setPhase('running');
      return;
    }
    void startScan('missing');
  }, [startScan]);

  /** 删除书签后把它们的结果也去掉，避免下次被算进「已检测」 */
  const dropResults = useCallback((ids: string[]) => {
    const next = new Map(resultsRef.current);
    for (const id of ids) next.delete(id);
    resultsRef.current = next;
    setResults(next);
    dirtyRef.current = true;
  }, []);

  /** 首次加载时把上次的结果灌进来，只保留书签树里还存在的 id */
  const hydrate = useCallback((scan: ScanState | null, alive: Set<string>) => {
    const map = new Map<string, CheckResult>();
    if (scan) {
      for (const [id, result] of Object.entries(scan.results)) {
        if (alive.has(id)) map.set(id, result);
      }
    }
    resultsRef.current = map;
    setResults(map);
    setRun({ done: map.size, total: scan?.total ?? alive.size });
    startedAtRef.current = scan?.startedAt ?? 0;
    if (scan) {
      setPhase(scan.state === 'done' ? 'done' : 'paused');
      if (scan.finishedAt) setFinishedAt(scan.finishedAt);
    }
  }, []);

  return { results, phase, run, finishedAt, startScan, pause, resume, dropResults, hydrate };
}
