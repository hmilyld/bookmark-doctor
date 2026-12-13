import { useEffect, useRef, useState } from 'react';
import type { BookmarkItem, DeleteMode } from '../../lib/types';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { IconAlert } from './Icons';

interface Props {
  items: BookmarkItem[];
  onCancel: () => void;
  onConfirm: (mode: DeleteMode, options: { cleanEmpty: boolean; exportHtml: boolean }) => void;
}

export default function ConfirmDialog({ items, onCancel, onConfirm }: Props) {
  const [cleanEmpty, setCleanEmpty] = useState(false);
  const [exportHtml, setExportHtml] = useState(true);
  const [permanent, setPermanent] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCancelRef = useRef(onCancel);

  useFocusTrap(dialogRef, true);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  // 只在挂载时聚焦一次；父组件重渲染不会把焦点从用户手里抢走
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancelRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 进入彻底删除这一步时，把焦点放在「返回」上，避免顺手回车
  useEffect(() => {
    if (permanent) backRef.current?.focus();
  }, [permanent]);

  const count = items.length;
  const sample = items.slice(0, 6);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 遮罩层只处理鼠标点击关闭，键盘关闭由 Esc 负责
    <div
      className="overlay"
      onMouseDown={(event) => event.target === event.currentTarget && onCancel()}
    >
      <div
        className="dialog"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
      >
        <div className="dialog-head">
          <span className="dialog-icon">
            <IconAlert size={18} />
          </span>
          <div>
            <h2 id="confirm-title">删除 {count} 条书签</h2>
            <p className="muted">
              {permanent ? '这一步之后没有后悔药。' : '默认先放进备份文件夹，随时可以还原。'}
            </p>
          </div>
        </div>

        <ul className="dialog-list">
          {sample.map((item) => (
            <li key={item.id}>
              <span className="dialog-item-title" title={item.title}>
                {item.title}
              </span>
              <span className="mono muted" title={item.url}>
                {item.url}
              </span>
            </li>
          ))}
          {count > sample.length ? (
            <li className="muted">还有 {count - sample.length} 条…</li>
          ) : null}
        </ul>

        <label className="check-row">
          <input
            type="checkbox"
            checked={exportHtml}
            onChange={(event) => setExportHtml(event.target.checked)}
          />
          先导出一份 HTML 备份
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={cleanEmpty}
            onChange={(event) => setCleanEmpty(event.target.checked)}
          />
          清理因此变空的文件夹
        </label>

        {permanent ? (
          <div className="warn-box" role="alert">
            <strong>彻底删除不能撤销</strong>
            <span>
              这 {count} 条书签会直接从书签里移除，不会进备份文件夹。
              {exportHtml ? '上面那份 HTML 是唯一的记录。' : '建议勾上「先导出一份 HTML 备份」。'}
            </span>
          </div>
        ) : null}

        <div className="dialog-actions">
          {permanent ? (
            <>
              <button
                ref={backRef}
                type="button"
                className="btn ghost"
                onClick={() => setPermanent(false)}
              >
                返回
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() => onConfirm('permanent', { cleanEmpty, exportHtml })}
              >
                确认彻底删除（{count}）
              </button>
            </>
          ) : (
            <>
              <button ref={cancelRef} type="button" className="btn ghost" onClick={onCancel}>
                取消
              </button>
              <button
                type="button"
                className="btn danger-outline"
                onClick={() => setPermanent(true)}
              >
                彻底删除
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => onConfirm('trash', { cleanEmpty, exportHtml })}
              >
                移入备份（{count}）
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
