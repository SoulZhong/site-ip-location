import { parseTrace } from '../core/trace';
import type { TraceResult } from '../core/types';

/**
 * 请求当前站点的 Cloudflare trace。请求发往同一主机名，分流代理会让它与页面走同一条线路。
 * 失败（被 WAF 拦截、超时等）返回 null。
 */
export async function fetchTrace(host: string): Promise<TraceResult | null> {
  try {
    const res = await fetch(`https://${host}/cdn-cgi/trace`, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return parseTrace(await res.text());
  } catch {
    return null;
  }
}
