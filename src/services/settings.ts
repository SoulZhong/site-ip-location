import { browser } from 'wxt/browser';
export interface Settings {
  /** mihomo 外部控制接口地址，与 Clash 中显示的一致，如 `127.0.0.1:9097`（协议可省略）；空字符串表示未配置 */
  mihomoUrl: string;
  mihomoSecret: string;
  overlayEnabled: boolean;
}

/**
 * 默认值可在构建时通过 `.env.local` 预置（见 docs/agent-setup.md），
 * 用户在设置页保存过之后以用户的设置为准。
 */
const env = import.meta.env as Record<string, string | undefined>;
export const DEFAULT_SETTINGS: Settings = {
  mihomoUrl: env.WXT_MIHOMO_URL ?? '',
  mihomoSecret: env.WXT_MIHOMO_SECRET ?? '',
  overlayEnabled: env.WXT_OVERLAY_ENABLED === 'true',
};

export const SUGGESTED_MIHOMO_URL = '127.0.0.1:9097';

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
