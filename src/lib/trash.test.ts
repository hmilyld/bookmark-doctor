import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cleanupEmptyFolders,
  loadTrashBatches,
  moveToTrash,
  removePermanently,
  restoreBatch,
} from './trash';
import type { BookmarkItem } from './types';

interface FakeNode {
  id: string;
  parentId?: string;
  index?: number;
  title: string;
  url?: string;
  children?: FakeNode[];
}

/** 一个够用的 chrome.bookmarks 内存实现，只覆盖 trash.ts 用到的部分 */
function installChrome() {
  const root: FakeNode = { id: '0', title: '', children: [] };
  const bar: FakeNode = { id: '1', parentId: '0', title: '书签栏', children: [] };
  const other: FakeNode = { id: '2', parentId: '0', title: '其他书签', children: [] };
  root.children = [bar, other];

  const index = new Map<string, FakeNode>([
    [root.id, root],
    [bar.id, bar],
    [other.id, other],
  ]);
  let counter = 100;
  const store: Record<string, unknown> = {};

  const reindex = (parent: FakeNode) => {
    (parent.children ?? []).forEach((child, position) => {
      child.index = position;
      child.parentId = parent.id;
    });
  };

  const track = (node: FakeNode) => {
    index.set(node.id, node);
    for (const child of node.children ?? []) track(child);
  };

  const bookmarks = {
    getTree: async () => [root],
    get: async (id: string) => {
      const node = index.get(id);
      if (!node) throw new Error(`not found: ${id}`);
      return [node];
    },
    getChildren: async (id: string) => {
      const node = index.get(id);
      if (!node) throw new Error(`not found: ${id}`);
      return node.children ?? [];
    },
    create: async ({
      parentId,
      title,
      url,
    }: {
      parentId: string;
      title?: string;
      url?: string;
    }) => {
      const parent = index.get(parentId);
      if (!parent) throw new Error(`no parent: ${parentId}`);
      counter += 1;
      const node: FakeNode = {
        id: String(counter),
        parentId,
        title: title ?? '',
        url,
        children: url ? undefined : [],
      };
      parent.children = parent.children ?? [];
      parent.children.push(node);
      track(node);
      reindex(parent);
      return node;
    },
    move: async (id: string, details: { parentId: string; index?: number }) => {
      const node = index.get(id);
      if (!node) throw new Error(`not found: ${id}`);
      const previous = node.parentId ? index.get(node.parentId) : undefined;
      if (previous?.children) {
        previous.children = previous.children.filter((child) => child.id !== id);
        reindex(previous);
      }
      const next = index.get(details.parentId);
      if (!next) throw new Error(`no parent: ${details.parentId}`);
      next.children = next.children ?? [];
      const position =
        details.index === undefined
          ? next.children.length
          : Math.min(details.index, next.children.length);
      next.children.splice(position, 0, node);
      reindex(next);
      return node;
    },
    remove: async (id: string) => {
      const node = index.get(id);
      if (!node) throw new Error(`not found: ${id}`);
      const parent = node.parentId ? index.get(node.parentId) : undefined;
      if (parent?.children) {
        parent.children = parent.children.filter((child) => child.id !== id);
        reindex(parent);
      }
      index.delete(id);
    },
  };

  (globalThis as unknown as { chrome: unknown }).chrome = {
    bookmarks,
    storage: {
      local: {
        get: async (key: string) => ({ [key]: store[key] }),
        set: async (items: Record<string, unknown>) => {
          Object.assign(store, items);
        },
        remove: async (key: string) => {
          delete store[key];
        },
      },
    },
  };

  return { bookmarks, other, index };
}

function bookmark(id: string, parentId: string, index: number, title: string): BookmarkItem {
  return {
    id,
    title,
    url: `https://${title.toLowerCase()}.example/`,
    path: '其他书签 / 工作',
    parentId,
    index,
  };
}

let ctx: ReturnType<typeof installChrome>;

beforeEach(() => {
  ctx = installChrome();
});

afterEach(() => {
  delete (globalThis as unknown as { chrome?: unknown }).chrome;
});

