/** 极简 CDP 客户端，够用来开页面、点按钮、截图，不依赖 puppeteer */
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 脚本默认用系统安装的 Chrome。可以用 CHROME_PATH 环境变量指向
 * Chrome for Testing、Chromium 或 Edge 的可执行文件。
 */
export const CHROME_PATH =
  process.env.CHROME_PATH ??
  (process.platform === 'win32'
    ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    : process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : '/usr/bin/google-chrome');

export async function waitFor(fn, timeoutMs = 20000, interval = 250) {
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

export class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.consoleLines = [];
  }

  ready() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (event) =>
        reject(new Error(`WebSocket 失败: ${event.message ?? ''}`)),
      );
      this.ws.addEventListener('message', (event) => {
        const message = JSON.parse(event.data);
        if (message.method === 'Runtime.consoleAPICalled') {
          const text = (message.params.args ?? [])
            .map((arg) => arg.value ?? arg.description ?? '')
            .join(' ');
          this.consoleLines.push(`[${message.params.type}] ${text}`);
        }
        if (message.method === 'Runtime.exceptionThrown') {
          this.consoleLines.push(
            `[exception] ${message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text}`,
          );
        }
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

export async function launch({ chromePath, port, args = [] }) {
  const profile = await mkdtemp(path.join(tmpdir(), 'bmk-'));
  const child = spawn(
    chromePath,
    [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, ...args],
    { stdio: 'ignore' },
  );

  const version = await waitFor(
    async () => {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      return response.ok ? response.json() : null;
    },
    30000,
    400,
  );

  const cdp = new Cdp(version.webSocketDebuggerUrl);
  await cdp.ready();

  return {
    cdp,
    async close() {
      try {
        cdp.close();
      } catch {
        // 关闭失败不影响结果
      }
      child.kill();
      await sleep(500);
      await rm(profile, { recursive: true, force: true }).catch(() => undefined);
    },
  };
}

export async function openPage(cdp, url, { width = 1280, height = 900 } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send(
    'Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: 1, mobile: false },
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
        `页面脚本报错: ${result.exceptionDetails.text} ${result.exceptionDetails.exception?.description ?? ''}`,
      );
    }
    return result.result?.value;
  };

  await cdp.send('Page.navigate', { url }, sessionId);
  await waitFor(() => evaluate("document.readyState === 'complete'"), 30000);

  return { sessionId, evaluate };
}
