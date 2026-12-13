import { useEffect, useRef } from 'react';
import { PRESET_LABELS } from '../../lib/classify';
import { rulesForPreset } from '../../lib/settings';
import type { Preset, RuleSet, Settings, Verdict } from '../../lib/types';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { IconX } from './Icons';

type RuleKey = keyof RuleSet;
type RuleVerdict = Exclude<Verdict, 'skipped'>;

const RULE_ROWS: { key: RuleKey; label: string }[] = [
  { key: 'notFound', label: '404 / 410' },
  { key: 'auth', label: '401 / 403' },
  { key: 'rateLimit', label: '429' },
  { key: 'serverError', label: '5xx' },
  { key: 'timeout', label: '请求超时' },
  { key: 'network', label: '连接失败' },
];

const VERDICT_OPTIONS: { value: RuleVerdict; label: string }[] = [
  { value: 'ok', label: '正常' },
  { value: 'suspect', label: '可疑' },
  { value: 'dead', label: '失效' },
];

const PRESETS: Preset[] = ['strict', 'standard', 'loose'];

interface Props {
  open: boolean;
  settings: Settings;
  onChange: (settings: Settings) => void;
  onClose: () => void;
}

export default function SettingsDrawer({ open, settings, onChange, onClose }: Props) {
  const drawerRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useFocusTrap(drawerRef, open);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // 打开时把焦点移进抽屉，Esc 关闭；关闭后由调用方把焦点还给触发按钮
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const setRule = (key: RuleKey, value: RuleVerdict) => {
    onChange({ ...settings, rules: { ...settings.rules, [key]: value } });
  };

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: 遮罩层只处理鼠标点击关闭，键盘关闭由 Esc 负责 */}
      {open ? <div className="overlay overlay-drawer" onMouseDown={onClose} /> : null}
      <aside
        className={`drawer ${open ? 'is-open' : ''}`}
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-hidden={!open}
        aria-label="检测设置"
      >
        <div className="drawer-head">
          <div>
            <h2>检测设置</h2>
            <p className="muted small">改动立即保存，下次检测生效。</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            ref={closeRef}
            onClick={onClose}
            aria-label="关闭设置"
          >
            <IconX size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <section className="panel">
            <h3>判定口径</h3>
            <div className="preset-list">
              {PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`preset ${settings.preset === preset ? 'is-active' : ''}`}
                  onClick={() => onChange({ ...settings, preset, rules: rulesForPreset(preset) })}
                  aria-pressed={settings.preset === preset}
                >
                  <span className="preset-title">{PRESET_LABELS[preset].title}</span>
                  <span className="preset-desc">{PRESET_LABELS[preset].description}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="panel">
            <h3>高级：逐项判定</h3>
            <p className="muted small">单独调整某一类结果，会覆盖上面的预设。</p>
            <div className="rule-list">
              {RULE_ROWS.map((row) => (
                <div className="rule-row" key={row.key}>
                  <span className="rule-label">{row.label}</span>
                  {/* biome-ignore lint/a11y/useSemanticElements: 三个按钮的取值组用 role=group 即可，fieldset 需要额外重置样式 */}
                  <div className="segmented" role="group" aria-label={row.label}>
                    {VERDICT_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={settings.rules[row.key] === option.value}
                        className={settings.rules[row.key] === option.value ? 'is-active' : ''}
                        onClick={() => setRule(row.key, option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <h3>检测参数</h3>

            <label className="field">
              <span>超时时间</span>
              <select
                className="select"
                value={settings.timeoutMs}
                onChange={(event) =>
                  onChange({ ...settings, timeoutMs: Number(event.target.value) })
                }
              >
                <option value={5000}>5 秒</option>
                <option value={10000}>10 秒</option>
                <option value={20000}>20 秒</option>
                <option value={30000}>30 秒</option>
              </select>
            </label>

            <label className="field">
              <span>并发请求</span>
              <select
                className="select"
                value={settings.concurrency}
                onChange={(event) =>
                  onChange({ ...settings, concurrency: Number(event.target.value) })
                }
              >
                <option value={3}>3</option>
                <option value={6}>6</option>
                <option value={9}>9</option>
                <option value={12}>12</option>
              </select>
            </label>

            <label className="switch-row">
              <span>
                跳过内网和本机地址
                <span className="muted small block">
                  localhost、192.168.x.x 这类地址服务没起会全变死链。
                </span>
              </span>
              <input
                type="checkbox"
                className="switch"
                checked={settings.skipPrivate}
                onChange={(event) => onChange({ ...settings, skipPrivate: event.target.checked })}
              />
            </label>
          </section>
        </div>

        <div className="drawer-foot">
          <span>© {new Date().getFullYear()} hmilyld.com</span>
          <a href="https://github.com/hmilyld" target="_blank" rel="noreferrer noopener">
            GitHub @hmilyld
          </a>
        </div>
      </aside>
    </>
  );
}
