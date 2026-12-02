import { loadSettings, saveSettings, SUGGESTED_MIHOMO_URL } from '../../services/settings';
import { testMihomo } from '../../services/mihomo';
import { STYLES, h } from '../../ui/render';

const style = document.createElement('style');
style.textContent = `${STYLES}
html, body { margin: 0; }
body { background: var(--soft); }
.page { max-width: 560px; margin: 32px auto; padding: 0 16px; }
.card { background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 16px 18px; margin-bottom: 16px; }
h1 { font-size: 20px; margin: 0 0 16px; }
h2 { font-size: 15px; margin: 0 0 8px; }
label { display: block; margin-top: 10px; font-weight: 600; }
input[type=text], input[type=password] { width: 100%; margin-top: 4px; padding: 6px 8px; border: 1px solid var(--line);
  border-radius: 6px; background: var(--soft); color: var(--fg); font: 13px ui-monospace, Menlo, monospace; }
.actions { display: flex; gap: 8px; align-items: center; margin-top: 12px; }
.ok { color: var(--c-confirmed); } .err { color: #dc2626; }
.check { display: flex; gap: 8px; align-items: center; font-weight: normal; }
code { background: var(--soft); padding: 0 4px; border-radius: 4px; }`;
document.head.append(style);
document.body.classList.add('ipv-root');

const s = await loadSettings();

const url = h('input', { type: 'text', placeholder: SUGGESTED_MIHOMO_URL, value: s.mihomoUrl }) as HTMLInputElement;
const secret = h('input', { type: 'password', placeholder: '没有设置密钥可留空', value: s.mihomoSecret }) as HTMLInputElement;
const status = h('span', null);
const saveBtn = h('button', { class: 'ipv-btn' }, '保存');
const testBtn = h('button', { class: 'ipv-btn' }, '测试连接');

function show(text: string, ok: boolean): void {
  status.className = ok ? 'ok' : 'err';
  status.textContent = text;
}

saveBtn.addEventListener('click', async () => {
  await saveSettings({ mihomoUrl: url.value.trim(), mihomoSecret: secret.value });
  show('已保存', true);
});
testBtn.addEventListener('click', async () => {
  const base = url.value.trim() || SUGGESTED_MIHOMO_URL;
  show('连接中…', true);
  try {
    show(`连接成功（mihomo ${await testMihomo(base, secret.value)}）`, true);
  } catch (e) {
    show(e instanceof Error ? e.message : String(e), false);
  }
});

const overlay = h('input', { type: 'checkbox' }) as HTMLInputElement;
overlay.checked = s.overlayEnabled;
overlay.addEventListener('change', () => void saveSettings({ overlayEnabled: overlay.checked }));

const help = h('div', { class: 'ipv-note' });
help.innerHTML =
  '在 Clash Verge 中打开 <b>设置 → 外部控制</b>，把“外部控制器监听地址”（如 <code>127.0.0.1:9097</code>）和密钥原样填到下面。' +
  '配置后插件才能知道每个域名走的是哪条线路，并显示线路分歧。留空则不使用。';

document.getElementById('app')!.append(
  h('div', { class: 'page' },
    h('h1', null, 'IP 位置 · 设置'),
    h('div', { class: 'card' },
      h('h2', null, 'Clash（mihomo）外部控制接口'),
      help,
      h('label', null, '接口地址', url),
      h('label', null, '密钥', secret),
      h('div', { class: 'actions' }, saveBtn, testBtn, status)),
    h('div', { class: 'card' },
      h('h2', null, '网页浮层'),
      h('label', { class: 'check' }, overlay, '在网页右下角显示浮层'),
      h('div', { class: 'ipv-note' }, '浮层默认收起，可拖动，也可以在当前页面临时隐藏。'))),
);
