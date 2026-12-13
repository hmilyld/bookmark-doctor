import { describe, expect, it, vi } from 'vitest';
import { loadBookmarks } from './bookmarks';

function installTree(tree: unknown) {
  const getTree = vi.fn(async () => tree);
  (globalThis as unknown as { chrome: unknown }).chrome = { bookmarks: { getTree } };
  return getTree;
}

describe('loadBookmarks', () => {
  it('建出文件夹层级并拼出路径', async () => {
    installTree([
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            parentId: '0',
            title: '书签栏',
            children: [
              {
                id: '11',
                parentId: '1',
                title: '技术',
                children: [
                  {
                    id: '111',
                    parentId: '11',
                    index: 0,
                    title: '示例',
                    url: 'https://example.com/',
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);

    const tree = await loadBookmarks();
    expect(tree.roots).toHaveLength(1);
    expect(tree.roots[0].title).toBe('书签栏');
    expect(tree.roots[0].depth).toBe(0);
    expect(tree.roots[0].children[0].title).toBe('技术');
    expect(tree.roots[0].children[0].depth).toBe(1);
    expect(tree.items).toHaveLength(1);
    expect(tree.items[0].path).toBe('书签栏 / 技术');
    expect(tree.byId.get('11')?.path).toBe('书签栏 / 技术');
  });

  it('整棵跳过备份文件夹', async () => {
    installTree([
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            parentId: '0',
            title: '书签栏',
            children: [
              {
                id: '11',
                parentId: '1',
                index: 0,
                title: '保留',
                url: 'https://keep.example.com/',
              },
            ],
          },
          {
            id: '2',
            parentId: '0',
            title: '其他书签',
            children: [
              {
                id: '21',
                parentId: '2',
                title: '失效书签备份',
                children: [
                  {
                    id: '211',
                    parentId: '21',
                    index: 0,
                    title: '旧链接',
                    url: 'https://old.example.com/',
                  },
                ],
              },
              {
                id: '22',
                parentId: '2',
                index: 1,
                title: '另一条',
                url: 'https://other.example.com/',
              },
            ],
          },
        ],
      },
    ]);

    const tree = await loadBookmarks();
    expect(tree.items.map((item) => item.url)).toEqual([
      'https://keep.example.com/',
      'https://other.example.com/',
    ]);
    expect(tree.roots.map((root) => root.title)).toEqual(['书签栏', '其他书签']);
  });

  it('没有标题的书签和文件夹用占位文案', async () => {
    installTree([
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            parentId: '0',
            title: '',
            children: [
              { id: '11', parentId: '1', index: 0, title: '', url: 'https://a.example.com/' },
            ],
          },
        ],
      },
    ]);

    const tree = await loadBookmarks();
    expect(tree.roots[0].title).toBe('(未命名文件夹)');
    expect(tree.items[0].title).toBe('(无标题)');
    expect(tree.items[0].path).toBe('(未命名文件夹)');
  });
});
