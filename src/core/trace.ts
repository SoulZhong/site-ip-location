import type { TraceResult } from './types';

/**
 * 解析 Cloudflare `/cdn-cgi/trace` 的纯文本响应（每行 `key=value`）。
 * 内容不像 trace（比如被 WAF 拦截返回了 HTML）时返回 null。
 */
export function parseTrace(text: string): TraceResult | null {
  const fields = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    fields.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
  }
  const ip = fields.get('ip');
  if (!ip || !looksLikeIp(ip)) return null;
  const loc = fields.get('loc');
  const colo = fields.get('colo');
  return {
    ip,
    ...(loc && /^[A-Z]{2}$/i.test(loc) && loc.toUpperCase() !== 'XX' ? { loc: loc.toUpperCase() } : {}),
    ...(colo ? { colo: colo.toUpperCase() } : {}),
  };
}

function looksLikeIp(s: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(s) || (s.includes(':') && /^[0-9a-f:.]+$/i.test(s));
}
