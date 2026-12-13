import { normalizeSettings } from './settings';
import type { ScanState, Settings } from './types';

const SETTINGS_KEY = 'settings';
const SCAN_KEY = 'scan';

export async function loadSettings(): Promise<Settings> {
  const data = await chrome.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(data[SETTINGS_KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

export async function loadScan(): Promise<ScanState | null> {
  const data = await chrome.storage.local.get(SCAN_KEY);
  const scan = data[SCAN_KEY] as ScanState | undefined;
  if (!scan || typeof scan !== 'object' || !scan.results) return null;
  return scan;
}

export async function saveScan(scan: ScanState): Promise<void> {
  await chrome.storage.local.set({ [SCAN_KEY]: scan });
}
