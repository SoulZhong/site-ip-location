import { browser, type Browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { isCloudflare, normalizeHeaders, parseCdnEdge } from '../core/cdn';
import {
  TRACE_TTL_MS,
  badgeFor,
  computeDivergence,
  decide,
  nodeBookLookup,
  nodeBookLearn,
  traceCacheValid,
  type EchoResult,
  type NodeBook,
  type TraceCacheEntry,
} from '../core/decide';
import { PORT_NAME, type ClientMessage, type ServerMessage } from '../core/messages';
import type { ObservedRoute } from '../core/mihomo';
import { countryFromName, ipVersion, isLocalHost, isWebUrl } from '../core/net';
import type { CdnEdge, IpLocation, Region, Route, TraceResult } from '../core/types';
import { CONFIDENCE_LABEL, countryCodeOf, edgeMismatch, type DivergenceView, type ReadyView, type TabView } from '../core/view';
import { flagIcon } from '../services/icon';
import { ipApiProvider, locateCached, rememberLocation } from '../services/geo';
import { fetchRoutes, MihomoError } from '../services/mihomo';
import { loadSettings, onSettingsChanged, type Settings } from '../services/settings';
import { runProbes } from '../services/probes';
import { fetchTrace } from '../services/trace';

/** 通用出口 IP 的缓存时间：它只是兜底，没必要每次都查。 */
const ECHO_TTL_MS = 60 * 1000;
const geo = ipApiProvider;

// ---------- 状态（持久化到 storage.session，Service Worker 被回收后可恢复） ----------

interface TabState {
  url: string;
  host: string;
  /** 自最近一次页面跳转以来访问过的主机名（含主域名） */
  hosts: string[];
}

interface State {
  tabs: Record<number, TabState>;
  /** 各主机名最近一次响应头里看到的信息 */
  hostInfo: Record<string, { cf: boolean; edge?: CdnEdge }>;
  /** 各主机名最近一次在 mihomo 中看到的线路 */
  routes: Record<string, Route>;
  /** 各主机名在 mihomo 中看到的服务器真实 IP（用于判断服务器在国内还是海外） */
  remoteIps: Record<string, string>;
  nodeBook: NodeBook;
  traceCache: Record<string, TraceCacheEntry>;
  /** trace 请求失败的时间，避免反复请求 */
  traceFailedAt: Record<string, number>;
  echo?: EchoResult & { at: number; location: IpLocation };
  /** 每个标签页最近一次的结果。Service Worker 闲置被回收后，打开弹窗时可直接展示，不必重新查询。 */
  views: Record<number, TabView>;
}

const SESSION_KEY = 'state';
let state: State = { tabs: {}, hostInfo: {}, routes: {}, remoteIps: {}, nodeBook: {}, traceCache: {}, traceFailedAt: {}, views: {} };
let settings: Settings;

const ready = (async () => {
  const saved = (await browser.storage.session.get(SESSION_KEY))[SESSION_KEY] as State | undefined;
  if (saved) state = { ...state, ...saved };
  settings = await loadSettings();
})();

/** 有改动后 500ms 内写出；不因后续改动而推迟，否则请求不断的页面会一直写不进去。 */
let persistTimer: ReturnType<typeof setTimeout> | undefined;
function persistSoon(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = undefined;
    void browser.storage.session.set({ [SESSION_KEY]: state });
  }, 500);
}

// ---------- 订阅者（弹窗、浮层） ----------

const subscribers = new Map<number, Set<Browser.runtime.Port>>();

function publish(tabId: number, view: TabView): void {
  state.views[tabId] = view;
  persistSoon();
  const msg: ServerMessage = { type: 'view', view };
  for (const port of subscribers.get(tabId) ?? []) {
    try {
      port.postMessage(msg);
    } catch {
      /* 端口已断开 */
    }
  }
  void applyToolbar(tabId, view);
}

const DEFAULT_ICON = { 16: '/icon/16.png', 32: '/icon/32.png' };

/**
 * 工具栏图标显示站点视角 IP 所在国家的国旗，不用角标。
 * 只有系统画不出彩色国旗（如 Windows）时，才退回用角标显示国家代码。
 */
