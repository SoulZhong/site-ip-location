import { browser } from 'wxt/browser';
export interface Settings {
  /** mihomo 外部控制接口地址，空字符串表示未配置 */
  mihomoUrl: string;
  mihomoSecret: string;
  overlayEnabled: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  mihomoUrl: '',
  mihomoSecret: '',
  overlayEnabled: false,
};

export const SUGGESTED_MIHOMO_URL = 'http://127.0.0.1:9097';

const KEY = 'settings';

export async function loadSettings(): Promise<Settings> {
  const got = await browser.storage.local.get(KEY);
  return { ...DEFAULT_SETTINGS, ...(got[KEY] as Partial<Settings> | undefined) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await loadSettings()), ...patch };
  await browser.storage.local.set({ [KEY]: next });
  return next;
}

export function onSettingsChanged(cb: (s: Settings) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) cb({ ...DEFAULT_SETTINGS, ...(changes[KEY].newValue as Partial<Settings>) });
  });
}
