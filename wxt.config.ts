import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  manifest: {
    name: 'IP 位置 · 站点视角',
    description: '显示当前网站看到的你的 IP 与位置，并提示分流线路分歧',
    permissions: ['webRequest', 'webNavigation', 'storage', 'tabs'],
    host_permissions: ['<all_urls>'],
  },
});
