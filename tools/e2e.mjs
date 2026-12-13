/**
 * 冒烟测试：在 dev.html（chrome.* 已模拟）里跑完整流程。
 * 用法：node tools/e2e.mjs [url]
 */
import { CHROME_PATH, launch, openPage, sleep, waitFor } from './cdp.mjs';

const URL = process.argv[2] ?? 'http://localhost:5180/dev.html';

const failures = [];
function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ✓ ${name}`);
  } else {
    console.log(`  ✗ ${name} ${detail}`);
    failures.push(name);
  }
}

const browser = await launch({
  chromePath: CHROME_PATH,
  port: 9337,
  args: ['--headless=new', '--no-first-run', '--hide-scrollbars', 'about:blank'],
});

try {
  const page = await openPage(browser.cdp, URL, { width: 1280, height: 900 });
  const run = (expression, awaitPromise = false) => page.evaluate(expression, awaitPromise);

  const clickText = async (text) => {
    const result = await run(
      `(() => {
        const button = [...document.querySelectorAll('button')].find((item) => item.textContent.includes(${JSON.stringify(text)}) && !item.disabled);
        if (!button) return 'not-found';
        button.click();
        return 'ok';
      })()`,
    );
    if (result !== 'ok') throw new Error(`找不到可点击的按钮：${text}`);
  };

  const stats = () =>
    run(`(() => {
      const count = (label) => {
        const tab = [...document.querySelectorAll('.tab')].find((item) => item.textContent.startsWith(label));
        return tab ? Number(tab.querySelector('.tab-count')?.textContent ?? 0) : 0;
      };
      return {
        total: count('全部'),
        dead: count('失效'),
        suspect: count('可疑'),
        ok: count('正常'),
        banner: document.body.innerText.includes('上次清理')
      };
    })()`);

  await sleep(800);
  const before = await stats();
  check('初始读取到书签', before.total > 0, `total=${before.total}`);

  console.log('扫描');
  await clickText('开始检测');
  await waitFor(() => run("document.body.innerText.includes('重新检测')"), 60000, 300);
  await sleep(400);

  const scanned = await stats();
  check(
    '全部书签都出了结果',
    scanned.dead + scanned.suspect + scanned.ok > 0,
    JSON.stringify(scanned),
  );
  check('存在失效项', scanned.dead > 0, `dead=${scanned.dead}`);
  check('存在可疑项', scanned.suspect > 0, `suspect=${scanned.suspect}`);
  check('存在正常项', scanned.ok > 0, `ok=${scanned.ok}`);

  const treeState = await run(`(() => ({
    folders: document.querySelectorAll('.folder-row').length,
    items: document.querySelectorAll('.item-row').length,
    favicons: document.querySelectorAll('.item-row .favicon').length
  }))()`);
  check('渲染出文件夹行', treeState.folders > 0, JSON.stringify(treeState));
  check('书签行带 favicon', treeState.favicons > 0, JSON.stringify(treeState));

  const indent = await run(`(() => {
    const folder = [...document.querySelectorAll('.folder-name')].find((node) => node.textContent === '前端');
    const link = [...document.querySelectorAll('.item-row .cell-title a')].find((node) => node.textContent.includes('React'));
    if (!folder || !link) return null;
    return { folder: Math.round(folder.getBoundingClientRect().left), item: Math.round(link.getBoundingClientRect().left) };
  })()`);
  check(
    '子项标题比父文件夹名更靠右',
    Boolean(indent) && indent.item > indent.folder,
    JSON.stringify(indent),
  );

  console.log('跳过项');
  await run(
    `[...document.querySelectorAll('.tab')].find((tab) => tab.textContent.startsWith('跳过')).click()`,
  );
  await sleep(300);
  const skippedState = await run(`(() => ({
    jsLinks: document.querySelectorAll('.item-row .cell-title a[href^="javascript:"]').length,
    textTitles: document.querySelectorAll('.item-row .cell-title .title-text').length
  }))()`);
  check(
    'javascript: 书签渲染为文本而不是链接',
    skippedState.jsLinks === 0 && skippedState.textTitles > 0,
    JSON.stringify(skippedState),
  );

  await run(
    `[...document.querySelectorAll('.tab')].find((tab) => tab.textContent.startsWith('全部')).click()`,
  );
  await sleep(300);

  console.log('筛选失效');
  await run(
    `[...document.querySelectorAll('.tab')].find((tab) => tab.textContent.startsWith('失效')).click()`,
  );
  await sleep(400);
  const filterState = await run(`(() => {
    const badges = [...document.querySelectorAll('.item-row .badge')].map((badge) => badge.textContent.trim());
    return { rendered: badges.length, allDead: badges.every((text) => text.startsWith('失效')) };
  })()`);
  check(
    '失效筛选只剩失效项',
    filterState.rendered > 0 && filterState.allDead,
    JSON.stringify(filterState),
  );

  await clickText('收起');
  await sleep(300);
  const collapsedState = await run(`(() => ({
    items: document.querySelectorAll('.item-row').length,
    folders: document.querySelectorAll('.folder-row').length
  }))()`);
  check(
    '筛选视图里可以折叠',
    collapsedState.items === 0 && collapsedState.folders > 0,
    JSON.stringify(collapsedState),
  );

  await clickText('展开');
  await sleep(300);
  const expandedItems = await run(`document.querySelectorAll('.item-row').length`);
  check('折叠后可以再展开', expandedItems > 0, `items=${expandedItems}`);

  console.log('移入备份');
  await run(`document.querySelector('.tree-head .checkbox').click()`);
  await sleep(400);
  const toDelete = await run(`(() => {
    const match = document.body.innerText.match(/已选 (\\d+) 条/);
    return match ? Number(match[1]) : 0;
  })()`);
  check('全选当前筛选结果', toDelete === scanned.dead, `已选 ${toDelete}，失效 ${scanned.dead}`);

  await clickText('删除');
  await sleep(400);
  const dialogOpen = await run('Boolean(document.querySelector(\'[role="dialog"]\'))');
  check('确认弹窗打开', dialogOpen);

  const trapped = await run(`(() => {
    const dialog = document.querySelector('.dialog');
    if (!dialog) return null;
    const items = [...dialog.querySelectorAll('button, input, a[href], select')];
    if (items.length === 0) return null;
    const last = items[items.length - 1];
    last.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    return { wrapped: document.activeElement === items[0], count: items.length };
  })()`);
  check('弹窗里 Tab 会被困在弹窗内', Boolean(trapped?.wrapped), JSON.stringify(trapped));

  await run(`(() => {
    const box = [...document.querySelectorAll('.dialog .check-row input')][0];
    if (box && box.checked) box.click();
    return 'ok';
  })()`);
  await clickText('移入备份（');
  await waitFor(() => run("document.body.innerText.includes('已移入备份')"), 15000, 200);
  await sleep(400);

  const afterDelete = await stats();
  check(
    '总数减少',
    afterDelete.total === scanned.total - toDelete,
    `${scanned.total} -> ${afterDelete.total}，删除 ${toDelete}`,
  );
  check('出现撤销入口', afterDelete.banner === true);

  console.log('刷新页面（模拟重开面板）');
  await browser.cdp.send('Page.reload', {}, page.sessionId);
  await waitFor(() => run("document.readyState === 'complete'"), 20000);
  await sleep(1500);

  const afterReload = await stats();
  const unchecked = await run(`(() => {
    const tab = [...document.querySelectorAll('.tab')].find((item) => item.textContent.startsWith('未检测'));
    return tab ? Number(tab.querySelector('.tab-count')?.textContent ?? 0) : 0;
  })()`);
  check('刷新后备份项不再出现', unchecked === 0, `未检测=${unchecked}`);
  check(
    '刷新后总数保持一致',
    afterReload.total === afterDelete.total,
    `${afterDelete.total} -> ${afterReload.total}`,
  );

  console.log('撤销');
  await clickText('撤销');
  await waitFor(() => run("document.body.innerText.includes('已还原')"), 15000, 200);
  await sleep(600);

  const afterRestore = await stats();
  check(
    '书签全部还原',
    afterRestore.total === scanned.total,
    `${afterDelete.total} -> ${afterRestore.total}`,
  );
  check('撤销入口消失', afterRestore.banner === false);

  const leftover = await run(
    `(async () => {
      const root = await chrome.bookmarks.get('2');
      const children = root[0].children ?? [];
      const trash = children.find((node) => node.title === '失效书签备份');
      if (!trash) return { exists: false };
      const batches = trash.children ?? [];
      return { exists: true, batches: batches.length, items: batches.reduce((sum, batch) => sum + (batch.children?.length ?? 0), 0) };
    })()`,
    true,
  );
  check('备份文件夹已清空', !leftover.exists || leftover.items === 0, JSON.stringify(leftover));

  console.log('彻底删除');
  await run(
    `[...document.querySelectorAll('.tab')].find((tab) => tab.textContent.startsWith('全部')).click()`,
  );
  await sleep(300);
  await run(`document.querySelector('.tree-head .checkbox').click()`);
  await sleep(400);

  const beforePermanent = await stats();
  const toRemove = await run(`(() => {
    const match = document.body.innerText.match(/已选 (\\d+) 条/);
    return match ? Number(match[1]) : 0;
  })()`);
  check('全选用于彻底删除', toRemove > 0, `已选 ${toRemove}`);

  await clickText('删除');
  await sleep(400);
  await run(`(() => {
    const box = [...document.querySelectorAll('.dialog .check-row input')][0];
    if (box && box.checked) box.click();
    return 'ok';
  })()`);
  await run(
    `[...document.querySelectorAll('.dialog-actions button')].find((button) => button.textContent.includes('彻底删除')).click()`,
  );
  await sleep(300);
  check('彻底删除要求二次确认', await run("Boolean(document.querySelector('.warn-box'))"));

  await run(
    `[...document.querySelectorAll('.dialog-actions button')].find((button) => button.textContent.includes('确认彻底删除')).click()`,
  );
  await waitFor(() => run("document.body.innerText.includes('已彻底删除')"), 15000, 200);
  await sleep(500);

  const afterPermanent = await stats();
  check(
    '彻底删除后总数减少',
    afterPermanent.total === beforePermanent.total - toRemove,
    `${beforePermanent.total} -> ${afterPermanent.total}`,
  );
  check('彻底删除不产生撤销入口', afterPermanent.banner === false);

  if (browser.cdp.consoleLines.some((line) => line.startsWith('[error]'))) {
    console.log('页面错误:');
    for (const line of browser.cdp.consoleLines.filter((item) => item.startsWith('[error]'))) {
      console.log(`  ${line}`);
    }
    failures.push('页面有 console.error');
  }
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.log(`\n失败 ${failures.length} 项：${failures.join('、')}`);
  process.exitCode = 1;
} else {
  console.log('\n全部通过');
}
