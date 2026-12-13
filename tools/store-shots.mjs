/**
 * 生成商店截图（1280×800）：先在另一个终端起 pnpm dev，再运行这个脚本。
 * 用法：node tools/store-shots.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CHROME_PATH, launch, openPage, sleep, waitFor } from './cdp.mjs';

const URL = process.argv[2] ?? 'http://localhost:5180/dev.html';
const OUT = 'store/screenshots';

const browser = await launch({
  chromePath: CHROME_PATH,
  port: 9339,
  args: ['--headless=new', '--no-first-run', '--hide-scrollbars', 'about:blank'],
});

try {
  const page = await openPage(browser.cdp, URL, { width: 1280, height: 800 });
  const run = (expression) => page.evaluate(expression);

  const clickText = async (text) => {
    const result = await run(`(() => {
      const button = [...document.querySelectorAll('button')].find(
        (item) => item.textContent.includes(${JSON.stringify(text)}) && !item.disabled,
      );
      if (!button) return 'not-found';
      button.click();
      return 'ok';
    })()`);
    if (result !== 'ok') throw new Error(`找不到按钮：${text}`);
  };

  const shot = async (name) => {
    // 等 favicon 全部就绪，否则截图里会缺图标
    await waitFor(
      () =>
        run(`(() => {
          const pending = [...document.images].filter((image) => !image.complete);
          return pending.length === 0;
        })()`),
      10000,
      200,
    ).catch(() => undefined);
    await sleep(200);

    const result = await browser.cdp.send(
      'Page.captureScreenshot',
      { format: 'png', captureBeyondViewport: false },
      page.sessionId,
    );
    await mkdir(OUT, { recursive: true });
    await writeFile(path.join(OUT, `${name}.png`), Buffer.from(result.data, 'base64'));
    console.log(`${OUT}/${name}.png`);
  };

  // 1 总览：扫描完成后的全部书签
  await sleep(700);
  await clickText('开始检测');
  await waitFor(() => run("document.body.innerText.includes('重新检测')"), 60000, 300);
  await sleep(700);
  await shot('01-overview');

  // 2 只看失效
  await run(
    `[...document.querySelectorAll('.tab')].find((tab) => tab.textContent.startsWith('失效')).click()`,
  );
  await sleep(600);
  await shot('02-dead-links');

  // 3 设置抽屉
  await run(`document.querySelector('button[aria-label="检测设置"]').click()`);
  await sleep(600);
  await shot('03-settings');
  await run(`document.querySelector('button[aria-label="关闭设置"]').click()`);
  await sleep(400);

  // 4 删除弹窗（两种清理方式）
  await run(
    `[...document.querySelectorAll('.tab')].find((tab) => tab.textContent.startsWith('全部')).click()`,
  );
  await sleep(400);
  await run(
    `[...document.querySelectorAll('.item-row .checkbox')].slice(0, 3).forEach((box) => box.click())`,
  );
  await sleep(300);
  await clickText('删除');
  await sleep(500);
  await shot('04-delete-dialog');

  // 5 暗色总览：重新加载后结果还在（mock 把结果存在 localStorage）
  await browser.cdp.send('Page.reload', {}, page.sessionId);
  await waitFor(
    () =>
      run(
        "document.body.innerText.includes('重新检测') || document.body.innerText.includes('继续')",
      ),
    30000,
    300,
  );
  await browser.cdp.send(
    'Emulation.setEmulatedMedia',
    { features: [{ name: 'prefers-color-scheme', value: 'dark' }] },
    page.sessionId,
  );
  await sleep(800);
  await shot('05-dark');
} finally {
  await browser.close();
}
