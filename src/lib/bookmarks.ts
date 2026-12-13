import { TRASH_FOLDER_NAME } from './constants';
import type { BookmarkItem } from './types';

const UNTITLED_BOOKMARK = '(无标题)';
const UNTITLED_FOLDER = '(未命名文件夹)';

export interface FolderNode {
  id: string;
  title: string;
  /** 从根开始的完整路径，例如「书签栏 / 技术 / 前端」 */
  path: string;
  /** 0 是「书签栏」「其他书签」这一层 */
  depth: number;
  parentId: string | null;
  children: FolderNode[];
  /** 直接挂在这个文件夹下的书签 */
  items: BookmarkItem[];
}

export interface BookmarkTree {
  roots: FolderNode[];
  /** 按树顺序拍平的所有书签 */
  items: BookmarkItem[];
  byId: Map<string, FolderNode>;
}

/**
 * 读取整棵书签树。
 * 备份文件夹整棵跳过：里面的书签是我们自己移进去的，不该再参与体检。
 */
export async function loadBookmarks(): Promise<BookmarkTree> {
  const raw = await chrome.bookmarks.getTree();
  const roots: FolderNode[] = [];
  const items: BookmarkItem[] = [];
  const byId = new Map<string, FolderNode>();

  const walk = (node: chrome.bookmarks.BookmarkTreeNode, parent: FolderNode | null) => {
    const title = node.title || UNTITLED_FOLDER;
    const folder: FolderNode = {
      id: node.id,
      title,
      path: parent ? `${parent.path} / ${title}` : title,
      depth: parent ? parent.depth + 1 : 0,
      parentId: parent?.id ?? null,
      children: [],
      items: [],
    };

    byId.set(folder.id, folder);
    if (parent) parent.children.push(folder);
    else roots.push(folder);

    for (const child of node.children ?? []) {
      if (child.url) {
        const item: BookmarkItem = {
          id: child.id,
          title: child.title || UNTITLED_BOOKMARK,
          url: child.url,
          path: folder.path,
          parentId: folder.id,
          index: child.index ?? 0,
        };
        folder.items.push(item);
        items.push(item);
        continue;
      }
      if (child.title === TRASH_FOLDER_NAME) continue;
      walk(child, folder);
    }
  };

  for (const root of raw) {
    for (const child of root.children ?? []) {
      if (child.url || child.title === TRASH_FOLDER_NAME) continue;
      walk(child, null);
    }
  }

  return { roots, items, byId };
}
