import type { Divergence, Source } from './decide';
import type { CdnEdge, Confidence, IpLocation, IpVersion, Region, Route } from './types';

/** 后台算好、交给弹窗和浮层渲染的一份完整结果。 */
export type TabView =
  | { kind: 'idle' } // 还没有可展示的网页
  | { kind: 'unsupported'; reason: string } // chrome:// 等
  | { kind: 'local'; host: string } // 本地/内网主机
  | ReadyView;

export interface ReadyView {
  kind: 'ready';
  host: string;
  loading: boolean;
  confidence: Confidence;
  source: Source;
  ip?: string;
  ipVersion?: IpVersion;
  location?: IpLocation;
  /** 位置查询失败时的说明 */
  locationError?: string;
  route?: Route;
  /** 主域名服务器所在地区（需要按地区区分出口时才会判断） */
  siteRegion?: Region;
  /** 主域名线路去国内、去海外的出口 IP 不同，又判断不出服务器地区时的候选 */
  ipCandidates?: { region: Region; ip: string }[];
  /** 从线路名中的国旗读出的国家代码，只在不知道 IP 时用作推测 */
  routeCountry?: string;
  edge?: CdnEdge;
  /** CDN 机房与 IP 位置不在同一国家/地区 */
  edgeMismatch: boolean;
  divergence?: DivergenceView;
  /** 未配置 mihomo，或 mihomo 出错时的说明 */
  mihomoNote?: string;
  updatedAt: number;
}

export interface DivergenceView extends Divergence {
  /** 各分歧线路的出口 IP 与位置（来自线路-IP 记录，可能没有）；国内外出口不同时有多条，并标明地区 */
  routeIps: Record<string, { ip: string; region?: Region; location?: IpLocation }[]>;
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  confirmed: '已确认',
  high: '高可信',
  speculative: '推测',
  unconfirmed: '未确认',
};

export const REGION_LABEL: Record<Region, string> = { CN: '国内', INTL: '海外' };

export const SOURCE_LABEL: Record<Source, string> = {
  trace: '由该网站的 Cloudflare 节点直接返回',
  'echo-same-route': '查询服务与该网站走同一条线路',
  'node-book': '根据该线路最近记录的出口 IP',
  'route-only': '已知线路，但暂不知道该线路的出口 IP',
  'cdn-edge': '仅根据 CDN 机房位置推测',
  echo: '通用出口 IP，可能与该网站看到的不同',
  none: '暂时无法获取',
};

/** 用于国旗的国家代码：优先 IP 位置，其次按节点名或 CDN 机房推测。 */
export function countryCodeOf(view: ReadyView): string | undefined {
  return (
    view.location?.countryCode ||
    (view.source === 'route-only' ? view.routeCountry : undefined) ||
    (view.source === 'cdn-edge' ? view.edge?.countryCode : undefined)
  );
}

/** 位置和 CDN 机房都有国家代码且不同时，视为不一致。 */
export function edgeMismatch(edge: CdnEdge | undefined, location: IpLocation | undefined): boolean {
  return Boolean(edge?.countryCode && location?.countryCode && edge.countryCode !== location.countryCode.toUpperCase());
}
