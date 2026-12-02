import { lookupAirport } from './airports';
import type { CdnEdge } from './types';

/** 响应头，键为小写。 */
export type Headers = Record<string, string>;

export function normalizeHeaders(list: { name: string; value?: string }[] | undefined): Headers {
  const out: Headers = {};
  for (const h of list ?? []) out[h.name.toLowerCase()] = h.value ?? '';
  return out;
}

/** 响应是否来自 Cloudflare（决定要不要请求 /cdn-cgi/trace）。 */
export function isCloudflare(headers: Headers): boolean {
  return 'cf-ray' in headers || (headers['server'] ?? '').toLowerCase() === 'cloudflare';
}

/** 从响应头中识别 CDN 机房；认不出来时返回 null。 */
export function parseCdnEdge(headers: Headers): CdnEdge | null {
  const found = detect(headers);
  if (!found) return null;
  const airport = lookupAirport(found.code);
  return { ...found, ...(airport ?? {}) };
}

function detect(h: Headers): Pick<CdnEdge, 'provider' | 'code'> | null {
  // cf-ray: 8d2f6a1b9c3e4f5a-NRT
  const ray = h['cf-ray']?.match(/-([A-Z]{3})\s*$/i);
  if (ray?.[1]) return { provider: 'Cloudflare', code: ray[1].toUpperCase() };

  // x-amz-cf-pop: NRT57-P2
  const pop = h['x-amz-cf-pop']?.match(/^([A-Z]{3})/i);
  if (pop?.[1]) return { provider: 'CloudFront', code: pop[1].toUpperCase() };

  // x-served-by: cache-iad-kiad7000025-IAD, cache-nrt-rjtf7700042-NRT （最后一个是离用户最近的）
  const servedBy = h['x-served-by'];
  if (servedBy && /cache-/i.test(servedBy)) {
    const last = servedBy.split(',').pop()!.trim();
    const m = last.match(/-([A-Z]{3})$/i);
    if (m?.[1]) return { provider: 'Fastly', code: m[1].toUpperCase() };
  }

  // x-vercel-id: hnd1::iad1::abcde-1234
  const vercel = h['x-vercel-id']?.match(/^([a-z]{3})\d*::/i);
  if (vercel?.[1]) return { provider: 'Vercel', code: vercel[1].toUpperCase() };

  return null;
}
