import { PRESET_RULES } from './classify';
import type { Preset, RuleSet, Settings, Verdict } from './types';

export const DEFAULT_SETTINGS: Settings = {
  preset: 'standard',
  rules: { ...PRESET_RULES.standard },
  timeoutMs: 10_000,
  concurrency: 6,
  skipPrivate: true,
};

const VERDICTS: Verdict[] = ['ok', 'dead', 'suspect', 'skipped'];

function asVerdict(value: unknown, fallback: Verdict): Verdict {
  return VERDICTS.includes(value as Verdict) ? (value as Verdict) : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 从 storage 里读出来的东西不可信，一律过一遍这里 */
export function normalizeSettings(raw: unknown): Settings {
  const input = (raw ?? {}) as Partial<Settings>;
  const preset: Preset =
    input.preset === 'strict' || input.preset === 'loose' ? input.preset : 'standard';
  const base = PRESET_RULES[preset];
  const rules = (input.rules ?? {}) as Partial<RuleSet>;

  const timeout = Number(input.timeoutMs);
  const concurrency = Number(input.concurrency);

  return {
    preset,
    rules: {
      notFound: asVerdict(rules.notFound, base.notFound),
      auth: asVerdict(rules.auth, base.auth),
      rateLimit: asVerdict(rules.rateLimit, base.rateLimit),
      serverError: asVerdict(rules.serverError, base.serverError),
      timeout: asVerdict(rules.timeout, base.timeout),
      network: asVerdict(rules.network, base.network),
    },
    timeoutMs: Number.isFinite(timeout)
      ? clamp(Math.round(timeout), 3000, 60_000)
      : DEFAULT_SETTINGS.timeoutMs,
    concurrency: Number.isFinite(concurrency)
      ? clamp(Math.round(concurrency), 1, 12)
      : DEFAULT_SETTINGS.concurrency,
    skipPrivate: input.skipPrivate !== false,
  };
}

export function rulesForPreset(preset: Preset): RuleSet {
  return { ...PRESET_RULES[preset] };
}
