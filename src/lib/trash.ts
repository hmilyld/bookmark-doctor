import { TRASH_FOLDER_NAME } from './constants';
import type { BookmarkItem } from './types';

const TRASH_KEY = 'trashBatches';
const MAX_BATCHES = 20;

export interface TrashItem {
  id: string;
  parentId: string;
  index: number;
  title: string;
  url: string;
}

export interface TrashBatch {
  batchId: string;
  createdAt: number;
  folderId: string;
  items: TrashItem[];
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function batchTitle(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}-${pad(date.getMinutes())}`;
}

/** 「其他书签」在默认书签树里是 id=2，取不到就退回第二棵子树 */
async function otherBookmarksId(): Promise<string> {
  const tree = await chrome.bookmarks.getTree();
  const children = tree[0]?.children ?? [];
  const byId = children.find((node) => node.id === '2');
  if (byId) return byId.id;
  if (children[1]) return children[1].id;
  if (children[0]) return children[0].id;
  throw new Error('找不到「其他书签」文件夹');
}

async function findOrCreateTrashRoot(): Promise<string> {
  const parentId = await otherBookmarksId();
  const children = await chrome.bookmarks.getChildren(parentId);
  const existing = children.find((node) => !node.url && node.title === TRASH_FOLDER_NAME);
  if (existing) return existing.id;
  const created = await chrome.bookmarks.create({ parentId, title: TRASH_FOLDER_NAME });
  return created.id;
}

export async function loadTrashBatches(): Promise<TrashBatch[]> {
  const data = await chrome.storage.local.get(TRASH_KEY);
  const batches = data[TRASH_KEY];
  return Array.isArray(batches) ? (batches as TrashBatch[]) : [];
}

async function writeTrashBatches(batches: TrashBatch[]): Promise<void> {
  await chrome.storage.local.set({ [TRASH_KEY]: batches.slice(0, MAX_BATCHES) });
}

/**
 * 把书签移进「其他书签 / 失效书签备份 / <批次>」，
 * 同时记下原来的父文件夹和位置，之后可以原样移回。
 * 调用方保证 items 非空；空数组直接返回，不创建批次文件夹。
 */
export async function moveToTrash(items: BookmarkItem[]): Promise<TrashBatch> {
  if (items.length === 0) {
    return { batchId: '', createdAt: Date.now(), folderId: '', items: [] };
  }

  const rootId = await findOrCreateTrashRoot();
  const folder = await chrome.bookmarks.create({ parentId: rootId, title: batchTitle(new Date()) });

  // 先把原位置全部读出来再动：同一个文件夹里前面的书签移走后，
  // 后面那些的 index 会跟着前移，还原顺序就错了
  const snapshots: TrashItem[] = [];
  for (const item of items) {
    try {
      const [node] = await chrome.bookmarks.get(item.id);
      if (!node) continue;
      snapshots.push({
        id: item.id,
        parentId: node.parentId ?? item.parentId,
        index: node.index ?? item.index,
        title: node.title,
        url: node.url ?? item.url,
      });
    } catch (err) {
      console.warn('读取待清理书签失败', item.url, err);
    }
  }

  const recorded: TrashItem[] = [];
  for (const snapshot of snapshots) {
    try {
      await chrome.bookmarks.move(snapshot.id, { parentId: folder.id });
      recorded.push(snapshot);
    } catch (err) {
      console.warn('移入备份失败', snapshot.url, err);
    }
  }

  const batch: TrashBatch = {
    batchId: crypto.randomUUID(),
    createdAt: Date.now(),
    folderId: folder.id,
    items: recorded,
  };
  const batches = await loadTrashBatches();
  batches.unshift(batch);
  await writeTrashBatches(batches);
  return batch;
}

/** 按记录的原位置移回去，返回成功条数 */
export async function restoreBatch(batch: TrashBatch): Promise<number> {
  const ordered = [...batch.items].sort((a, b) => a.index - b.index);
  let restored = 0;

  for (const item of ordered) {
    try {
      const parents = await chrome.bookmarks.get(item.parentId);
      if (parents.length === 0) continue;
      await chrome.bookmarks.move(item.id, { parentId: item.parentId, index: item.index });
      restored += 1;
    } catch (err) {
      console.warn('还原失败', item.url, err);
    }
  }

  try {
    const left = await chrome.bookmarks.getChildren(batch.folderId);
    if (left.length === 0) await chrome.bookmarks.remove(batch.folderId);
  } catch (err) {
    console.warn('清理备份文件夹失败', err);
  }

  const batches = (await loadTrashBatches()).filter((entry) => entry.batchId !== batch.batchId);
  await writeTrashBatches(batches);
  return restored;
}

/** 彻底删除：不进备份文件夹，删了就没了。返回真正删掉的 id */
export async function removePermanently(items: BookmarkItem[]): Promise<string[]> {
  const removed: string[] = [];
  for (const item of items) {
    try {
      await chrome.bookmarks.remove(item.id);
      removed.push(item.id);
    } catch (err) {
      console.warn('彻底删除失败', item.url, err);
    }
  }
  return removed;
}

/** 删除后留下的空文件夹，用户勾选才会动 */
export async function cleanupEmptyFolders(parentIds: string[]): Promise<number> {
  let removed = 0;
  for (const id of new Set(parentIds)) {
    try {
      const [node] = await chrome.bookmarks.get(id);
      if (!node?.parentId || node.parentId === '0') continue;
      const children = await chrome.bookmarks.getChildren(id);
      if (children.length === 0) {
        await chrome.bookmarks.remove(id);
        removed += 1;
      }
    } catch (err) {
      console.warn('清理空文件夹失败', id, err);
    }
  }
  return removed;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Netscape 书签格式，Chrome 书签管理器可以直接导入 */
export function buildBookmarkHtml(items: { title: string; url: string }[]): string {
  const now = Math.floor(Date.now() / 1000);
  const lines = items.map(
    (item) =>
      `    <DT><A HREF="${escapeHtml(item.url)}" ADD_DATE="${now}">${escapeHtml(item.title)}</A>`,
  );
  return [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
    ...lines,
    '</DL><p>',
    '',
  ].join('\n');
}

export function downloadHtml(filename: string, html: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
