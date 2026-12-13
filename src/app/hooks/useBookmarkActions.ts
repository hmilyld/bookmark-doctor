import { useCallback, useState } from 'react';
import { type BookmarkTree, loadBookmarks } from '../../lib/bookmarks';
import {
  buildBookmarkHtml,
  cleanupEmptyFolders,
  downloadHtml,
  loadTrashBatches,
  moveToTrash,
  removePermanently,
  restoreBatch,
  type TrashBatch,
} from '../../lib/trash';
import type { BookmarkItem, DeleteMode } from '../../lib/types';

interface Options {
  /** 当前选中的书签，删除操作的作用范围 */
  selectedItems: BookmarkItem[];
  showToast: (message: string) => void;
  onTreeChanged: (tree: BookmarkTree) => void;
  onResultsRemoved: (ids: string[]) => void;
  onSelectionCleared: () => void;
}

/** 导出、删除（备份或彻底删除）、撤销上一次清理 */
export function useBookmarkActions({
  selectedItems,
  showToast,
  onTreeChanged,
  onResultsRemoved,
  onSelectionCleared,
}: Options) {
  const [trashBatches, setTrashBatches] = useState<TrashBatch[]>([]);

  const exportItems = useCallback(
    (items: BookmarkItem[]) => {
      if (items.length === 0) return;
      const stamp = new Date().toISOString().slice(0, 10);
      downloadHtml(
        `书签-${stamp}.html`,
        buildBookmarkHtml(items.map((item) => ({ title: item.title, url: item.url }))),
      );
      showToast(`已导出 ${items.length} 条书签`);
    },
    [showToast],
  );

  const remove = useCallback(
    async (mode: DeleteMode, options: { cleanEmpty: boolean; exportHtml: boolean }) => {
      if (selectedItems.length === 0) return;

      try {
        if (options.exportHtml) {
          const stamp = new Date().toISOString().slice(0, 10);
          downloadHtml(
            `已删除书签-${stamp}.html`,
            buildBookmarkHtml(selectedItems.map((item) => ({ title: item.title, url: item.url }))),
          );
        }

        let removedIds: string[];
        if (mode === 'trash') {
          const batch = await moveToTrash(selectedItems);
          removedIds = batch.items.map((item) => item.id);
        } else {
          removedIds = await removePermanently(selectedItems);
        }

        onResultsRemoved(removedIds);
        onSelectionCleared();

        let removedFolders = 0;
        if (options.cleanEmpty) {
          removedFolders = await cleanupEmptyFolders(selectedItems.map((item) => item.parentId));
        }

        onTreeChanged(await loadBookmarks());
        if (mode === 'trash') setTrashBatches(await loadTrashBatches());

        const suffix = removedFolders > 0 ? `，清理空文件夹 ${removedFolders} 个` : '';
        showToast(
          mode === 'trash'
            ? `已移入备份 ${removedIds.length} 条${suffix}`
            : `已彻底删除 ${removedIds.length} 条${suffix}`,
        );
      } catch (err) {
        console.error('删除失败', err);
        showToast('操作失败，详情见控制台');
      }
    },
    [onResultsRemoved, onSelectionCleared, onTreeChanged, selectedItems, showToast],
  );

  const restore = useCallback(async () => {
    const latest = trashBatches[0];
    if (!latest) return;
    try {
      const restored = await restoreBatch(latest);
      onTreeChanged(await loadBookmarks());
      setTrashBatches(await loadTrashBatches());
      showToast(`已还原 ${restored} 条书签`);
    } catch (err) {
      console.error('还原失败', err);
      showToast('还原失败，详情见控制台');
    }
  }, [onTreeChanged, showToast, trashBatches]);

  return { trashBatches, setTrashBatches, exportItems, remove, restore };
}
