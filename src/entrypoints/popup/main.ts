import { browser } from 'wxt/browser';
import { PORT_NAME, type ClientMessage, type ServerMessage } from '../../core/messages';
import type { TabView } from '../../core/view';
import { STYLES, h, renderView } from '../../ui/render';

const style = document.createElement('style');
style.textContent = `${STYLES}
html, body { margin: 0; }
body { width: 340px; background: var(--bg); }
.ipv-root { padding: 12px 14px; }
.foot { display: flex; justify-content: flex-end; padding: 0 14px 10px; }
.foot a { color: var(--muted); font-size: 12px; text-decoration: none; }
.foot a:hover { text-decoration: underline; }`;
document.head.append(style);
document.body.classList.add('ipv-root');

const app = document.getElementById('app')!;
const port = browser.runtime.connect({ name: PORT_NAME });
const send = (m: ClientMessage) => port.postMessage(m);

function draw(view: TabView | undefined): void {
  const settings = h('a', { href: '#' }, '设置');
  settings.addEventListener('click', (e) => {
    e.preventDefault();
    void browser.runtime.openOptionsPage();
  });
  app.replaceChildren(renderView(view, { onRefresh: () => send({ type: 'refresh' }) }), h('div', { class: 'foot' }, settings));
}

draw(undefined);
port.onMessage.addListener((raw: unknown) => {
  const msg = raw as ServerMessage;
  if (msg.type === 'view') draw(msg.view);
});

const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
if (tab?.id !== undefined) send({ type: 'subscribe', tabId: tab.id });
