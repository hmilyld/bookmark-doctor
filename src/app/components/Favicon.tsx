import { useState } from 'react';
import { hostOf } from '../../lib/urls';

const TILE_COLORS = [
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#0891b2',
  '#15803d',
  '#b45309',
  '#475569',
];

/** MV3 的本地图标缓存，不发网络请求 */
function faviconUrl(pageUrl: string, size: number): string {
  return chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(pageUrl)}&size=${size}`);
}

function letterOf(url: string): string {
  const host = hostOf(url).replace(/^www\./, '');
  return (host[0] ?? '?').toUpperCase();
}

function colorOf(url: string): string {
  let hash = 0;
  for (const char of url) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TILE_COLORS[hash % TILE_COLORS.length];
}

interface Props {
  url: string;
  size?: number;
}

export default function Favicon({ url, size = 16 }: Props) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        className="favicon favicon-fallback"
        style={{ width: size, height: size, background: colorOf(url), fontSize: size * 0.62 }}
        aria-hidden="true"
      >
        {letterOf(url)}
      </span>
    );
  }

  return (
    <img
      className="favicon"
      src={faviconUrl(url, 32)}
      width={size}
      height={size}
      alt=""
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
