import { describe, expect, it } from 'vitest';
import type { BookmarkTree, FolderNode } from './bookmarks';
import { buildRows, visibleItemIds } from './tree';
import type { BookmarkItem, CheckResult, Verdict } from './types';

function item(id: string, title: string, path: string, parentId: string): BookmarkItem {
  return { id, title, url: `https://${id}.example.com/`, path, parentId, index: 0 };
}

function folder(
  id: string,
  title: string,
  path: string,
  depth: number,
  parentId: string | null,
): FolderNode {
  return { id, title, path, depth, parentId, children: [], items: [] };
}

function makeTree(): BookmarkTree {
  const root = folder('1', '书签栏', '书签栏', 0, null);
  const tech = folder('11', '技术', '书签栏 / 技术', 1, '1');
  const a = item('a', '正常页', '书签栏', '1');
  const b = item('b', '失效页', '书签栏', '1');
  const c = item('c', '失效子页', '书签栏 / 技术', '11');

  root.items.push(a, b);
  tech.items.push(c);
  root.children.push(tech);

  const byId = new Map<string, FolderNode>([
    [root.id, root],
    [tech.id, tech],
  ]);

  return { roots: [root], items: [a, b, c], byId };
}

function resultsOf(entries: Record<string, Verdict>): Map<string, CheckResult> {
  const map = new Map<string, CheckResult>();
  for (const [id, verdict] of Object.entries(entries)) {
    map.set(id, { id, verdict, reason: verdict, ms: 10, checkedAt: 0 });
  }
  return map;
}

describe('buildRows', () => {
  it('按树顺序摊平：文件夹在前，书签在后', () => {
    const rows = buildRows(makeTree(), {
      results: resultsOf({ a: 'ok', b: 'dead', c: 'dead' }),
      filter: 'all',
      query: '',
      collapsed: new Set(),
    });

    expect(
      rows.map((row) => (row.kind === 'folder' ? `F:${row.title}` : `I:${row.item.id}`)),
    ).toEqual(['F:书签栏', 'F:技术', 'I:c', 'I:a', 'I:b']);
  });

  it('文件夹统计整棵子树', () => {
    const rows = buildRows(makeTree(), {
      results: resultsOf({ a: 'ok', b: 'dead', c: 'dead' }),
      filter: 'all',
      query: '',
      collapsed: new Set(),
    });

    const root = rows[0];
    expect(root.kind).toBe('folder');
    if (root.kind !== 'folder') throw new Error('expected folder');
    expect(root.total).toBe(3);
    expect(root.dead).toBe(2);
    expect(root.itemIds).toEqual(['a', 'b', 'c']);
  });

  it('筛选时隐藏没有命中的文件夹，并自动展开', () => {
    const rows = buildRows(makeTree(), {
      results: resultsOf({ a: 'ok', b: 'dead', c: 'ok' }),
      filter: 'dead',
      query: '',
      collapsed: new Set(),
    });

    expect(
      rows.map((row) => (row.kind === 'folder' ? `F:${row.title}` : `I:${row.item.id}`)),
    ).toEqual(['F:书签栏', 'I:b']);
  });

  it('筛选时依然可以手动折叠', () => {
    const rows = buildRows(makeTree(), {
      results: resultsOf({ a: 'ok', b: 'dead', c: 'ok' }),
      filter: 'dead',
      query: '',
      collapsed: new Set(['1']),
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('folder');
    if (rows[0].kind !== 'folder') throw new Error('expected folder');
    expect(rows[0].collapsed).toBe(true);
    expect(rows[0].dead).toBe(1);
  });

  it('没有筛选时尊重折叠状态', () => {
    const rows = buildRows(makeTree(), {
      results: resultsOf({ a: 'ok', b: 'dead', c: 'dead' }),
      filter: 'all',
      query: '',
      collapsed: new Set(['1']),
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('folder');
    if (rows[0].kind !== 'folder') throw new Error('expected folder');
    expect(rows[0].collapsed).toBe(true);
  });

  it('搜索同时匹配标题和地址', () => {
    const rows = buildRows(makeTree(), {
      results: new Map(),
      filter: 'all',
      query: 'c.example',
      collapsed: new Set(),
    });

    expect(visibleItemIds(rows)).toEqual(['c']);
  });

  it('未检测筛选只留没有结果的项', () => {
    const rows = buildRows(makeTree(), {
      results: resultsOf({ a: 'ok' }),
      filter: 'unchecked',
      query: '',
      collapsed: new Set(),
    });

    expect(visibleItemIds(rows)).toEqual(['c', 'b']);
  });
});
