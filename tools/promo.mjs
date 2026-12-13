/**
 * 生成商店宣传图（440×280）：和图标同一套配色。
 * 用法：node tools/promo.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CHROME_PATH, launch, openPage, sleep } from './cdp.mjs';

const PINE = '#14524A';
const CORAL = '#E4572E';
const SAGE = '#7FA79B';
const CREAM = '#F6EDDD';

const WIDTH = 440;
const HEIGHT = 280;

const mark = `<svg viewBox="0 0 128 128" width="120" height="120" aria-hidden="true">
  <path d="M42 22h44v80L64 86 42 108z" fill="${CREAM}"/>
  <path d="M42 72h44v30L64 86 42 108z" fill="${SAGE}"/>
  <path d="M53 48l9 9 18-19" fill="none" stroke="${CORAL}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:${WIDTH}px;height:${HEIGHT}px;overflow:hidden;background:${PINE}}
.tile{position:relative;display:flex;align-items:center;gap:26px;height:100%;padding:0 34px;box-sizing:border-box;overflow:hidden}
.mark{flex:none;display:block;position:relative;z-index:1}
.copy{display:flex;flex-direction:column;gap:9px;position:relative;z-index:1}
.title{font:700 40px/1.08 "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:${CREAM};letter-spacing:-.015em}
.rule{width:52px;height:3px;border-radius:2px;background:${CORAL}}
.sub{font:400 15.5px/1.55 "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#A6C6BC}
.wm{position:absolute;right:-54px;bottom:-38px;width:250px;height:250px;opacity:.07;transform:rotate(-8deg)}
</style></head><body>
<div class="tile">
  <svg class="wm" viewBox="0 0 128 128" aria-hidden="true">
    <path d="M42 22h44v80L64 86 42 108z" fill="${CREAM}"/>
  </svg>
  <div class="mark">${mark}</div>
  <div class="copy">
    <div class="title">书签体检</div>
    <div class="rule"></div>
    <div class="sub">找出打不开的书签<br>清理前先备份，可一键还原</div>
  </div>
</div>
</body></html>`;

const browser = await launch({
  chromePath: CHROME_PATH,
  port: 9340,
  args: ['--headless=new', '--no-first-run', '--hide-scrollbars', 'about:blank'],
});

try {
  const page = await openPage(browser.cdp, 'about:blank', { width: WIDTH, height: HEIGHT });
  await browser.cdp.send(
    'Page.navigate',
    { url: `data:text/html;charset=utf-8,${encodeURIComponent(html)}` },
    page.sessionId,
  );
  await sleep(250);

  const shot = await browser.cdp.send(
    'Page.captureScreenshot',
    { format: 'png', captureBeyondViewport: false },
    page.sessionId,
  );

  await mkdir('store', { recursive: true });
  await writeFile(path.join('store', 'promo-440x280.png'), Buffer.from(shot.data, 'base64'));
  console.log(`store/promo-440x280.png  ${WIDTH}×${HEIGHT}`);
} finally {
  await browser.close();
}
