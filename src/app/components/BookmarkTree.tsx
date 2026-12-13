import type { CSSProperties } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDuration } from '../../lib/format';
import type { FolderRow, ItemRow, TreeRow } from '../../lib/tree';
import type { CheckResult, Verdict } from '../../lib/types';
import { hostOf, isCheckable } from '../../lib/urls';
import Checkbox from './Checkbox';
import Favicon from './Favicon';
import { IconChevronRight, IconExternal } from './Icons';

const ROW_HEIGHT = 40;
const OVERSCAN = 8;

const BADGE_LABELS: Record<Verdict | 'unchecked', string> = {
  ok: '正常',
  dead: '失效',
  suspect: '可疑',
  skipped: '跳过',
  unchecked: '未检测',
};

interface Props {
  rows: TreeRow[];
  results: Map<string, CheckResult>;
  selected: Set<string>;
  allSelected: boolean;
  someSelected: boolean;
  resetKey: string;
  emptyText: string;
  onToggleItem: (id: string) => void;
  onToggleFolder: (row: FolderRow, checked: boolean) => void;
  onToggleAll: (checked: boolean) => void;
  onToggleCollapse: (id: string) => void;
}

export default function BookmarkTree({
  rows,
  results,
  selected,
  allSelected,
  someSelected,
  resetKey,
  emptyText,
  onToggleItem,
  onToggleFolder,
  onToggleAll,
  onToggleCollapse,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({ start: 0, end: 40 });

  const recompute = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const start = Math.max(0, Math.floor(element.scrollTop / ROW_HEIGHT) - OVERSCAN);
    const end = Math.min(
      rows.length,
      Math.ceil((element.scrollTop + element.clientHeight) / ROW_HEIGHT) + OVERSCAN,
    );
    setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, [rows.length]);

  useEffect(() => {
    recompute();
  }, [recompute]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => recompute());
    observer.observe(element);
    return () => observer.disconnect();
  }, [recompute]);

  // 换筛选条件或搜索时回到顶部；结果刷新导致行数变化时不动滚动位置
  const lastResetKey = useRef(resetKey);
  useEffect(() => {
    if (lastResetKey.current === resetKey) return;
    lastResetKey.current = resetKey;
    const element = scrollRef.current;
    if (element) element.scrollTop = 0;
    recompute();
  }, [resetKey, recompute]);

  const visible = rows.slice(range.start, range.end);
  // 行高由这里决定，CSS 通过 --row-height 消费，避免两边各写一个 40
  const canvasStyle = {
    height: rows.length * ROW_HEIGHT,
    '--row-height': `${ROW_HEIGHT}px`,
  } as CSSProperties;

  return (
    <div className="tree-area">
      <div className="tree-head">
        <div className="cell cell-check">
          <Checkbox
            checked={allSelected}
            indeterminate={someSelected}
            onChange={onToggleAll}
            label="全选当前筛选结果"
          />
        </div>
        <div className="cell cell-title">标题</div>
        <div className="cell cell-url">地址</div>
        <div className="cell cell-status">状态</div>
        <div className="cell cell-reason">说明</div>
        <div className="cell cell-ms">耗时</div>
      </div>

      <div className="tree-scroll" ref={scrollRef} onScroll={recompute}>
        {rows.length === 0 ? (
          <div className="tree-empty">{emptyText}</div>
        ) : (
          <div className="tree-canvas" style={canvasStyle}>
            {visible.map((row, index) => {
              const top = (range.start + index) * ROW_HEIGHT;
              if (row.kind === 'folder') {
                return (
                  <FolderRowView
                    key={`folder-${row.id}`}
                    row={row}
                    top={top}
                    selected={selected}
                    onToggleFolder={onToggleFolder}
                    onToggleCollapse={onToggleCollapse}
                  />
                );
              }
              return (
                <ItemRowView
                  key={row.item.id}
                  row={row}
                  top={top}
                  result={results.get(row.item.id)}
                  selected={selected.has(row.item.id)}
                  onToggle={onToggleItem}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface FolderRowProps {
  row: FolderRow;
  top: number;
  selected: Set<string>;
  onToggleFolder: (row: FolderRow, checked: boolean) => void;
  onToggleCollapse: (id: string) => void;
}

function FolderRowView({ row, top, selected, onToggleFolder, onToggleCollapse }: FolderRowProps) {
  let selectedCount = 0;
  for (const id of row.itemIds) if (selected.has(id)) selectedCount += 1;
  const allSelected = selectedCount > 0 && selectedCount === row.itemIds.length;
  const someSelected = selectedCount > 0 && !allSelected;

  return (
    <div className={`tree-row folder-row${row.collapsed ? ' is-collapsed' : ''}`} style={{ top }}>
      <div className="cell cell-check">
        <Checkbox
          checked={allSelected}
          indeterminate={someSelected}
          onChange={(checked) => onToggleFolder(row, checked)}
          label={`选择 ${row.title} 下的书签`}
        />
      </div>
      <div className="cell cell-title" style={{ paddingLeft: 8 + row.depth * 16 }}>
        <span className="leading">
          <button
            type="button"
            className={`twisty${row.collapsed ? '' : ' is-open'}`}
            onClick={() => onToggleCollapse(row.id)}
            aria-label={row.collapsed ? '展开' : '收起'}
            aria-expanded={!row.collapsed}
          >
            <IconChevronRight size={14} />
          </button>
        </span>
        <span className="folder-name" title={row.path}>
          {row.title}
        </span>
      </div>
      <div className="cell cell-url">
        <span className="folder-count">{row.total} 条</span>
      </div>
      <div className="cell cell-status">
        {row.dead > 0 ? <span className="flag flag-dead">{row.dead} 失效</span> : null}
        {row.suspect > 0 ? <span className="flag flag-suspect">{row.suspect} 可疑</span> : null}
      </div>
      <div className="cell cell-reason" />
      <div className="cell cell-ms" />
    </div>
  );
}

interface ItemRowProps {
  row: ItemRow;
  top: number;
  result?: CheckResult;
  selected: boolean;
  onToggle: (id: string) => void;
}

function ItemRowView({ row, top, result, selected, onToggle }: ItemRowProps) {
  const item = row.item;
  const kind: Verdict | 'unchecked' = result?.verdict ?? 'unchecked';
  // 只有 http(s) 才渲染成链接：javascript:、file: 之类点了没有意义，也不该给可点的入口
  const linkable = isCheckable(item.url);

  return (
    <div className={`tree-row item-row${selected ? ' is-selected' : ''}`} style={{ top }}>
      <div className="cell cell-check">
        <Checkbox
          checked={selected}
          onChange={() => onToggle(item.id)}
          label={`选择 ${item.title}`}
        />
      </div>
      <div className="cell cell-title" style={{ paddingLeft: 8 + row.depth * 16 }}>
        <span className="leading">
          <Favicon url={item.url} />
        </span>
        {linkable ? (
          <a href={item.url} target="_blank" rel="noreferrer noopener" title={item.title}>
            {item.title}
          </a>
        ) : (
          <span className="title-text" title={item.title}>
            {item.title}
          </span>
        )}
      </div>
      <div className="cell cell-url">
        <span className="mono" title={item.url}>
          {item.url}
        </span>
      </div>
      <div className="cell cell-status">
        <span className={`badge badge-${kind}`}>
          <span className="badge-dot" />
          {BADGE_LABELS[kind]}
          {result?.status ? <span className="badge-code">{result.status}</span> : null}
        </span>
      </div>
      <div className="cell cell-reason">
        <span title={result?.reason ?? ''}>{result?.reason ?? '—'}</span>
        {result?.finalUrl ? (
          <span className="hint">
            <IconExternal size={11} /> {hostOf(result.finalUrl)}
          </span>
        ) : null}
      </div>
      <div className="cell cell-ms">{result ? formatDuration(result.ms) : '—'}</div>
    </div>
  );
}
