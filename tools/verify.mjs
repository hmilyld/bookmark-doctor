/**
 * 用真实 Chrome 加载 dist 里的扩展，跑一遍检测并截图。
 * 用法：node tools/verify.mjs [截图输出路径]
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CHROME_PATH } from './cdp.mjs';

const EXT_DIR = path.resolve('dist');
const PORT = 9333;
const SHOT = process.argv[2] ?? path.join(process.env.TEMP ?? '.', 'bookmark-doctor.png');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(fn, timeoutMs = 20000, interval = 250) {
  const started = Date.now();
  let lastError;
  while (Date.now() - started < timeoutMs) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await sleep(interval);
  }
  throw new Error(`等待超时${lastError ? `: ${lastError.message}` : ''}`);
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
  }

  ready() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (event) =>
        reject(new Error(`WebSocket 失败: ${event.message ?? ''}`)),
      );
      this.ws.addEventListener('message', (event) => {
        const message = JSON.parse(event.data);
        if (message.id && this.pending.has(message.id)) {
          const { resolve: ok, reject: fail } = this.pending.get(message.id);
          this.pending.delete(message.id);
          if (message.error) fail(new Error(JSON.stringify(message.error)));
          else ok(message.result);
        }
      });
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  close() {
    this.ws.close();
  }
}

/** 未打包扩展的 id 由绝对路径推导，和 Chrome 的算法一致 */
function extensionIdFromPath(dir) {
  const digest = createHash('sha256').update(dir, 'utf8').digest('hex').slice(0, 32);
  return [...digest].map((char) => String.fromCharCode(97 + parseInt(char, 16))).join('');
}

const profile = await mkdtemp(path.join(tmpdir(), 'bookmark-doctor-'));
const child = spawn(
  CHROME_PATH,
  [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    `--load-extension=${EXT_DIR}`,
    `--disable-extensions-except=${EXT_DIR}`,
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-search-engine-choice-screen',
    '--window-size=1280,900',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

let cdp;
try {
  const version = await waitFor(
    async () => {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      return response.ok ? response.json() : null;
    },
    30000,
    400,
  );

  cdp = new Cdp(version.webSocketDebuggerUrl);
  await cdp.ready();

  const { targetInfos } = await cdp.send('Target.getTargets');
  const worker = targetInfos.find(
    (target) => target.type === 'service_worker' && target.url.startsWith('chrome-extension://'),
  );
  const extId = worker ? new URL(worker.url).host : extensionIdFromPath(EXT_DIR);

  console.log(`扩展 id: ${extId}${worker ? '（来自 service worker）' : '（由路径推导）'}`);

  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send(
    'Emulation.setDeviceMetricsOverride',
    { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
    sessionId,
  );

  const evaluate = async (expression, awaitPromise = false) => {
    const result = await cdp.send(
      'Runtime.evaluate',
      { expression, awaitPromise, returnByValue: true, userGesture: true },
      sessionId,
    );
    if (result.exceptionDetails) {
      throw new Error(
        `页面脚本报错: ${result.exceptionDetails.text} ${JSON.stringify(result.exceptionDetails.exception?.description ?? '')}`,
      );
    }
    return result.result?.value;
  };

  await cdp.send('Page.navigate', { url: `chrome-extension://${extId}/app.html` }, sessionId);
  await waitFor(() => evaluate("document.readyState === 'complete'"), 20000);
  await sleep(800);

  const diagnostics = await evaluate(
    `({ href: location.href, title: document.title, hasChrome: typeof chrome, hasBookmarks: typeof chrome?.bookmarks, rootHtml: document.getElementById('root')?.innerHTML.slice(0, 120) ?? '' })`,
  );
  console.log('页面状态:', JSON.stringify(diagnostics));

  if (diagnostics.href.startsWith('chrome-error:')) {
    throw new Error(
      `扩展没有加载成功（id=${extId}）。Chrome 137 起正式版不再支持 --load-extension，` +
        '请把 CHROME_PATH 指向 Chrome for Testing 或 Chromium 再运行这个脚本。',
    );
  }

  const seeded = await evaluate(
    `(async () => {
      const folder = await chrome.bookmarks.create({ parentId: '2', title: '技术资料' });
      const nested = await chrome.bookmarks.create({ parentId: folder.id, title: '前端' });
      const items = [
        { title: '正常页面', url: 'https://example.com/', parentId: nested.id },
        { title: '404 页面', url: 'https://httpbingo.org/status/404', parentId: nested.id },
        { title: '403 页面', url: 'https://httpbingo.org/status/403', parentId: folder.id },
        { title: '500 页面', url: 'https://httpbingo.org/status/500', parentId: folder.id },
        { title: '不存在的域名', url: 'https://nonexistent-xyz-12345.invalid/', parentId: folder.id },
        { title: '书签脚本', url: 'javascript:alert(1)', parentId: folder.id },
        { title: '本机服务', url: 'http://localhost:9999/', parentId: folder.id }
      ];
      for (const item of items) await chrome.bookmarks.create(item);
      return items.length;
    })()`,
    true,
  );
  console.log(`已写入测试书签 ${seeded} 条`);

  await cdp.send('Page.reload', {}, sessionId);
  await sleep(1200);

  const clicked = await evaluate(
    `(() => {
      const button = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('开始检测'));
      if (!button) return 'no-button';
      button.click();
      return 'clicked';
    })()`,
  );
  if (clicked !== 'clicked') throw new Error(`找不到开始检测按钮: ${clicked}`);

  await waitFor(
    () =>
      evaluate(
        "document.body.innerText.includes('重新检测') || document.body.innerText.includes('继续')",
      ),
    120000,
    500,
  );
  await sleep(600);

  const summary = await evaluate(
    `(() => {
      const pick = (selector) => document.querySelector(selector)?.textContent?.trim() ?? '';
      const rows = [...document.querySelectorAll('.grid tbody tr')].map((row) => {
        const cells = [...row.querySelectorAll('td')].map((cell) => cell.textContent.trim());
        return { title: cells[1], url: cells[2], status: cells[4], reason: cells[5] };
      });
      return {
        stats: {
          total: pick('.stat:nth-child(1) .stat-value'),
          dead: pick('.stat-dead .stat-value'),
          suspect: pick('.stat-suspect .stat-value'),
          ok: pick('.stat-ok .stat-value'),
          skipped: pick('.stat-muted .stat-value')
        },
        rows
      };
    })()`,
  );

  console.log('统计:', JSON.stringify(summary.stats));
  for (const row of summary.rows) {
    console.log(`  ${row.title} | ${row.status} | ${row.reason}`);
  }

  const shot = await cdp.send(
    'Page.captureScreenshot',
    { format: 'png', captureBeyondViewport: false },
    sessionId,
  );
  await mkdir(path.dirname(SHOT), { recursive: true });
  await writeFile(SHOT, Buffer.from(shot.data, 'base64'));
  console.log(`截图: ${SHOT}`);
} finally {
  try {
    cdp?.close();
  } catch {
    // 关闭失败不影响结果
  }
  child.kill();
  await sleep(500);
  await rm(profile, { recursive: true, force: true }).catch(() => undefined);
}
