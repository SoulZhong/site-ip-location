import { extractIp } from '../core/net';
import type { Region } from '../core/types';

/**
 * IP 回显探针：用来得知各条线路的出口 IP。
 * 分流规则通常让国内服务走直连、国外服务走代理，探针覆盖两边，
 * 请求后再从 mihomo 连接列表里看每个探针实际走了哪条线路，就能记下"线路 → 出口 IP"。
 */
export interface Probe {
  host: string;
  url: string;
  /** 探针服务器所在地区：同一线路去国内、去海外的出口可能不同，要分开记 */
  region: Region;
}

export const PROBES: Probe[] = [
  { host: 'myip.ipip.net', url: 'https://myip.ipip.net/json', region: 'CN' },
  { host: 'r.inews.qq.com', url: 'https://r.inews.qq.com/api/ip2city', region: 'CN' },
  { host: 'ddns.oray.com', url: 'https://ddns.oray.com/checkip', region: 'CN' },
  { host: 'api.ipify.org', url: 'https://api.ipify.org/', region: 'INTL' },
];

/** 依次（并行）请求所有探针，返回成功拿到 IP 的那些。 */
export async function runProbes(): Promise<{ host: string; ip: string; region: Region }[]> {
  const results = await Promise.allSettled(
    PROBES.map(async (p) => {
      const res = await fetch(p.url, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(String(res.status));
      const ip = extractIp((await res.text()).slice(0, 2000));
      if (!ip) throw new Error('no ip');
      return { host: p.host, ip, region: p.region };
    }),
  );
  return results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
}
