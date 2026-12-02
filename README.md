# site-ip-location

一个 Chrome / Edge 浏览器插件：显示**当前网站看到的你的 IP 和位置**（站点视角 IP），并标出这个结论有多可信。配合 Clash（mihomo）使用时，还能看出页面里哪些域名走了和主站不同的分流线路。

## 让 AI Agent 帮你装

如果你在用 Claude Code、Codex、Cursor 这类编程 Agent，把下面这段话发给它就行：

> 请按照 https://github.com/SoulZhong/site-ip-location 仓库里 `docs/agent-setup.md` 的步骤，帮我安装并配置好这个浏览器插件。

Agent 会检查环境、构建插件、自动找到你的 Clash 接口地址和密钥并写进配置。最后只有两件事需要你自己动手：在 Clash 里打开“外部控制”（如果还没开），以及在浏览器扩展页加载插件。Agent 会告诉你具体怎么点。

## 为什么需要它

普通的“查我的 IP”插件，问的是某个固定的查询服务。开了按域名分流的代理之后，那个查询服务走的线路可能和你正在看的网站不一样。比如 ChatGPT 走美国节点、查询服务走香港节点、页面里的某个 CDN 走直连，这时查询服务看到的 IP 就不是 ChatGPT 看到的 IP。

这个插件要回答的是：**此刻这个网站把我当成哪个 IP、在哪儿？**

## 功能

- **工具栏图标**：直接显示当前网站看到的 IP 所在国家的国旗，保持国旗本身的长宽比。鼠标悬停可以看到 IP、位置、可信度和是否有线路分歧。系统画不出彩色国旗时（比如 Windows），退回用角标显示国家代码。
- **弹窗**：IP（标注 v4/v6）、国家/城市、运营商/ASN、可信度及来源、所走线路、CDN 机房。CDN 机房和 IP 位置不在同一国家/地区时给出提示。
- **线路分歧**（需配置 mihomo 接口）：按线路分组列出走了不同线路的关联域名，以及这些线路的出口 IP（如果之前记录过）。
- **网页浮层**（可选，默认关闭）：右下角显示一行摘要，点开查看详情，可拖动，也可在当前页面临时隐藏。

## 怎么判断站点视角 IP

浏览器插件没法直接知道网站服务器看到了什么，所以插件按可靠程度依次尝试几种方式，并如实标出可信度：

| 可信度 | 来源 |
|---|---|
| 🟢 已确认 | 网站接入了 Cloudflare 时，请求该网站的 `/cdn-cgi/trace`，由网站自己告诉你 |
| 🔵 高可信 | mihomo 显示查询服务与该网站走同一条线路，或者有该线路最近记录的出口 IP |
| 🟡 推测 | 只知道线路（节点名），或者只有 CDN 机房位置 |
| ⚪ 未确认 | 只有通用出口 IP，可能和该网站看到的不同 |

设计取舍见 [`docs/adr/0001-layered-site-observed-ip-detection.md`](docs/adr/0001-layered-site-observed-ip-detection.md)，术语见 [`GLOSSARY.md`](GLOSSARY.md)。

## 安装

需要 Node.js 20+ 和 pnpm。

```bash
pnpm install
pnpm build
```

然后在 Chrome 打开 `chrome://extensions`，打开右上角的“开发者模式”，点“加载已解压的扩展程序”，选择 `.output/chrome-mv3` 目录。

开发时可以用 `pnpm dev`，改代码后插件会自动重新加载。

## 配置 Clash（mihomo）接口（可选）

不配置也能用，只是看不到线路，也就没有线路分歧，可信度一般停在“已确认”或“未确认”。

1. 在 Clash Verge 中打开 **设置 → 外部控制**。
2. 任选一种方式把接口地址和密钥交给插件：
   - **构建前自动写入**：运行 `pnpm detect-mihomo --write`，脚本会找到地址和密钥并写进 `.env.local`，然后重新 `pnpm build`；
   - **装好后手动填写**：点插件弹窗右下角的“设置”，把 Clash 里的“外部控制器监听地址”（如 `127.0.0.1:9097`）和密钥原样填进去，点“测试连接”。

其他基于 mihomo / Clash Meta 内核的客户端（ClashX Meta、Mihomo Party 等）的外部控制接口格式相同，理论上也能用。

## 准确性的边界

- “已确认”只代表那一刻、那个主域名的结果。如果策略组是负载均衡，或者节点的出口 IP 会轮换，不同连接可能用不同的 IP。
- IP 位置来自第三方数据库（目前是 ip-api.com），可能和网站自己判断的不一样，比如 Netflix 用的是自己的数据库。
- 线路是从 mihomo 的连接列表里读的，连接已经断开的域名可能抓不到，会算作“没捕获到线路”。

## 隐私

插件不收集、不上传任何数据。它会发出这几种网络请求：

- 向当前网站发 `https://<主机名>/cdn-cgi/trace`，只在确认网站接入了 Cloudflare 时才发；
- 向 `ip-api.com` 查询 IP 位置，以及你的通用出口 IP。注意**免费版只支持 HTTP，且仅限非商业用途**；
- 向你配置的本机 mihomo 接口读取连接列表。

所有缓存都只存在浏览器本地。

## 开发

```bash
pnpm test      # 单元测试（Vitest）
pnpm compile   # 类型检查
pnpm build     # 构建到 .output/chrome-mv3
```

代码结构：

- `src/core/`：纯逻辑，没有浏览器依赖，全部有单元测试。包括 trace 和 CDN 响应头解析、可信度判断、线路分歧分组、缓存规则。
- `src/services/`：对网络和存储的薄封装，包括 mihomo 接口、ip-api、trace 请求、设置。
- `src/entrypoints/`：后台 Service Worker、弹窗、设置页、网页浮层。
- `src/ui/render.ts`：弹窗和浮层共用的渲染代码。

## 许可证

[AGPL-3.0](LICENSE)
