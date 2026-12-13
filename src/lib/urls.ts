/** 只有 http/https 会被真的发请求，其余协议一律跳过 */
export function isCheckable(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return lower.startsWith('http://') || lower.startsWith('https://');
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/** 内网、本机、无点的主机名，默认不检测：服务没起会全变死链 */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host === '::1') return true;
  if (!host.includes('.') && !host.includes(':')) return true;
  if (/^127\./.test(host)) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  if (/^169\.254\./.test(host)) return true;
  return false;
}

/** 比较跳转前后是否同一站点，忽略 www. 前缀和大小写 */
export function isSameSite(a: string, b: string): boolean {
  const strip = (value: string) => value.replace(/^www\./, '');
  const left = strip(hostOf(a));
  const right = strip(hostOf(b));
  return left !== '' && left === right;
}
