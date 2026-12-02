# site-ip-location

Chrome / Edge（MV3）浏览器插件，用来显示当前网站看到的用户 IP 和位置，即“站点视角 IP”。术语以 `GLOSSARY.md` 为准。

## 安装配置

用户让你“安装 / 配置 / 更新这个插件”时，按 `docs/agent-setup.md` 一步一步执行。

## 开发

- 改行为之前先读 `GLOSSARY.md` 和 `docs/adr/`。新出现的术语写进 `GLOSSARY.md`；难以撤回的取舍写成新的 ADR。
- `src/core/` 只放纯逻辑，不引用 `wxt/browser`，每个改动都配上 Vitest 测试。浏览器 API 和网络调用放在 `src/services/` 与 `src/entrypoints/`。
- 交付前 `pnpm test && pnpm compile && pnpm build` 全部通过。
