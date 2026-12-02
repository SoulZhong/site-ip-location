import type { Route } from './types';

/** mihomo `GET /connections` 返回体中我们关心的部分。 */
export interface MihomoConnections {
  connections?: MihomoConnection[] | null;
}

export interface MihomoConnection {
  start?: string;
  chains?: string[];
  metadata?: { host?: string; sniffHost?: string; destinationIP?: string };
}

export interface ObservedRoute {
  route: Route;
  /** 该连接的建立时间（毫秒） */
  start: number;
}

/**
 * 把连接列表整理成"主机名 → 线路"。
 * 同一主机名有多条连接时取最新建立的那条（负载均衡策略组下线路可能不同）。
 */
export function routesByHost(data: MihomoConnections): Map<string, ObservedRoute> {
  const out = new Map<string, ObservedRoute>();
  for (const c of data.connections ?? []) {
    const host = (c.metadata?.host || c.metadata?.sniffHost || c.metadata?.destinationIP || '').toLowerCase();
    const chains = c.chains ?? [];
    if (!host || chains.length === 0) continue;
    const start = c.start ? Date.parse(c.start) || 0 : 0;
    const prev = out.get(host);
    if (prev && prev.start > start) continue;
    // mihomo 的 chains 是"节点在前、策略组在后"，这里反过来，外层在前。
    out.set(host, { route: { name: chains[0]!, chain: [...chains].reverse() }, start });
  }
  return out;
}

export function routeLabel(route: Route): string {
  if (route.name === 'DIRECT') return '直连';
  if (route.name === 'REJECT' || route.name === 'REJECT-DROP') return '已拦截';
  return route.name;
}

/**
 * 把用户填写的外部控制地址（Clash 里显示的就是 `127.0.0.1:9097`，不带协议）
 * 规范成可请求的 URL。空字符串原样返回，表示未配置。
 */
export function controllerUrl(input: string): string {
  let s = input.trim().replace(/\/+$/, '');
  if (!s) return '';
  if (s.startsWith(':')) s = `127.0.0.1${s}`;
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  return s.replace(/^(https?:\/\/)0\.0\.0\.0(?=[:/]|$)/i, '$1127.0.0.1');
}