describe('moveToTrash', () => {
  it('移进批次文件夹，并记下原来的父目录和位置', async () => {
    const folder = await ctx.bookmarks.create({ parentId: '2', title: '工作' });
    const a = await ctx.bookmarks.create({
      parentId: folder.id,
      title: 'A',
      url: 'https://a.example/',
    });
    const b = await ctx.bookmarks.create({
      parentId: folder.id,
      title: 'B',
      url: 'https://b.example/',
    });

    const batch = await moveToTrash([
      bookmark(a.id, folder.id, 0, 'A'),
      bookmark(b.id, folder.id, 1, 'B'),
    ]);

    expect(batch.items).toEqual([
      { id: a.id, parentId: folder.id, index: 0, title: 'A', url: 'https://a.example/' },
      { id: b.id, parentId: folder.id, index: 1, title: 'B', url: 'https://b.example/' },
    ]);
    expect((await ctx.bookmarks.getChildren(folder.id)).map((node) => node.id)).toEqual([]);
    expect((await ctx.bookmarks.getChildren(batch.folderId)).map((node) => node.id)).toEqual([
      a.id,
      b.id,
    ]);
    expect(await loadTrashBatches()).toHaveLength(1);
  });

  it('空数组不创建批次文件夹', async () => {
    const before = (await ctx.bookmarks.getChildren('2')).length;

    const batch = await moveToTrash([]);

    expect(batch.items).toHaveLength(0);
    expect((await ctx.bookmarks.getChildren('2')).length).toBe(before);
    expect(await loadTrashBatches()).toHaveLength(0);
  });
});

describe('restoreBatch', () => {
  it('按原位置还原，并清掉批次文件夹和记录', async () => {
    const folder = await ctx.bookmarks.create({ parentId: '2', title: '工作' });
    const a = await ctx.bookmarks.create({
      parentId: folder.id,
      title: 'A',
      url: 'https://a.example/',
    });
    const b = await ctx.bookmarks.create({
      parentId: folder.id,
      title: 'B',
      url: 'https://b.example/',
    });
    const batch = await moveToTrash([
      bookmark(a.id, folder.id, 0, 'A'),
      bookmark(b.id, folder.id, 1, 'B'),
    ]);

    const restored = await restoreBatch(batch);

    expect(restored).toBe(2);
    expect((await ctx.bookmarks.getChildren(folder.id)).map((node) => node.id)).toEqual([
      a.id,
      b.id,
    ]);
    await expect(ctx.bookmarks.get(batch.folderId)).rejects.toThrow();
    expect(await loadTrashBatches()).toHaveLength(0);
  });

  it('原文件夹已经不在了就跳过这一条', async () => {
    const folder = await ctx.bookmarks.create({ parentId: '2', title: '工作' });
    const a = await ctx.bookmarks.create({
      parentId: folder.id,
      title: 'A',
      url: 'https://a.example/',
    });
    const batch = await moveToTrash([bookmark(a.id, folder.id, 0, 'A')]);

    await ctx.bookmarks.remove(folder.id);
    const restored = await restoreBatch(batch);

    expect(restored).toBe(0);
  });
});

describe('removePermanently', () => {
  it('删掉存在的书签，跳过失败的', async () => {
    const a = await ctx.bookmarks.create({ parentId: '2', title: 'A', url: 'https://a.example/' });

    const removed = await removePermanently([
      bookmark(a.id, '2', 0, 'A'),
      bookmark('missing', '2', 1, 'B'),
    ]);

    expect(removed).toEqual([a.id]);
    await expect(ctx.bookmarks.get(a.id)).rejects.toThrow();
  });
});

describe('cleanupEmptyFolders', () => {
  it('只删空的、非根目录的文件夹', async () => {
    const empty = await ctx.bookmarks.create({ parentId: '2', title: '空文件夹' });
    const used = await ctx.bookmarks.create({ parentId: '2', title: '有内容' });
    await ctx.bookmarks.create({ parentId: used.id, title: 'A', url: 'https://a.example/' });

    const removed = await cleanupEmptyFolders([empty.id, used.id, '2', '0']);

    expect(removed).toBe(1);
    await expect(ctx.bookmarks.get(empty.id)).rejects.toThrow();
    await expect(ctx.bookmarks.get(used.id)).resolves.toBeDefined();
    await expect(ctx.bookmarks.get('2')).resolves.toBeDefined();
  });
});
