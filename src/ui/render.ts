import { routeLabel } from '../core/mihomo';
import { flagEmoji } from '../core/net';
import type { Confidence, IpLocation } from '../core/types';
import { CONFIDENCE_LABEL, REGION_LABEL, SOURCE_LABEL, countryCodeOf, type ReadyView, type TabView } from '../core/view';

export { countryCodeOf };

/** 弹窗与浮层共用的样式；浮层放在 Shadow DOM 里，不受网页样式影响。 */
export const STYLES = `
:host, .ipv-root {
  --bg: #ffffff; --fg: #111827; --muted: #6b7280; --line: #e5e7eb; --soft: #f3f4f6;
  --warn-bg: #fef3c7; --warn-fg: #92400e;
  --c-confirmed: #16a34a; --c-high: #2563eb; --c-speculative: #ca8a04; --c-unconfirmed: #6b7280;
}
@media (prefers-color-scheme: dark) {
  :host, .ipv-root {
    --bg: #1f2937; --fg: #f9fafb; --muted: #9ca3af; --line: #374151; --soft: #111827;
    --warn-bg: #451a03; --warn-fg: #fcd34d;
  }
}
.ipv-root { font: 13px/1.5 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
  color: var(--fg); background: var(--bg); }
.ipv-root * { box-sizing: border-box; }
.ipv-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ipv-host { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ipv-btn { border: 1px solid var(--line); background: var(--soft); color: var(--fg); border-radius: 6px;
  padding: 2px 8px; font: inherit; cursor: pointer; }
.ipv-btn:hover { border-color: var(--muted); }
.ipv-btn:disabled { opacity: .5; cursor: default; }
.ipv-main { margin-top: 10px; display: flex; gap: 10px; align-items: flex-start; }
.ipv-flag { font-size: 30px; line-height: 1; }
.ipv-ip { font: 600 15px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; word-break: break-all; }
.ipv-ver { font: 11px/1 ui-monospace, monospace; color: var(--muted); border: 1px solid var(--line);
  border-radius: 4px; padding: 1px 4px; margin-left: 6px; vertical-align: 2px; }
.ipv-loc { color: var(--fg); }
.ipv-sub { color: var(--muted); font-size: 12px; }
.ipv-conf { display: inline-flex; align-items: center; gap: 5px; margin-top: 8px; font-size: 12px; }
.ipv-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }
.ipv-dot.confirmed { background: var(--c-confirmed); } .ipv-dot.high { background: var(--c-high); }
.ipv-dot.speculative { background: var(--c-speculative); } .ipv-dot.unconfirmed { background: var(--c-unconfirmed); }
.ipv-section { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); }
.ipv-title { font-weight: 600; margin-bottom: 4px; }
.ipv-row { display: flex; justify-content: space-between; gap: 8px; }
.ipv-row > :first-child { color: var(--muted); flex: none; }
.ipv-row > :last-child { text-align: right; word-break: break-all; }
.ipv-warn { margin-top: 8px; background: var(--warn-bg); color: var(--warn-fg); border-radius: 6px; padding: 6px 8px; font-size: 12px; }
.ipv-note { margin-top: 8px; color: var(--muted); font-size: 12px; }
.ipv-group { margin-top: 6px; }
.ipv-group-head { display: flex; justify-content: space-between; gap: 8px; }
.ipv-route { font-weight: 600; }
.ipv-hosts { margin: 2px 0 0; padding-left: 16px; color: var(--muted); font-size: 12px; word-break: break-all; }
details > summary { cursor: pointer; color: var(--muted); font-size: 12px; margin-top: 6px; }
.ipv-spin { color: var(--muted); font-size: 12px; }
`;

type Child = Node | string | null | undefined | false;

export function h(tag: string, attrs: Record<string, string> | null, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) el.setAttribute(k, v);
  for (const c of children) if (c) el.append(c);
  return el;
}

export function dot(c: Confidence): HTMLElement {
  return h('span', { class: `ipv-dot ${c}` });
}

export function locationText(loc: IpLocation | undefined): string {
  if (!loc) return '';
  const parts = [loc.country, loc.region, loc.city].filter((p, i, a) => p && a.indexOf(p) === i);
  return parts.join(' · ') || loc.countryCode;
}

export interface RenderOptions {
  onRefresh?: () => void;
}

