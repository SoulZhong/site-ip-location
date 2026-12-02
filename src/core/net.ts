import type { IpVersion } from './types';

export function ipVersion(ip: string): IpVersion {
  return ip.includes(':') ? 6 : 4;
}

/** 浏览器内置页、本地文件等不需要查询的页面。 */
export function isWebUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/**
 * localhost、.local、内网/保留地址等"本地"主机，不查询 IP。
 * 只能根据主机名判断：走系统代理时浏览器拿不到真实的服务器 IP。
 */
export function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.lan')) return true;
  if (h.endsWith('.internal') || h.endsWith('.home.arpa')) return true;
  if (!h.includes('.') && !h.includes(':')) return true; // 单标签主机名，如 http://nas/

  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (h.includes(':')) {
    return h === '::1' || h.startsWith('fe80:') || /^f[cd][0-9a-f]{2}:/.test(h);
  }
  return false;
}

/** 国家代码转国旗 emoji，无效时返回 🌐。 */
export function flagEmoji(countryCode: string | undefined): string {
  if (!countryCode || !/^[A-Z]{2}$/i.test(countryCode)) return '🌐';
  const base = 0x1f1e6;
  const cc = countryCode.toUpperCase();
  return String.fromCodePoint(base + cc.charCodeAt(0) - 65, base + cc.charCodeAt(1) - 65);
}

/** 从节点名里的国旗 emoji 读出国家代码（如 "🇯🇵 东京 01" → "JP"），没有则返回 undefined。 */
export function countryFromName(name: string): string | undefined {
  const cps = [...name].map((c) => c.codePointAt(0)!);
  for (let i = 0; i + 1 < cps.length; i++) {
    const [a, b] = [cps[i]!, cps[i + 1]!];
    if (a >= 0x1f1e6 && a <= 0x1f1ff && b >= 0x1f1e6 && b <= 0x1f1ff) {
      const cc = String.fromCharCode(a - 0x1f1e6 + 65, b - 0x1f1e6 + 65);
      return cc;
    }
  }
  return undefined;
}

/** 从 IP 回显服务的响应（纯文本、JSON 或中文句子都行）里取出第一个 IP。 */
export function extractIp(text: string): string | undefined {
  for (const m of text.matchAll(/(?<![\d.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\d.])/g)) {
    if (m.slice(1, 5).every((o) => Number(o) <= 255)) return m[0];
  }
  for (const m of text.matchAll(/(?<![0-9a-f:])[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}(?![0-9a-f:])/gi)) {
    if (isIpv6(m[0])) return m[0];
  }
  return undefined;
}

function isIpv6(s: string): boolean {
  if (!/[0-9a-f]/i.test(s)) return false;
  try {
    new URL(`http://[${s}]/`);
    return true;
  } catch {
    return false;
  }
}
