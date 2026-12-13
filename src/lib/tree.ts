import type { BookmarkTree, FolderNode } from './bookmarks';
import type { BookmarkItem, CheckResult, Verdict } from './types';

export type Filter = 'all' | 'unchecked' | Verdict;

export interface FolderRow {
  kind: 'folder';
  id: string;
  title: string;
  path: string;
  depth: number;
  /** 当前筛选条件下，这个子树里可见的书签数 */
  total: number;
  dead: number;
  suspect: number;
  collapsed: boolean;
  /** 子树里当前可见的书签 id，用于文件夹级勾选 */
  itemIds: string[];
}

export interface ItemRow {
  kind: 'item';
  item: BookmarkItem;
  depth: number;
}

export type TreeRow = FolderRow | ItemRow;

export interface BuildOptions {
  results: Map<string, CheckResult>;
  filter: Filter;
  query: string;
  collapsed: Set<string>;
}

interface Stats {
  dead: number;
  suspect: number;
  ids: string[];
}

function matcher(results: Map<string, CheckResult>, filter: Filter, keyword: string) {
  return (item: BookmarkItem): boolean => {
    if (filter !== 'all') {
      const verdict = results.get(item.id)?.verdict ?? 'unchecked';
      if (verdict !== filter) return false;
    }
    if (keyword) {
      return `${item.title}\n${item.url}`.toLowerCase().includes(keyword);
    }
    return true;
  };
}

/**
 * 把树按当前筛选条件摊成行。
 * 筛选或搜索只影响「哪些文件夹和书签出现」，不影响折叠状态：
 * 自动展开由调用方在切换筛选时清空 collapsed 来完成，用户手动折叠后保持折叠。
 */
export function buildRows(tree: BookmarkTree, options: BuildOptions): TreeRow[] {
  const keyword = options.query.trim().toLowerCase();
  const matches = matcher(options.results, options.filter, keyword);
  const statsCache = new Map<string, Stats>();

  const statsFor = (folder: FolderNode): Stats => {
    const cached = statsCache.get(folder.id);
    if (cached) return cached;

    const ids: string[] = [];
    let dead = 0;
    let suspect = 0;

    for (const item of folder.items) {
      if (!matches(item)) continue;
      ids.push(item.id);
      const verdict = options.results.get(item.id)?.verdict;
      if (verdict === 'dead') dead += 1;
      else if (verdict === 'suspect') suspect += 1;
    }

    for (const child of folder.children) {
      const sub = statsFor(child);
      for (const id of sub.ids) ids.push(id);
      dead += sub.dead;
      suspect += sub.suspect;
    }

    const stats: Stats = { dead, suspect, ids };
    statsCache.set(folder.id, stats);
    return stats;
  };

  const rows: TreeRow[] = [];

  const visit = (folder: FolderNode) => {
    const stats = statsFor(folder);
    if (stats.ids.length === 0) return;

    const collapsed = options.collapsed.has(folder.id);
    rows.push({
      kind: 'folder',
      id: folder.id,
      title: folder.title,
      path: folder.path,
      depth: folder.depth,
      total: stats.ids.length,
      dead: stats.dead,
      suspect: stats.suspect,
      collapsed,
      itemIds: stats.ids,
    });

    if (collapsed) return;

    for (const child of folder.children) visit(child);
    for (const item of folder.items) {
      if (matches(item)) rows.push({ kind: 'item', item, depth: folder.depth + 1 });
    }
  };

  for (const root of tree.roots) visit(root);

  return rows;
}

/** 当前筛选下所有可见书签的 id，供「全选」使用 */
export function visibleItemIds(rows: TreeRow[]): string[] {
  const ids: string[] = [];
  for (const row of rows) {
    if (row.kind === 'item') ids.push(row.item.id);
  }
  return ids;
}
