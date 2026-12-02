import type { CdnEdge, Confidence, Region, Route, TraceResult } from './types';

export const NODE_IP_TTL_MS = 30 * 60 * 1000;
export const TRACE_TTL_MS = 5 * 60 * 1000;

/** 结论来源，界面上用来解释可信度。 */
export type Source =
  | 'trace' // 🟢 站点 Cloudflare trace
  | 'echo-same-route' // 🔵 查询服务与主域名走同一线路
  | 'node-book' // 🔵 线路-IP 记录
  | 'route-only' // 🟡 只知道线路
  | 'cdn-edge' // 🟡 只有 CDN 机房
  | 'echo' // ⚪ 通用出口 IP
  | 'none'; // ⚪ 什么都没拿到

export interface EchoResult {
  ip: string;
  route?: Route;
}

export interface DecideInput {
  trace?: TraceResult;
  primaryRoute?: Route;
  /** 线路-IP 记录中主域名线路对应的（未过期的）IP */
  nodeIp?: string;
  echo?: EchoResult;
  edge?: CdnEdge;
}

export interface Decision {
  confidence: Confidence;
  source: Source;
  ip?: string;
}

/** 按 ADR-0001 的顺序，得出站点视角 IP 及其可信度。 */
export function decide(input: DecideInput): Decision {
  const { trace, primaryRoute, nodeIp, echo, edge } = input;
  if (trace) return { confidence: 'confirmed', source: 'trace', ip: trace.ip };
  if (primaryRoute) {
    if (echo?.route && echo.route.name === primaryRoute.name) {
      return { confidence: 'high', source: 'echo-same-route', ip: echo.ip };
    }
    if (nodeIp) return { confidence: 'high', source: 'node-book', ip: nodeIp };
    return { confidence: 'speculative', source: 'route-only' };
  }
  if (echo) return { confidence: 'unconfirmed', source: 'echo', ip: echo.ip };
  if (edge) return { confidence: 'speculative', source: 'cdn-edge' };
  return { confidence: 'unconfirmed', source: 'none' };
}

// ---------- 线路-IP 记录 ----------

/**
 * 线路-IP 记录，按目标地区分开记：同一条线路去国内和去海外的出口 IP 可能不同
 * （例如上游路由器还有一层分流，"直连"去海外时从另一个出口出去）。
 */
export type NodeBook = Record<string, Partial<Record<Region, { ip: string; at: number }>>>;

export interface NodeIpLookup {
  /** 能确定时的出口 IP */
  ip?: string;
  /** 该线路所有未过期的记录；ip 为空且有多个不同 IP 时，说明出口取决于目标地区 */
  candidates: { region: Region; ip: string }[];
}

/**
 * 查某条线路去往某地区时的出口 IP。
 * - 知道地区且有该地区记录：直接用；
 * - 只记录过一个地区，或各地区 IP 相同：认为这条线路只有一个出口；
 * - 各地区 IP 不同又不知道目标地区：不猜，返回候选。
 */
export function nodeBookLookup(book: NodeBook, routeName: string, region: Region | undefined, now: number): NodeIpLookup {
  const entry = book[routeName] ?? {};
  const candidates = (Object.keys(entry) as Region[])
    .filter((r) => now - entry[r]!.at < NODE_IP_TTL_MS)
    .sort()
    .map((r) => ({ region: r, ip: entry[r]!.ip }));
  if (region) {
    const hit = candidates.find((c) => c.region === region);
    if (hit) return { ip: hit.ip, candidates };
  }
  const distinct = new Set(candidates.map((c) => c.ip));
  return distinct.size === 1 ? { ip: candidates[0]!.ip, candidates } : { candidates };
}

/** 返回新的记录表，同时清掉过期条目。 */
export function nodeBookLearn(book: NodeBook, routeName: string, region: Region, ip: string, now: number): NodeBook {
  const next: NodeBook = {};
  for (const [name, regions] of Object.entries(book)) {
    for (const [r, v] of Object.entries(regions) as [Region, { ip: string; at: number }][]) {
      if (now - v.at < NODE_IP_TTL_MS) (next[name] ??= {})[r] = v;
    }
  }
  (next[routeName] ??= {})[region] = { ip, at: now };
  return next;
}

// ---------- trace 缓存 ----------

export interface TraceCacheEntry {
  result: TraceResult;
  at: number;
  /** 取得 trace 时主域名所走的线路；未配置 mihomo 时为 undefined */
  routeName?: string;
}

export function traceCacheValid(
  entry: TraceCacheEntry | undefined,
  currentRouteName: string | undefined,
  now: number,
): entry is TraceCacheEntry {
  if (!entry) return false;
  if (now - entry.at >= TRACE_TTL_MS) return false;
  // 只要线路变了就作废；之前不知道线路、现在知道了，不算变化。
  if (entry.routeName !== undefined && currentRouteName !== undefined && entry.routeName !== currentRouteName) {
    return false;
  }
  return true;
}

// ---------- 线路分歧 ----------

export interface RouteGroup {
  route: Route;
  hosts: string[];
}

export interface Divergence {
  /** 与主域名线路不同的分组（主域名线路未知时为全部分组） */
  groups: RouteGroup[];
  /** 与主域名同线路的关联域名 */
  sameRoute: string[];
  /** 没捕获到线路的关联域名 */
  unknown: string[];
  /** 主域名线路已知，且至少有一个关联域名线路不同 */
  hasDivergence: boolean;
}

export function computeDivergence(
  primaryHost: string,
  primaryRoute: Route | undefined,
  relatedHosts: Iterable<string>,
  routeOf: (host: string) => Route | undefined,
): Divergence {
  const groups = new Map<string, RouteGroup>();
  const sameRoute: string[] = [];
  const unknown: string[] = [];
  for (const host of new Set(relatedHosts)) {
    if (host === primaryHost) continue;
    const route = routeOf(host);
    if (!route) unknown.push(host);
    else if (primaryRoute && route.name === primaryRoute.name) sameRoute.push(host);
    else {
      const g = groups.get(route.name) ?? { route, hosts: [] };
      g.hosts.push(host);
      groups.set(route.name, g);
    }
  }
  const list = [...groups.values()];
  for (const g of list) g.hosts.sort();
  list.sort((a, b) => b.hosts.length - a.hosts.length || a.route.name.localeCompare(b.route.name));
  return {
    groups: list,
    sameRoute: sameRoute.sort(),
    unknown: unknown.sort(),
    hasDivergence: primaryRoute !== undefined && list.length > 0,
  };
}

// ---------- 角标 ----------

export interface BadgeSpec {
  text: string;
  color: string;
}

export const CONFIDENCE_COLOR: Record<Confidence, string> = {
  confirmed: '#16a34a',
  high: '#2563eb',
  speculative: '#ca8a04',
  unconfirmed: '#6b7280',
};

export function badgeFor(countryCode: string | undefined, confidence: Confidence, diverged: boolean): BadgeSpec {
  const text = (countryCode && /^[A-Z]{2}$/i.test(countryCode) ? countryCode.toUpperCase() : '?') + (diverged ? '!' : '');
  return { text, color: CONFIDENCE_COLOR[confidence] };
}
