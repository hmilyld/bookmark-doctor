import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type BookmarkTree as BookmarkTreeModel, loadBookmarks } from '../lib/bookmarks';
import { formatDateTime } from '../lib/format';
import { DEFAULT_SETTINGS } from '../lib/settings';
import { loadScan, loadSettings, saveSettings } from '../lib/store';
import { loadTrashBatches } from '../lib/trash';
import { buildRows, type Filter, type FolderRow, visibleItemIds } from '../lib/tree';
import type { BookmarkItem, DeleteMode, Settings, Verdict } from '../lib/types';
import BookmarkTree from './components/BookmarkTree';
import ConfirmDialog from './components/ConfirmDialog';
import {
  IconBookmark,
  IconDownload,
  IconPause,
  IconPlay,
  IconRefresh,
  IconSearch,
  IconSettings,
  IconTrash,
  IconUndo,
  IconX,
} from './components/Icons';
import SettingsDrawer from './components/SettingsDrawer';
import Toast from './components/Toast';
import { useBookmarkActions } from './hooks/useBookmarkActions';
import { useScanSession } from './hooks/useScanSession';
import { useSelection } from './hooks/useSelection';

const EMPTY_ITEMS: BookmarkItem[] = [];

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'dead', label: '失效' },
  { value: 'suspect', label: '可疑' },
  { value: 'ok', label: '正常' },
  { value: 'skipped', label: '跳过' },
  { value: 'unchecked', label: '未检测' },
];

const EMPTY_COUNTS: Record<Verdict | 'unchecked', number> = {
  ok: 0,
  dead: 0,
  suspect: 0,
  skipped: 0,
  unchecked: 0,
};

