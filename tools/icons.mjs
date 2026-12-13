/**
 * 生成扩展图标与商店 logo：把 SVG 用 Chrome 渲染成 PNG，不依赖图形库。
 * 配色见 styles.css 的 --primary / --accent。
 * 用法：node tools/icons.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CHROME_PATH, launch, openPage, sleep } from './cdp.mjs';

const PINE = '#14524A';
const CORAL = '#E4572E';
const SAGE = '#7FA79B';
const CREAM = '#F6EDDD';

/** 书签主体：米白 + 底部苔绿尾，小尺寸也认得出 */
function ribbon({ width = 44 } = {}) {
  const left = (128 - width) / 2;
  return `
  <path d="M${left} 28h${width}v74L64 82 ${left} 102z" fill="${CREAM}"/>
  <path d="M${left} 74h${width}v28L64 82 ${left} 102z" fill="${SAGE}"/>`;
}

function checkMark(stroke, width) {
  return `<path d="M55 51l8 8 16-17" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="27" fill="${PINE}"/>${inner}
</svg>`;

function page(markup) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:transparent}
svg{display:block;width:100vw;height:100vh}
</style></head><body>${markup}</body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

const TARGETS = [
  // 16 只留书签本体：对勾缩到这个尺寸会糊
  { size: 16, markup: svg(ribbon()), out: 'public/icons/icon-16.png' },
  { size: 32, markup: svg(`${ribbon()}${checkMark(CORAL, 10)}`), out: 'public/icons/icon-32.png' },
  { size: 48, markup: svg(`${ribbon()}${checkMark(CORAL, 8)}`), out: 'public/icons/icon-48.png' },
  { size: 128, markup: svg(`${ribbon()}${checkMark(CORAL, 8)}`), out: 'public/icons/icon-128.png' },
  { size: 300, markup: svg(`${ribbon()}${checkMark(CORAL, 8)}`), out: 'store/logo-300.png' },
];

const browser = await launch({
  chromePath: CHROME_PATH,
  port: 9338,
  args: ['--headless=new', '--no-first-run', '--hide-scrollbars', 'about:blank'],
});

try {
  const pageHandle = await openPage(browser.cdp, 'about:blank', { width: 128, height: 128 });

  for (const target of TARGETS) {
    await browser.cdp.send(
      'Emulation.setDeviceMetricsOverride',
      { width: target.size, height: target.size, deviceScaleFactor: 1, mobile: false },
      pageHandle.sessionId,
    );
    await browser.cdp.send('Page.navigate', { url: page(target.markup) }, pageHandle.sessionId);
    await sleep(150);

    const shot = await browser.cdp.send(
      'Page.captureScreenshot',
      { format: 'png', omitBackground: true, captureBeyondViewport: false },
      pageHandle.sessionId,
    );

    await mkdir(path.dirname(target.out), { recursive: true });
    await writeFile(target.out, Buffer.from(shot.data, 'base64'));
    console.log(`${target.out}  ${target.size}×${target.size}`);
  }
} finally {
  await browser.close();
}
