/** 可信度：见 GLOSSARY.md */
export type Confidence = 'confirmed' | 'high' | 'speculative' | 'unconfirmed';

export type IpVersion = 4 | 6;

/** 目标地区：服务器在中国大陆（CN）还是其他地方（INTL）。 */
export type Region = 'CN' | 'INTL';

/** 线路：一个主机名的流量最终经过的出口（直连或某个代理节点）。 */
export interface Route {
  /** 最终出口的名字，即 mihomo chains[0]，如 "DIRECT"、"🇺🇸 US 01"。作为线路的唯一标识。 */
  name: string;
  /** 从策略组到节点的完整链路，外层在前，如 ["Proxy", "🇺🇸 US 01"]。 */
  chain: string[];
}

export interface IpLocation {
  country: string;
  countryCode: string;
  region: string;
  city: string;
  isp: string;
  asn: string;
}

/** CDN 机房 */
export interface CdnEdge {
  provider: 'Cloudflare' | 'CloudFront' | 'Fastly' | 'Vercel';
  /** 机场/城市代码（大写），如 NRT */
  code: string;
  city?: string;
  countryCode?: string;
}

/** Cloudflare /cdn-cgi/trace 的结果 */
export interface TraceResult {
  ip: string;
  /** 两位国家代码 */
  loc?: string;
  /** Cloudflare 机房代码 */
  colo?: string;
}
