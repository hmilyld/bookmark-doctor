import type { ErrorKind, Preset, RuleSet, Verdict } from './types';

export const PRESET_RULES: Record<Preset, RuleSet> = {
  strict: {
    notFound: 'dead',
    auth: 'suspect',
    rateLimit: 'suspect',
    serverError: 'suspect',
    timeout: 'suspect',
    network: 'dead',
  },
  standard: {
    notFound: 'dead',
    auth: 'suspect',
    rateLimit: 'suspect',
    serverError: 'suspect',
    timeout: 'dead',
    network: 'dead',
  },
  loose: {
    notFound: 'dead',
    auth: 'dead',
    rateLimit: 'dead',
    serverError: 'dead',
    timeout: 'dead',
    network: 'dead',
  },
};

export const PRESET_LABELS: Record<Preset, { title: string; description: string }> = {
  strict: {
    title: '严格',
    description: '只有 404/410 和连接失败算失效，超时也只算可疑。',
  },
  standard: {
    title: '标准',
    description: '404/410、超时、连接失败算失效；401/403/429/5xx 只算可疑。',
  },
  loose: {
    title: '宽松',
    description: '连 401/403/429/5xx 也算失效，误删风险最高。',
  },
};

export interface VerdictInput {
  status?: number;
  errorKind?: ErrorKind;
  /** 最终地址跳到了另一个站点 */
  crossHostRedirect?: boolean;
}

export interface VerdictOutput {
  verdict: Verdict;
  reason: string;
}

export function classify(input: VerdictInput, rules: RuleSet): VerdictOutput {
  const { status, errorKind } = input;

  if (errorKind === 'offline') {
    return { verdict: 'skipped', reason: '浏览器离线，已跳过' };
  }
  if (errorKind === 'timeout') {
    return { verdict: rules.timeout, reason: '请求超时' };
  }
  if (errorKind === 'network') {
    return { verdict: rules.network, reason: '无法连接' };
  }

  if (status === undefined) {
    return { verdict: 'suspect', reason: '没有拿到状态码' };
  }

  if (status >= 200 && status < 300) {
    if (input.crossHostRedirect) {
      return { verdict: 'suspect', reason: '跳转到了其他站点' };
    }
    return { verdict: 'ok', reason: `HTTP ${status}` };
  }
  if (status === 404 || status === 410) {
    return { verdict: rules.notFound, reason: `HTTP ${status}，页面不存在` };
  }
  if (status === 401 || status === 403) {
    return { verdict: rules.auth, reason: `HTTP ${status}，需要登录或被拦截` };
  }
  if (status === 429) {
    return { verdict: rules.rateLimit, reason: 'HTTP 429，请求过于频繁' };
  }
  if (status >= 500) {
    return { verdict: rules.serverError, reason: `HTTP ${status}，服务端错误` };
  }
  if (status >= 300 && status < 400) {
    return { verdict: 'suspect', reason: `HTTP ${status}，重定向未跟随` };
  }
  return { verdict: 'suspect', reason: `HTTP ${status}` };
}
