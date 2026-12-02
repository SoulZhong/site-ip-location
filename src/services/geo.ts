import { browser } from 'wxt/browser';
import type { IpLocation } from '../core/types';

/**
 * IP 位置数据源。目前用 ip-api.com（免费版仅 HTTP、每分钟 45 次）。
 * 换数据源时只需另写一个实现 GeoProvider 的对象。
 */
export interface GeoProvider {
  /** 查询指定 IP 的位置 */
  locate(ip: string): Promise<IpLocation>;
  /** 查询"调用方自己"的 IP 与位置，即通用出口 IP */
  whoami(): Promise<{ ip: string; location: IpLocation }>;
  /** 查询请求发往的主机名，用于在 mihomo 连接列表里找它走的线路 */
  readonly host: string;
}

const FIELDS = 'status,message,country,countryCode,regionName,city,isp,org,as,query';

interface IpApiResponse {
  status: 'success' | 'fail';
  message?: string;
  country?: string;
  countryCode?: string;
  regionName?: string;
  city?: string;
  isp?: string;
  org?: string;
  as?: string;
  query: string;
}

async function ipApi(path: string): Promise<{ ip: string; location: IpLocation }> {
  const res = await fetch(`http://ip-api.com/json/${path}?fields=${FIELDS}&lang=zh-CN`, {
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout(5000),
  });
  if (res.status === 429) throw new Error('IP 位置查询太频繁，请稍后再试');
  if (!res.ok) throw new Error(`IP 位置查询失败（${res.status}）`);
  const b = (await res.json()) as IpApiResponse;
  if (b.status !== 'success') throw new Error(`IP 位置查询失败：${b.message ?? '未知原因'}`);
  return {
    ip: b.query,
    location: {
      country: b.country ?? '',
      countryCode: b.countryCode ?? '',
      region: b.regionName ?? '',
      city: b.city ?? '',
      isp: b.isp || b.org || '',
      asn: b.as ?? '',
    },
  };
}

export const ipApiProvider: GeoProvider = {
  host: 'ip-api.com',
  locate: async (ip) => (await ipApi(encodeURIComponent(ip))).location,
  whoami: () => ipApi(''),
};

// ---------- 按 IP 缓存 24 小时 ----------

const GEO_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_KEY = 'geoCache';
type GeoCache = Record<string, { loc: IpLocation; at: number }>;

let memo: GeoCache | null = null;
const inflight = new Map<string, Promise<IpLocation>>();

async function cache(): Promise<GeoCache> {
  if (!memo) memo = ((await browser.storage.local.get(CACHE_KEY))[CACHE_KEY] as GeoCache | undefined) ?? {};
  return memo;
}

async function persist(c: GeoCache): Promise<void> {
  const now = Date.now();
  for (const [ip, e] of Object.entries(c)) if (now - e.at >= GEO_TTL_MS) delete c[ip];
  await browser.storage.local.set({ [CACHE_KEY]: c });
}

export async function rememberLocation(ip: string, loc: IpLocation): Promise<void> {
  const c = await cache();
  c[ip] = { loc, at: Date.now() };
  await persist(c);
}

export async function locateCached(provider: GeoProvider, ip: string, force = false): Promise<IpLocation> {
  const c = await cache();
  const hit = c[ip];
  if (!force && hit && Date.now() - hit.at < GEO_TTL_MS) return hit.loc;
  const pending = inflight.get(ip);
  if (pending) return pending;
  const p = provider
    .locate(ip)
    .then(async (loc) => {
      await rememberLocation(ip, loc);
      return loc;
    })
    .finally(() => inflight.delete(ip));
  inflight.set(ip, p);
  return p;
}