async function applyToolbar(tabId: number, view: TabView): Promise<void> {
  const cc = view.kind === 'ready' ? countryCodeOf(view) : undefined;
  const icon = cc ? flagIcon(cc) : null;
  let badge = { text: '', color: '#6b7280' };
  if (view.kind === 'ready' && cc && !icon) {
    badge = badgeFor(cc, view.confidence, view.divergence?.hasDivergence ?? false);
  }
  try {
    if (icon) await browser.action.setIcon({ tabId, imageData: icon });
    else await browser.action.setIcon({ tabId, path: DEFAULT_ICON });
    await browser.action.setBadgeText({ tabId, text: badge.text });
    if (badge.text) await browser.action.setBadgeBackgroundColor({ tabId, color: badge.color });
    await browser.action.setTitle({ tabId, title: toolbarTitle(view) });
  } catch {
    /* 标签页已关闭 */
  }
}

/** 鼠标悬停在图标上时的提示。 */
function toolbarTitle(view: TabView): string {
  if (view.kind === 'local') return `${view.host} · 本地或内网地址`;
  if (view.kind !== 'ready') return 'IP 位置';
  const loc = view.location ? [view.location.country, view.location.city].filter(Boolean).join(' ') : '';
  return [
    view.host,
    view.ip ?? (view.loading ? '查询中…' : 'IP 未知'),
    loc,
    CONFIDENCE_LABEL[view.confidence],
    view.divergence?.hasDivergence ? '⚠ 有线路分歧' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

// ---------- 评估 ----------

const generation = new Map<number, number>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

/** 首次排队后最多等这么久就一定执行，避免页面不停加载新域名时评估被无限推迟。 */
const MAX_WAIT_MS = 3000;
const firstScheduledAt = new Map<number, number>();

function scheduleEvaluate(tabId: number, delay: number): void {
  const now = Date.now();
  const first = firstScheduledAt.get(tabId) ?? now;
  firstScheduledAt.set(tabId, first);
  clearTimeout(timers.get(tabId));
  timers.set(
    tabId,
    setTimeout(
      () => {
        timers.delete(tabId);
        firstScheduledAt.delete(tabId);
        void evaluate(tabId, false);
      },
      Math.max(0, Math.min(delay, first + MAX_WAIT_MS - now)),
    ),
  );
}

/** 这个标签页是否还没有与当前页面对应的、完整的结果。 */
function needsEvaluate(tabId: number): boolean {
  const v = state.views[tabId];
  const tab = state.tabs[tabId];
  if (!v || v.kind === 'idle' || !tab) return true;
  if (v.kind === 'ready') return v.loading || v.host !== tab.host;
  if (v.kind === 'local') return v.host !== tab.host;
  return false;
}

function resetTab(tabId: number, url: string): void {
  const host = hostOf(url);
  state.tabs[tabId] = { url, host, hosts: host ? [host] : [] };
  persistSoon();
}

function mihomoConfigured(): boolean {
  return settings.mihomoUrl.trim() !== '';
}

/** 读一次 mihomo 连接，合并到 state.routes，并返回这一次看到的结果。 */
async function pollRoutes(): Promise<Map<string, ObservedRoute>> {
  const fresh = await fetchRoutes(settings.mihomoUrl, settings.mihomoSecret);
  for (const [host, o] of fresh) {
    state.routes[host] = o.route;
    if (o.remoteIp) state.remoteIps[host] = o.remoteIp;
  }
  persistSoon();
  return fresh;
}

async function getTrace(host: string, routeName: string | undefined, force: boolean): Promise<TraceResult | undefined> {
  const now = Date.now();
  const cached = state.traceCache[host];
  if (!force && traceCacheValid(cached, routeName, now)) return cached.result;
  const failedAt = state.traceFailedAt[host];
  if (!force && failedAt !== undefined && now - failedAt < TRACE_TTL_MS) return undefined;

  const result = await fetchTrace(host);
  if (!result) {
    state.traceFailedAt[host] = now;
    return undefined;
  }
  delete state.traceFailedAt[host];
  state.traceCache[host] = { result, at: now, ...(routeName ? { routeName } : {}) };
  return result;
}

let echoing: Promise<EchoResult | undefined> | undefined;

/** 同一时间只发一个通用出口查询，并发的评估共用它的结果。 */
function getEcho(force: boolean): Promise<EchoResult | undefined> {
  if (echoing) return echoing;
  echoing = fetchEcho(force).finally(() => (echoing = undefined));
  return echoing;
}

async function fetchEcho(force: boolean): Promise<EchoResult | undefined> {
  const now = Date.now();
  if (!force && state.echo && now - state.echo.at < ECHO_TTL_MS) return state.echo;
  try {
    const { ip, location } = await geo.whoami();
    await rememberLocation(ip, location);
    let route: Route | undefined;
    if (mihomoConfigured()) {
      // 查询刚发出，连接通常还在；只认这一次看到的线路，不用旧记录。
      route = (await pollRoutes().catch(() => undefined))?.get(geo.host)?.route;
      if (route) state.nodeBook = nodeBookLearn(state.nodeBook, route.name, 'INTL', ip, now);
    }
    state.echo = { ip, location, at: now, ...(route ? { route } : {}) };
    return state.echo;
  } catch {
    return undefined;
  }
}

/** 同一条线路两次探测的最短间隔：探针走哪条线路由分流规则决定，短时间内重复探测多半还是学不到。 */
const PROBE_INTERVAL_MS = 60 * 1000;
/** 每条线路最近一次为它发起探测的时间 */
const probeAttempts = new Map<string, number>();
let probing: Promise<void> | undefined;

/**
 * 为还不知道出口 IP 的线路请求一组 IP 回显探针，再看探针各自走了哪条线路，记下"线路 → 出口 IP"。
 * - 正在探测时先等那一轮结束，而不是直接跳过：否则页面加载中连续触发的评估会在结果回来前给出"IP 未知"；
 * - 间隔按线路计算：刚切换的节点是新线路，会立刻探测，不受其他线路刚探测过的影响。
 */
async function probeRoutes(force: boolean, wanted: string[]): Promise<void> {
  if (probing) await probing;
  const now = Date.now();
  const todo = wanted.filter(
    (r) => nodeBookLookup(state.nodeBook, r, undefined, now).candidates.length === 0 &&
      (force || now - (probeAttempts.get(r) ?? 0) >= PROBE_INTERVAL_MS),
  );
  if (todo.length === 0 || probing) return probing;
  for (const r of todo) probeAttempts.set(r, now);
  probing = (async () => {
    const results = await runProbes();
    if (results.length === 0) return;
    const fresh = await pollRoutes().catch(() => undefined);
    if (!fresh) return;
    let learned = false;
    for (const { host, ip, region } of results) {
      const route = fresh.get(host)?.route;
      if (!route) continue;
      state.nodeBook = nodeBookLearn(state.nodeBook, route.name, region, ip, Date.now());
      learned = true;
    }
    if (learned) reevaluateUnknown();
  })().finally(() => (probing = undefined));
  return probing;
}

/** 学到新的线路出口 IP 后，让还显示"IP 未知"的标签页重新算一次。 */
function reevaluateUnknown(): void {
  for (const [id, v] of Object.entries(state.views)) {
    if (v.kind === 'ready' && !v.loading && !v.ip && v.route) scheduleEvaluate(Number(id), 100);
  }
}

/** 主机名的服务器在国内还是海外；拿不到服务器 IP 或查不到位置时返回 undefined。 */
async function siteRegion(host: string): Promise<Region | undefined> {
  const ip = state.remoteIps[host];
  if (!ip) return undefined;
  const loc = await locateCached(geo, ip).catch(() => undefined);
  if (!loc?.countryCode) return undefined;
  return loc.countryCode.toUpperCase() === 'CN' ? 'CN' : 'INTL';
}

async function evaluate(tabId: number, force: boolean): Promise<void> {
  await ready;
  const gen = (generation.get(tabId) ?? 0) + 1;
  generation.set(tabId, gen);
  const stale = () => generation.get(tabId) !== gen;

  const tab = state.tabs[tabId];
  if (!tab) return publish(tabId, { kind: 'idle' });
  if (!isWebUrl(tab.url)) return publish(tabId, { kind: 'unsupported', reason: '这个页面不是网站，无需查询' });
  const host = tab.host;
  if (isLocalHost(host)) return publish(tabId, { kind: 'local', host });

  // 先把"加载中"推出去，同一主机名时保留上一次的结果，避免闪烁。
  const prev = state.views[tabId];
  if (prev?.kind === 'ready' && prev.host === host) publish(tabId, { ...prev, loading: true });
  else
    publish(tabId, {
      kind: 'ready', host, loading: true, confidence: 'unconfirmed', source: 'none', edgeMismatch: false, updatedAt: Date.now(),
    });

  // 1. 线路
  let mihomoNote: string | undefined;
  let mihomoOk = false;
  if (mihomoConfigured()) {
    try {
      await pollRoutes();
      mihomoOk = true;
    } catch (e) {
      mihomoNote = e instanceof MihomoError ? e.message : 'mihomo 接口出错';
    }
  } else {
    mihomoNote = '未配置 Clash（mihomo）接口，无法查看线路分歧';
  }
  const primaryRoute = state.routes[host];

  // 2. Cloudflare trace
  const edge = state.hostInfo[host]?.edge;
  const trace = state.hostInfo[host]?.cf ? await getTrace(host, primaryRoute?.name, force) : undefined;
  const now = Date.now();
  if (trace && primaryRoute) {
    const region = edge?.countryCode === 'CN' ? 'CN' : 'INTL';
    state.nodeBook = nodeBookLearn(state.nodeBook, primaryRoute.name, region, trace.ip, now);
  }

  // 3. 通用出口 IP（只在没有 trace 时才需要）
  const echo = trace ? undefined : await getEcho(force);

  // 4. 还不知道出口 IP 的线路（主域名的，以及分歧线路的），用探针补上
  if (mihomoOk) {
    const wanted = computeDivergence(host, primaryRoute, tab.hosts, (h) => state.routes[h]).groups.map((g) => g.route.name);
    if (!trace && primaryRoute) wanted.unshift(primaryRoute.name);
    await probeRoutes(force, wanted);
  }
  if (stale()) return;

  // 主域名线路的出口 IP：国内外出口不同时，按服务器所在地区取
  let primaryRegion: Region | undefined;
  let primaryLookup = primaryRoute ? nodeBookLookup(state.nodeBook, primaryRoute.name, undefined, Date.now()) : undefined;
  if (!trace && primaryRoute && primaryLookup && !primaryLookup.ip && primaryLookup.candidates.length > 1) {
    primaryRegion = await siteRegion(host);
    if (primaryRegion) primaryLookup = nodeBookLookup(state.nodeBook, primaryRoute.name, primaryRegion, Date.now());
  }
  if (stale()) return;

  const decision = decide({
    ...(trace ? { trace } : {}),
    ...(primaryRoute ? { primaryRoute } : {}),
    ...(primaryLookup?.ip ? { nodeIp: primaryLookup.ip } : {}),
    // 查询服务的线路只代表去海外的出口，与主域名比对线路交给上面的按地区查找；这里只当兜底的通用出口 IP。
    ...(echo ? { echo: { ip: echo.ip } } : {}),
    ...(edge ? { edge } : {}),
  });

  // 5. IP 位置
  let location: IpLocation | undefined;
  let locationError: string | undefined;
  if (decision.ip) {
    try {
      location = await locateCached(geo, decision.ip, force);
    } catch (e) {
      locationError = e instanceof Error ? e.message : 'IP 位置查询失败';
      if (trace?.loc) location = { country: '', countryCode: trace.loc, region: '', city: '', isp: '', asn: '' };
    }
  }

  // 6. 线路分歧
  let divergence: DivergenceView | undefined;
  if (mihomoOk) {
    const d = computeDivergence(host, primaryRoute, tab.hosts, (h) => state.routes[h]);
    const routeIps: DivergenceView['routeIps'] = {};
    for (const g of d.groups) {
      const found = nodeBookLookup(state.nodeBook, g.route.name, undefined, Date.now());
      const list = found.ip ? [{ ip: found.ip }] : found.candidates;
      if (list.length === 0) continue;
      routeIps[g.route.name] = await Promise.all(
        list.map(async (c) => {
          const loc = await locateCached(geo, c.ip).catch(() => undefined);
          return { ...c, ...(loc ? { location: loc } : {}) };
        }),
      );
    }
    divergence = { ...d, routeIps };
  }
  if (stale()) return;
  persistSoon();

  const routeCountry = primaryRoute ? countryFromName(primaryRoute.name) : undefined;
  const view: ReadyView = {
    kind: 'ready',
    host,
    loading: false,
    confidence: decision.confidence,
    source: decision.source,
    ...(decision.ip ? { ip: decision.ip, ipVersion: ipVersion(decision.ip) } : {}),
    ...(location ? { location } : {}),
    ...(locationError ? { locationError } : {}),
    ...(primaryRoute ? { route: primaryRoute } : {}),
    ...(primaryRegion ? { siteRegion: primaryRegion } : {}),
    ...(!decision.ip && primaryLookup && primaryLookup.candidates.length > 1 ? { ipCandidates: primaryLookup.candidates } : {}),
    ...(routeCountry ? { routeCountry } : {}),
    ...(edge ? { edge } : {}),
    edgeMismatch: edgeMismatch(edge, location),
    ...(divergence ? { divergence } : {}),
    ...(mihomoNote ? { mihomoNote } : {}),
    updatedAt: Date.now(),
  };
  publish(tabId, view);
}

// ---------- 事件 ----------

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export default defineBackground(() => {
  // 顶层页面跳转：重新开始统计关联域名。单页应用站内路由不会触发 onCommitted。
  browser.webNavigation.onCommitted.addListener((d) => {
    if (d.frameId !== 0) return;
    void ready.then(() => {
      resetTab(d.tabId, d.url);
      // 稍等片刻，让页面的连接出现在 mihomo 连接列表里。
      scheduleEvaluate(d.tabId, 600);
    });
  });

  // 单页应用改了地址但主机名不变，只更新 URL。
  browser.webNavigation.onHistoryStateUpdated.addListener((d) => {
    if (d.frameId !== 0) return;
    void ready.then(() => {
      const tab = state.tabs[d.tabId];
      if (tab) tab.url = d.url;
    });
  });

  // 收集关联域名
  browser.webRequest.onBeforeRequest.addListener(
    (d) => {
      if (d.tabId < 0 || d.type === 'main_frame') return undefined;
      const host = hostOf(d.url);
      void ready.then(() => {
        const tab = state.tabs[d.tabId];
        if (!host || !tab || tab.hosts.includes(host)) return;
        tab.hosts.push(host);
        persistSoon();
        scheduleEvaluate(d.tabId, 1500);
      });
      return undefined;
    },
    { urls: ['http://*/*', 'https://*/*'] },
  );

  // 从响应头识别 Cloudflare 和 CDN 机房
  browser.webRequest.onHeadersReceived.addListener(
    (d) => {
      const host = hostOf(d.url);
      if (!host) return undefined;
      const headers = normalizeHeaders(d.responseHeaders);
      const cf = isCloudflare(headers);
      const edge = parseCdnEdge(headers);
      void ready.then(() => {
        const prev = state.hostInfo[host];
        const next = { cf: cf || (prev?.cf ?? false), ...(edge ? { edge } : prev?.edge ? { edge: prev.edge } : {}) };
        state.hostInfo[host] = next;
        // 主域名第一次被识别为 Cloudflare 时，立刻重新评估以便拿 trace。
        if (d.type === 'main_frame' && d.tabId >= 0 && cf && !prev?.cf) scheduleEvaluate(d.tabId, 300);
        persistSoon();
      });
      return undefined;
    },
    { urls: ['http://*/*', 'https://*/*'] },
    ['responseHeaders'],
  );

  // 兜底：预渲染、从缓存恢复等情况下可能收不到 onCommitted，页面加载完成时补一次。
  browser.tabs.onUpdated.addListener((tabId, info, tab) => {
    if (info.status !== 'complete' || !tab.url) return;
    const url = tab.url;
    void ready.then(() => {
      const known = state.tabs[tabId];
      if (!known || known.host !== hostOf(url)) resetTab(tabId, url);
      else known.url = url;
      if (needsEvaluate(tabId) && !timers.has(tabId)) scheduleEvaluate(tabId, 300);
    });
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    void ready.then(() => {
      delete state.tabs[tabId];
      delete state.views[tabId];
      persistSoon();
    });
  });

  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== PORT_NAME) return;
    let tabId: number | undefined;
    port.onMessage.addListener((raw: unknown) => {
      const msg = raw as ClientMessage;
      if (msg.type === 'subscribe') {
        tabId = msg.tabId ?? port.sender?.tab?.id;
        if (tabId === undefined) return;
        const set = subscribers.get(tabId) ?? new Set();
        set.add(port);
        subscribers.set(tabId, set);
        const id = tabId;
        void ready.then(async () => {
          // 已打开但插件启动前就加载的标签页，用当前 URL 补一份状态。
          if (!state.tabs[id]) {
            const t = await browser.tabs.get(id).catch(() => undefined);
            if (t?.url) state.tabs[id] = { url: t.url, host: hostOf(t.url), hosts: [hostOf(t.url)].filter(Boolean) };
          }
          const v = state.views[id];
          if (v) port.postMessage({ type: 'view', view: v } satisfies ServerMessage);
          if (needsEvaluate(id)) void evaluate(id, false);
        });
      } else if (msg.type === 'refresh' && tabId !== undefined) {
        void evaluate(tabId, true);
      }
    });
    port.onDisconnect.addListener(() => {
      if (tabId !== undefined) subscribers.get(tabId)?.delete(port);
    });
  });

  onSettingsChanged((s) => {
    const mihomoChanged = !settings || s.mihomoUrl !== settings.mihomoUrl || s.mihomoSecret !== settings.mihomoSecret;
    settings = s;
    if (mihomoChanged) for (const id of Object.keys(state.tabs)) scheduleEvaluate(Number(id), 100);
  });
});
