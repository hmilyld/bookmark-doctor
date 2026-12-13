import { classify } from './classify';
import type { BookmarkItem, CheckResult, ErrorKind, RuleSet } from './types';
import { isSameSite } from './urls';

interface ProbeOutcome {
  status?: number;
  finalUrl?: string;
  errorKind?: ErrorKind;
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

/**
 * 只发一个 GET，拿到响应头就断开连接，不下载正文。
 * 不用 HEAD：不少服务器对 HEAD 支持不好，会误判成失效。
 */
async function probe(url: string, timeoutMs: number): Promise<ProbeOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      redirect: 'follow',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    const finalUrl = response.url || url;
    void response.body?.cancel().catch(() => undefined);
    return { status: response.status, finalUrl };
  } catch (err) {
    return { errorKind: isAbortError(err) ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkBookmark(
  item: BookmarkItem,
  rules: RuleSet,
  timeoutMs: number,
): Promise<CheckResult> {
  const started = performance.now();
  const outcome = await probe(item.url, timeoutMs);

  const crossHost = outcome.finalUrl ? !isSameSite(item.url, outcome.finalUrl) : false;
  const { verdict, reason } = classify(
    { status: outcome.status, errorKind: outcome.errorKind, crossHostRedirect: crossHost },
    rules,
  );

  const result: CheckResult = {
    id: item.id,
    verdict,
    reason,
    ms: Math.round(performance.now() - started),
    checkedAt: Date.now(),
  };
  if (outcome.status !== undefined) result.status = outcome.status;
  if (outcome.errorKind) result.errorKind = outcome.errorKind;
  if (crossHost && outcome.finalUrl) result.finalUrl = outcome.finalUrl;

  return result;
}