/** 完整视图：弹窗、展开后的浮层都用它。 */
export function renderView(view: TabView | undefined, opts: RenderOptions = {}): HTMLElement {
  const root = h('div', { class: 'ipv-root' });
  if (!view || view.kind === 'idle') {
    root.append(h('div', { class: 'ipv-spin' }, '等待页面加载…'));
    return root;
  }
  if (view.kind === 'unsupported') {
    root.append(h('div', { class: 'ipv-note' }, view.reason));
    return root;
  }
  if (view.kind === 'local') {
    root.append(h('div', { class: 'ipv-host' }, view.host), h('div', { class: 'ipv-note' }, '本地或内网地址，不查询 IP。'));
    return root;
  }

  const refresh = h('button', { class: 'ipv-btn', title: '跳过所有缓存重新查询' }, view.loading ? '查询中…' : '刷新');
  if (view.loading) refresh.setAttribute('disabled', '');
  refresh.addEventListener('click', () => opts.onRefresh?.());
  root.append(h('div', { class: 'ipv-head' }, h('div', { class: 'ipv-host', title: view.host }, view.host), opts.onRefresh ? refresh : null));

  // 主结果
  const cc = countryCodeOf(view);
  const ipLine = view.ip
    ? h('div', { class: 'ipv-ip' }, view.ip, h('span', { class: 'ipv-ver' }, `IPv${view.ipVersion}`))
    : h('div', { class: 'ipv-ip' }, view.loading ? '查询中…' : 'IP 未知');
  const locLine = view.location
    ? h('div', { class: 'ipv-loc' }, locationText(view.location))
    : view.source === 'route-only' && view.routeCountry
      ? h('div', { class: 'ipv-loc' }, `按节点名推测：${view.routeCountry}`)
      : view.source === 'cdn-edge' && view.edge
        ? h('div', { class: 'ipv-loc' }, `按 CDN 机房推测：${view.edge.city ?? view.edge.code}`)
        : null;
  const ispLine = view.location?.isp || view.location?.asn
    ? h('div', { class: 'ipv-sub' }, [view.location.isp, view.location.asn].filter(Boolean).join(' · '))
    : null;
  root.append(
    h('div', { class: 'ipv-main' }, h('div', { class: 'ipv-flag' }, flagEmoji(cc)), h('div', null, ipLine, locLine, ispLine)),
  );
  root.append(
    h('div', { class: 'ipv-conf', title: SOURCE_LABEL[view.source] }, dot(view.confidence),
      h('span', null, `${CONFIDENCE_LABEL[view.confidence]} · ${SOURCE_LABEL[view.source]}`)),
  );
  if (view.locationError) root.append(h('div', { class: 'ipv-note' }, view.locationError));
  if (view.ipCandidates?.length) {
    root.append(
      h('div', { class: 'ipv-warn' },
        `这条线路去国内和去海外的出口 IP 不同（${view.ipCandidates.map((c) => `${REGION_LABEL[c.region]} ${c.ip}`).join('，')}），` +
          '但判断不出该网站服务器在哪，所以无法确定它看到的是哪一个。'),
    );
  }

  // 线路与 CDN
  const details = h('div', { class: 'ipv-section' });
  if (view.route) details.append(h('div', { class: 'ipv-row' }, h('span', null, '线路'), h('span', null, view.route.chain.join(' → '))));
  if (view.siteRegion) {
    details.append(h('div', { class: 'ipv-row' }, h('span', null, '服务器'), h('span', null, `${REGION_LABEL[view.siteRegion]}（按该地区的出口 IP 判断）`)));
  }
  if (view.edge) {
    details.append(
      h('div', { class: 'ipv-row' }, h('span', null, 'CDN 机房'),
        h('span', null, `${view.edge.provider} · ${view.edge.city ? `${view.edge.city}（${view.edge.code}）` : view.edge.code}`)),
    );
  }
  if (details.childElementCount) root.append(details);
  if (view.edgeMismatch && view.edge && view.location) {
    root.append(
      h('div', { class: 'ipv-warn' },
        `CDN 机房在 ${view.edge.city ?? view.edge.code}，与 IP 位置（${view.location.country || view.location.countryCode}）不在同一国家/地区。`),
    );
  }

  // 线路分歧
  root.append(renderDivergence(view));
  return root;
}

function renderDivergence(view: ReadyView): HTMLElement {
  const sec = h('div', { class: 'ipv-section' });
  const d = view.divergence;
  if (!d) {
    sec.append(h('div', { class: 'ipv-title' }, '线路分歧'), h('div', { class: 'ipv-note' }, view.mihomoNote ?? '暂无数据'));
    return sec;
  }
  if (!view.route) {
    sec.append(h('div', { class: 'ipv-title' }, '各域名线路'), h('div', { class: 'ipv-note' }, '没有捕获到主域名的线路，以下仅列出各关联域名的线路。'));
  } else if (d.hasDivergence) {
    sec.append(h('div', { class: 'ipv-title' }, '⚠ 线路分歧'));
  } else {
    sec.append(h('div', { class: 'ipv-title' }, '线路分歧'), h('div', { class: 'ipv-note' }, '没有发现走其他线路的关联域名。'));
  }
  for (const g of d.groups) {
    const ips = d.routeIps[g.route.name] ?? [];
    const right = h('span', { class: 'ipv-sub' });
    if (ips.length === 0) right.append('IP 未知');
    for (const c of ips) {
      right.append(
        h('div', null,
          `${c.region && ips.length > 1 ? REGION_LABEL[c.region] + ' ' : ''}${flagEmoji(c.location?.countryCode)} ${c.ip}` +
            (c.location ? ' · ' + locationText(c.location) : '')),
      );
    }
    const list = h('ul', { class: 'ipv-hosts' });
    for (const host of g.hosts) list.append(h('li', null, host));
    sec.append(
      h('div', { class: 'ipv-group' },
        h('div', { class: 'ipv-group-head' }, h('span', { class: 'ipv-route', title: g.route.chain.join(' → ') }, routeLabel(g.route)),
          right),
        list),
    );
  }
  if (d.sameRoute.length) sec.append(hostList(`另有 ${d.sameRoute.length} 个域名走相同线路`, d.sameRoute));
  if (d.unknown.length) sec.append(hostList(`${d.unknown.length} 个域名没捕获到线路`, d.unknown));
  if (d.groups.length || d.sameRoute.length) {
    sec.append(h('div', { class: 'ipv-note' }, '只统计本次页面加载以来访问过的域名。'));
  }
  return sec;
}

function hostList(summary: string, hosts: string[]): HTMLElement {
  const list = h('ul', { class: 'ipv-hosts' });
  for (const host of hosts) list.append(h('li', null, host));
  return h('details', null, h('summary', null, summary), list);
}