export default function App() {
  const [ready, setReady] = useState(false);
  const [tree, setTree] = useState<BookmarkTreeModel | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const toastTimer = useRef<number | null>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const {
    results,
    phase,
    run,
    finishedAt,
    startScan,
    pause: pauseScan,
    resume: resumeScan,
    dropResults,
    hydrate,
  } = useScanSession({ ready, settings, showToast, onTreeLoaded: setTree });

  const items = tree?.items ?? EMPTY_ITEMS;

  const counts = useMemo(() => {
    const tally: Record<Verdict | 'unchecked', number> = { ...EMPTY_COUNTS };
    for (const item of items) {
      const verdict = results.get(item.id)?.verdict ?? 'unchecked';
      tally[verdict] += 1;
    }
    return tally;
  }, [items, results]);

  const rows = useMemo(
    () => (tree ? buildRows(tree, { results, filter, query, collapsed }) : []),
    [tree, results, filter, query, collapsed],
  );

  const visibleIds = useMemo(() => visibleItemIds(rows), [rows]);
  const visibleIdSet = useMemo(() => new Set(visibleIds), [visibleIds]);
  const visibleItems = useMemo(
    () => items.filter((item) => visibleIdSet.has(item.id)),
    [items, visibleIdSet],
  );

  const {
    selected,
    toggle: toggleSelect,
    apply: applySelection,
    clear: clearSelection,
    allSelected,
    someSelected,
  } = useSelection(visibleIds);

  const selectedItems = useMemo(
    () => items.filter((item) => selected.has(item.id)),
    [items, selected],
  );

  const { trashBatches, setTrashBatches, exportItems, remove, restore } = useBookmarkActions({
    selectedItems,
    showToast,
    onTreeChanged: setTree,
    onResultsRemoved: dropResults,
    onSelectionCleared: clearSelection,
  });

  // 首次加载：设置、上次结果、书签树、备份批次
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey 只是「重试」的触发器，不参与计算
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [loadedSettings, scan, loadedTree, batches] = await Promise.all([
          loadSettings(),
          loadScan(),
          loadBookmarks(),
          loadTrashBatches(),
        ]);
        if (cancelled) return;

        setSettings(loadedSettings);
        setTree(loadedTree);
        setTrashBatches(batches);
        hydrate(scan, new Set(loadedTree.items.map((item) => item.id)));
        setLoadError(null);
      } catch (err) {
        if (cancelled) return;
        console.error('读取书签失败', err);
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrate, reloadKey, setTrashBatches]);

  // 换筛选或搜索时自动展开一次；之后用户手动折叠的保持折叠
  const lastFilterKey = useRef(`${filter}|${query}`);
  useEffect(() => {
    const key = `${filter}|${query}`;
    if (lastFilterKey.current === key) return;
    lastFilterKey.current = key;
    setCollapsed(new Set());
  }, [filter, query]);

  const handleToggleAll = useCallback(
    (checked: boolean) => applySelection(visibleIds, checked),
    [applySelection, visibleIds],
  );

  const handleToggleFolder = useCallback(
    (row: FolderRow, checked: boolean) => applySelection(row.itemIds, checked),
    [applySelection],
  );

  const handleToggleCollapse = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleCollapseAll = useCallback(() => {
    if (!tree) return;
    setCollapsed((prev) => (prev.size > 0 ? new Set() : new Set(tree.byId.keys())));
  }, [tree]);

  const handleExport = useCallback(() => {
    exportItems(visibleItems);
  }, [exportItems, visibleItems]);

  const handleDelete = useCallback(
    (mode: DeleteMode, options: { cleanEmpty: boolean; exportHtml: boolean }) => {
      setConfirmOpen(false);
      void remove(mode, options);
    },
    [remove],
  );

  const cancelDelete = useCallback(() => {
    setConfirmOpen(false);
    deleteButtonRef.current?.focus();
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    settingsButtonRef.current?.focus();
  }, []);

  const handleRestore = useCallback(() => {
    void restore();
  }, [restore]);

  const handleSettingsChange = useCallback((next: Settings) => {
    setSettings(next);
    saveSettings(next).catch((err) => console.warn('保存设置失败', err));
  }, []);

  const primaryAction = (() => {
    if (phase === 'running') {
      return (
        <button type="button" className="btn primary" onClick={pauseScan}>
          <IconPause /> 暂停
        </button>
      );
    }
    if (phase === 'paused') {
      return (
        <button type="button" className="btn primary" onClick={resumeScan}>
          <IconPlay /> 继续
        </button>
      );
    }
    if (phase === 'done') {
      return (
        <button type="button" className="btn primary" onClick={() => void startScan('all')}>
          <IconRefresh /> 重新检测
        </button>
      );
    }
    return (
      <button
        type="button"
        className="btn primary"
        onClick={() => void startScan('all')}
        disabled={!ready}
      >
        <IconPlay /> 开始检测
      </button>
    );
  })();

  const progressPercent = run.total > 0 ? Math.round((run.done / run.total) * 100) : 0;
  const showProgress = phase === 'running' || (phase === 'paused' && run.total > 0);
  const resetKey = `${filter}|${query}`;

  const emptyText = (() => {
    if (filter !== 'all' || query.trim()) return '没有符合条件的书签。';
    if (results.size === 0) return '还没有检测结果，点右上角「开始检测」。';
    return '没有书签。';
  })();

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <IconBookmark size={16} />
          </span>
          <h1>书签体检</h1>
          <span className="brand-meta">
            {!ready
              ? '正在读取书签…'
              : `${items.length} 条书签 · 已检测 ${results.size} 条${
                  finishedAt ? ` · ${formatDateTime(finishedAt)}` : ''
                }`}
          </span>
        </div>
        <div className="topbar-actions">
          {phase === 'done' && counts.dead > 0 ? (
            <button type="button" className="btn ghost" onClick={() => void startScan('failed')}>
              <IconRefresh /> 重测失效
            </button>
          ) : null}
          <button
            type="button"
            className="icon-btn"
            ref={settingsButtonRef}
            onClick={() => setDrawerOpen(true)}
            aria-label="检测设置"
            title="检测设置"
          >
            <IconSettings size={16} />
          </button>
          {primaryAction}
        </div>
      </header>

      {showProgress ? (
        <div className="progress-row">
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
          >
            <span style={{ width: `${progressPercent}%` }} />
          </div>
          <span className="muted small">
            {run.done} / {run.total}
          </span>
        </div>
      ) : null}

      {trashBatches.length > 0 ? (
        <div className="banner">
          <IconUndo size={15} />
          <span>
            上次清理了 {trashBatches[0].items.length} 条（
            {formatDateTime(trashBatches[0].createdAt)}）， 还放在备份文件夹里。
          </span>
          <button type="button" className="btn ghost sm" onClick={handleRestore}>
            撤销
          </button>
        </div>
      ) : null}

      <div className="toolbar">
        <nav className="tabs" aria-label="结果筛选">
          {FILTERS.map((entry) => {
            const count = entry.value === 'all' ? items.length : counts[entry.value];
            if (entry.value === 'unchecked' && count === 0 && filter !== 'unchecked') return null;
            const signal = count > 0 && entry.value !== 'all';
            return (
              <button
                key={entry.value}
                type="button"
                className={`tab tab-${entry.value}${filter === entry.value ? ' is-active' : ''}`}
                aria-pressed={filter === entry.value}
                onClick={() => setFilter(entry.value)}
              >
                {entry.label}
                <span className={`tab-count${signal ? ' is-signal' : ''}`}>{count}</span>
              </button>
            );
          })}
        </nav>

        <span className="spacer" />

        <div className="search">
          <IconSearch size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索标题或地址"
            aria-label="搜索书签"
          />
          {query ? (
            <button
              type="button"
              className="search-clear"
              onClick={() => setQuery('')}
              aria-label="清空搜索"
            >
              <IconX size={13} />
            </button>
          ) : null}
        </div>

        {selected.size > 0 ? (
          <span className="selection">
            已选 {selected.size} 条
            <button type="button" className="link-btn" onClick={clearSelection}>
              取消
            </button>
          </span>
        ) : null}

        <button type="button" className="btn ghost" onClick={toggleCollapseAll} disabled={!tree}>
          {collapsed.size > 0 ? '展开' : '收起'}
        </button>
        <button
          type="button"
          className="btn ghost"
          onClick={handleExport}
          disabled={visibleItems.length === 0}
        >
          <IconDownload size={14} /> 导出
        </button>
        <button
          type="button"
          className="btn danger"
          ref={deleteButtonRef}
          onClick={() => setConfirmOpen(true)}
          disabled={selected.size === 0}
        >
          <IconTrash size={14} /> 删除
        </button>
      </div>

      {!ready ? (
        <div className="placeholder">正在读取书签…</div>
      ) : loadError ? (
        <div className="placeholder error-state">
          <p>读取书签失败：{loadError}</p>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setReady(false);
              setLoadError(null);
              setReloadKey((key) => key + 1);
            }}
          >
            重试
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="placeholder">还没有书签，先去收藏几个页面吧。</div>
      ) : (
        <BookmarkTree
          rows={rows}
          results={results}
          selected={selected}
          allSelected={allSelected}
          someSelected={someSelected}
          resetKey={resetKey}
          emptyText={emptyText}
          onToggleItem={toggleSelect}
          onToggleFolder={handleToggleFolder}
          onToggleAll={handleToggleAll}
          onToggleCollapse={handleToggleCollapse}
        />
      )}

      <SettingsDrawer
        open={drawerOpen}
        settings={settings}
        onChange={handleSettingsChange}
        onClose={closeDrawer}
      />

      {confirmOpen ? (
        <ConfirmDialog items={selectedItems} onCancel={cancelDelete} onConfirm={handleDelete} />
      ) : null}

      {toast ? <Toast message={toast} /> : null}
    </div>
  );
}
