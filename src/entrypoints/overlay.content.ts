import { browser, type Browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { PORT_NAME, type ClientMessage, type ServerMessage } from '../core/messages';
import { flagEmoji } from '../core/net';
import { CONFIDENCE_LABEL, type TabView } from '../core/view';
import { loadSettings, onSettingsChanged } from '../services/settings';
import { STYLES, countryCodeOf, dot, h, renderView } from '../ui/render';

const OVERLAY_STYLES = `
.wrap { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; max-width: 340px;
  border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 6px 24px rgba(0,0,0,.18); overflow: hidden; }
.bar { display: flex; align-items: center; gap: 6px; padding: 5px 8px; cursor: grab; user-select: none; white-space: nowrap; }
.bar:active { cursor: grabbing; }
.bar .ip { font: 600 12px ui-monospace, Menlo, monospace; }
.bar .tools { margin-left: auto; padding-left: 6px; display: flex; align-items: center; gap: 2px; }
.bar .x { border: 0; background: none; color: var(--muted); cursor: pointer; font-size: 14px; padding: 0 4px; border-radius: 4px; }
.bar .x:hover { background: var(--soft); color: var(--fg); }
.bar .collapse { font-size: 12px; }
.panel { border-top: 1px solid var(--line); padding: 10px 12px; max-height: 60vh; overflow: auto; }
`;

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_idle',
  async main() {
    let mounted: { host: HTMLElement; port: Browser.runtime.Port } | null = null;
    let hiddenForPage = false;

    const mount = () => {
      if (mounted || hiddenForPage) return;
      const host = document.createElement('ip-location-overlay');
      const shadow = host.attachShadow({ mode: 'closed' });
      const style = document.createElement('style');
      style.textContent = STYLES + OVERLAY_STYLES;
      const wrap = h('div', { class: 'wrap ipv-root' });
      shadow.append(style, wrap);
      document.documentElement.append(host);

      const port = browser.runtime.connect({ name: PORT_NAME });
      const send = (m: ClientMessage) => port.postMessage(m);
      let view: TabView | undefined;
      let expanded = false;
      let dragged = false;

      const draw = () => {
        const bar = h('div', { class: 'bar', title: expanded ? '拖动可移动' : '点击展开，拖动可移动' });
        if (view?.kind === 'ready') {
          bar.append(
            h('span', null, flagEmoji(countryCodeOf(view))),
            h('span', { class: 'ip' }, view.ip ?? (view.loading ? '查询中…' : 'IP 未知')),
            h('span', { title: CONFIDENCE_LABEL[view.confidence] }, dot(view.confidence)),
          );
          if (view.divergence?.hasDivergence) bar.append(h('span', { title: '有关联域名走了不同线路' }, '⚠'));
        } else if (view?.kind === 'local') {
          bar.append(h('span', null, '🏠 本地'));
        } else {
          bar.append(h('span', { class: 'ip' }, '…'));
        }
        const tools = h('span', { class: 'tools' });
        if (expanded) {
          const collapse = h('button', { class: 'x collapse', title: '收起' }, '收起 ▾');
          collapse.addEventListener('click', (e) => {
            e.stopPropagation();
            expanded = false;
            draw();
          });
          tools.append(collapse);
        }
        const close = h('button', { class: 'x', title: '在此页面隐藏' }, '×');
        close.addEventListener('click', (e) => {
          e.stopPropagation();
          hiddenForPage = true;
          unmount();
        });
        tools.append(close);
        bar.append(tools);
        bar.addEventListener('click', () => {
          if (dragged) return;
          expanded = !expanded;
          draw();
        });
        enableDrag(bar, wrap, () => (dragged = true), () => setTimeout(() => (dragged = false)));

        const children: Node[] = [bar];
        if (expanded) {
          const panel = h('div', { class: 'panel' });
          panel.append(renderView(view, { onRefresh: () => send({ type: 'refresh' }) }));
          children.push(panel);
        }
        wrap.replaceChildren(...children);
      };

      port.onMessage.addListener((raw: unknown) => {
        const msg = raw as ServerMessage;
        if (msg.type === 'view') {
          view = msg.view;
          draw();
        }
      });
      port.onDisconnect.addListener(() => unmount());
      send({ type: 'subscribe' });
      draw();
      mounted = { host, port };
    };

    const unmount = () => {
      if (!mounted) return;
      try {
        mounted.port.disconnect();
      } catch {
        /* 已断开 */
      }
      mounted.host.remove();
      mounted = null;
    };

    if ((await loadSettings()).overlayEnabled) mount();
    onSettingsChanged((s) => (s.overlayEnabled ? mount() : unmount()));
  },
});

/** 拖动浮层；移动超过几像素才算拖动，避免与点击冲突。 */
function enableDrag(handle: HTMLElement, box: HTMLElement, onDragStart: () => void, onDragEnd: () => void): void {
  handle.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = box.getBoundingClientRect();
    const [sx, sy] = [e.clientX, e.clientY];
    let moving = false;
    const move = (ev: PointerEvent) => {
      const [dx, dy] = [ev.clientX - sx, ev.clientY - sy];
      if (!moving && Math.hypot(dx, dy) < 4) return;
      if (!moving) {
        moving = true;
        onDragStart();
      }
      const left = Math.min(Math.max(0, rect.left + dx), window.innerWidth - rect.width);
      const top = Math.min(Math.max(0, rect.top + dy), window.innerHeight - 30);
      Object.assign(box.style, { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' });
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      if (moving) onDragEnd();
    };
    handle.setPointerCapture(e.pointerId);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  });
}
