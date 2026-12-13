/**
 * 打开一个页面、可选点一下按钮、等某个文字出现，然后截图。
 * 用法：node tools/shot.mjs <url> <out.png> [--click=文字] [--wait=文字] [--height=900]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CHROME_PATH, launch, openPage, sleep, waitFor } from './cdp.mjs';

const [url, out] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const flags = new Map(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith('--'))
    .map((arg) => {
      const [key, value] = arg.replace(/^--/, '').split('=');
      return [key, value ?? 'true'];
    }),
);

if (!url || !out) {
  console.error('用法: node tools/shot.mjs <url> <out.png> [--click=文字] [--wait=文字]');
  process.exit(1);
}

const width = Number(flags.get('width') ?? 1280);
const height = Number(flags.get('height') ?? 900);

const browser = await launch({
  chromePath: CHROME_PATH,
  port: 9336,
  args: ['--headless=new', '--no-first-run', '--hide-scrollbars', 'about:blank'],
});

try {
  const page = await openPage(browser.cdp, url, { width, height });

  if (flags.get('dark')) {
    await browser.cdp.send(
      'Emulation.setEmulatedMedia',
      { features: [{ name: 'prefers-color-scheme', value: 'dark' }] },
      page.sessionId,
    );
  }

  await sleep(600);

  const click = flags.get('click');
  if (click) {
    const result = await page.evaluate(
      `(() => {
        const button = [...document.querySelectorAll('button')].find((item) => item.textContent.includes(${JSON.stringify(click)}));
        if (!button) return 'not-found';
        button.click();
        return 'clicked';
      })()`,
    );
    if (result !== 'clicked') throw new Error(`找不到按钮：${click}`);
  }

  const wait = flags.get('wait');
  if (wait) {
    await waitFor(
      () => page.evaluate(`document.body.innerText.includes(${JSON.stringify(wait)})`),
      60000,
      300,
    );
    await sleep(500);
  }

  const script = flags.get('evalfile')
    ? await readFile(flags.get('evalfile'), 'utf8')
    : flags.get('eval');
  if (script) {
    const result = await page.evaluate(`(async () => { ${script} })()`, true);
    if (result !== undefined) console.log(`eval: ${JSON.stringify(result)}`);
    await sleep(500);
  }

  const shot = await browser.cdp.send(
    'Page.captureScreenshot',
    { format: 'png', captureBeyondViewport: Boolean(flags.get('full')) },
    page.sessionId,
  );
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, Buffer.from(shot.data, 'base64'));

  if (browser.cdp.consoleLines.length > 0) {
    console.log('控制台输出:');
    for (const line of browser.cdp.consoleLines.slice(0, 30)) console.log(`  ${line}`);
  }
  console.log(`截图: ${out}`);
} finally {
  await browser.close();
}
