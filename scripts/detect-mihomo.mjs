#!/usr/bin/env node
// 找到本机 mihomo（Clash）外部控制接口的地址和密钥，并实际连一次确认可用。
//
//   node scripts/detect-mihomo.mjs          只检测，打印结果
//   node scripts/detect-mihomo.mjs --write  检测成功后写入 .env.local（构建时作为插件默认设置）
//
// 退出码：0 找到可用接口；1 没找到（会打印原因和下一步该怎么做）。
// 不依赖任何第三方包；密钥在输出中会被打码。

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOME = homedir();
const VERGE = 'io.github.clash-verge-rev.clash-verge-rev';

function candidateFiles() {
  const p = platform();
  const appData = process.env.APPDATA ?? join(HOME, 'AppData', 'Roaming');
  const dataDirs =
    p === 'darwin'
      ? [join(HOME, 'Library', 'Application Support')]
      : p === 'win32'
        ? [appData]
        : [process.env.XDG_DATA_HOME ?? join(HOME, '.local', 'share'), process.env.XDG_CONFIG_HOME ?? join(HOME, '.config')];
  const files = [];
  for (const d of dataDirs) {
    // Clash Verge Rev：clash-verge.yaml 是用户覆盖项，config.yaml 是生成的配置
    files.push(join(d, VERGE, 'clash-verge.yaml'), join(d, VERGE, 'config.yaml'));
    // Mihomo Party
    files.push(join(d, 'mihomo-party', 'work', 'config.yaml'), join(d, 'mihomo-party', 'mihomo.yaml'));
  }
  // ClashX Meta、命令行 mihomo 等
  for (const name of ['clash.meta', 'mihomo', 'clash']) files.push(join(HOME, '.config', name, 'config.yaml'));
  return [...new Set(files)];
}

/** 只读顶层的 external-controller / secret 两个键，足够用，不必引入 YAML 解析器。 */
function readKeys(file) {
  const text = readFileSync(file, 'utf8');
  const get = (key) => {
    const m = text.match(new RegExp(`^${key}:[ \\t]*(.*)$`, 'm'));
    if (!m) return undefined;
    return m[1].replace(/\s+#.*$/, '').trim().replace(/^(['"])(.*)\1$/, '$2');
  };
  return { controller: get('external-controller'), secret: get('secret') };
}

function toUrl(controller) {
  if (!controller) return undefined;
  const c = controller.replace(/^0\.0\.0\.0/, '127.0.0.1').replace(/^:/, '127.0.0.1:');
  return /^https?:\/\//.test(c) ? c : `http://${c}`;
}

async function probe(url, secret) {
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/version`, {
      headers: secret ? { Authorization: `Bearer ${secret}` } : {},
      signal: AbortSignal.timeout(1500),
    });
    if (res.status === 401) return { ok: false, reason: '密钥不对' };
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const body = await res.json();
    return { ok: true, version: body.version ?? 'unknown' };
  } catch {
    return { ok: false, reason: '连不上' };
  }
}

const mask = (s) => (!s ? '(无)' : s.length <= 4 ? '****' : `${s.slice(0, 2)}****${s.slice(-2)}`);

async function main() {
  const write = process.argv.includes('--write');
  const found = [];
  for (const file of candidateFiles()) {
    if (!existsSync(file)) continue;
    try {
      found.push({ file, ...readKeys(file) });
    } catch (e) {
      found.push({ file, error: e.message });
    }
  }

  // 候选组合：配置文件里写的地址 + 常见默认端口，各自搭配找到的每个密钥（含空密钥）。
  const secrets = [...new Set(found.map((f) => f.secret).filter((s) => s !== undefined).concat(['']))];
  const urls = [
    ...found.map((f) => toUrl(f.controller)).filter(Boolean),
    'http://127.0.0.1:9097',
    'http://127.0.0.1:9090',
    'http://127.0.0.1:9093',
  ];
  const tried = [];
  for (const url of [...new Set(urls)]) {
    for (const secret of secrets) {
      const r = await probe(url, secret);
      tried.push({ url, secret: mask(secret), result: r.ok ? `成功（${r.version}）` : r.reason });
      if (r.ok) {
        console.log(`✔ 找到可用的 mihomo 接口：${url.replace(/^http:\/\//, "")}  密钥：${mask(secret)}  版本：${r.version}`);
        if (write) writeEnv(url.replace(/^http:\/\//, ''), secret);
        return 0;
      }
      if (r.reason === '连不上') break; // 端口不通，换密钥也没用
    }
  }

  console.log('✘ 没有找到可用的 mihomo 接口。');
  console.log('\n读到的配置文件：');
  if (found.length === 0) console.log('  （没有找到 Clash Verge / Mihomo Party / ClashX Meta 的配置文件）');
  for (const f of found) {
    console.log(`  ${f.file}`);
    console.log(f.error ? `    读取失败：${f.error}` : `    external-controller: ${f.controller || '(空)'}  secret: ${mask(f.secret)}`);
  }
  console.log('\n尝试过的组合：');
  for (const t of tried) console.log(`  ${t.url}  密钥 ${t.secret} → ${t.result}`);
  console.log(
    '\n下一步：请用户在代理客户端里打开“外部控制”（Clash Verge：设置 → 外部控制），然后重新运行本脚本。' +
      '\n如果用户没有使用 Clash 类代理，可以跳过这一步，插件照样能用，只是没有线路分歧功能。',
  );
  return 1;
}

function writeEnv(url, secret) {
  const file = join(ROOT, '.env.local');
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/) : [];
  const set = (key, value) => {
    const i = lines.findIndex((l) => l.startsWith(`${key}=`));
    if (i >= 0) lines[i] = `${key}=${value}`;
    else lines.push(`${key}=${value}`);
  };
  set('WXT_MIHOMO_URL', url);
  set('WXT_MIHOMO_SECRET', secret);
  if (!lines.some((l) => l.startsWith('WXT_OVERLAY_ENABLED='))) lines.push('WXT_OVERLAY_ENABLED=false');
  writeFileSync(file, lines.filter((l, i) => l !== '' || i < lines.length - 1).join('\n') + '\n');
  console.log(`已写入 ${file}，重新构建（pnpm build）后生效。`);
}

process.exit(await main());
