# 给 Agent 的安装配置流程

用户把这个仓库交给你，是想让插件在他的浏览器里**真正跑起来**。按顺序完成下面 6 步，每一步都要达到“完成标准”再进入下一步。有两步必须由用户亲手操作（在代理客户端里开开关、在浏览器里加载插件），这两处要把操作说得足够具体，让用户照着点就行。

## 1. 检查环境

需要 Node.js ≥ 20 和 pnpm。没有 pnpm 时运行 `corepack enable`；corepack 不可用时运行 `npm i -g pnpm`。

**完成标准**：`node -v` 显示 ≥ 20，`pnpm -v` 有输出。

## 2. 获取代码并安装依赖

仓库还没在本地时，先 `git clone https://github.com/SoulZhong/site-ip-location.git` 并进入目录，然后运行 `pnpm install`。

在中国大陆，你的 shell 可能不走用户的系统代理，`git clone` 或 `pnpm install` 会超时。遇到这种情况，给命令加上代理环境变量重试，例如 `HTTPS_PROXY=http://127.0.0.1:7890`（端口以用户代理客户端的“混合端口”为准）。

**完成标准**：`pnpm install` 退出码为 0。

## 3. 连接用户的 Clash（mihomo）

这一步让插件能看到每个域名走的线路。先问用户两件事：

- 是否在用 Clash 类代理（Clash Verge、Mihomo Party、ClashX Meta 等）。不用的话跳过检测，直接到第 4 步。
- 是否要默认开启网页浮层（右下角的小面板）。默认是关闭的。

用 Clash 类代理的，运行：

```bash
node scripts/detect-mihomo.mjs --write
```

脚本会读代理客户端的配置文件，实际连一次接口确认能用，再把地址和密钥写进 `.env.local`。`.env.local` 已在 gitignore 里，不会被提交。

- 退出码 0：完成。
- 退出码 1，且输出里 `external-controller` 为空或者“连不上”：说明外部控制接口没开。请用户在客户端里打开（Clash Verge 在**设置 → 外部控制**），打开后重新运行脚本。
- 退出码 1，且结果是“密钥不对”：请用户在同一个设置页里看密钥，你手动写进 `.env.local` 的 `WXT_MIHOMO_SECRET`。

用户要开浮层的，把 `.env.local` 里的 `WXT_OVERLAY_ENABLED` 设为 `true`；文件不存在就照 `.env.example` 新建。

**完成标准**：脚本退出码为 0；或者用户明确表示不用 Clash 或不想配置。

## 4. 构建

```bash
pnpm build
```

**完成标准**：`.output/chrome-mv3/manifest.json` 存在。如果第 3 步写了接口地址，`grep -rl "127.0.0.1" .output/chrome-mv3` 能找到包含该地址的文件，说明配置已经打进包里。

## 5. 让用户在浏览器里加载插件

这一步浏览器不允许程序代劳，必须由用户手动完成。你先帮用户把要用的东西准备好：

- 在文件管理器里打开构建目录：macOS 用 `open .output/chrome-mv3`，Windows 用 `explorer .output\chrome-mv3`；
- 打开扩展页：macOS 用 `open -a "Google Chrome" chrome://extensions`，Edge 对应的地址是 `edge://extensions`。

然后把下面这段话**连同目录的绝对路径**一起告诉用户：

> 1. 打开扩展页右上角的“开发者模式”。
> 2. 点“加载已解压的扩展程序”，选择 `<绝对路径>/.output/chrome-mv3`。
> 3. 点浏览器工具栏的拼图图标，把“IP 位置 · 站点视角”固定到工具栏上。
>
> 如果之前装过这个插件，只需在扩展页上点它卡片上的刷新按钮。

**完成标准**：用户确认插件已经出现在扩展页上，且没有红色的“错误”按钮。如果有，请用户点开，把报错原文贴给你。

## 6. 跟用户一起验证

请用户打开 `https://www.cloudflare.com/`，等页面加载完，看工具栏插件图标：

- 图标应该变成一面**国旗**。Windows 等画不出彩色国旗的系统上，会是默认图标加上两位国家代码的角标。
- 点开图标，弹窗里应该显示 IP、位置和“已确认”，这表示拿到了 Cloudflare 直接返回的站点视角 IP。配了 Clash 的话，还会有一行“线路”。

**完成标准**：用户确认看到了以上内容。没看到的话，按下面的排查表处理。

## 排查

| 现象 | 原因与处理 |
|---|---|
| 图标一直是默认图标，弹窗提示“IP 位置查询太频繁” | ip-api.com 免费版每分钟限 45 次，等一分钟后点弹窗里的“刷新” |
| 弹窗里线路分歧一栏写“连不上 mihomo 接口” | 代理客户端没开或者外部控制被关了，重新运行第 3 步的脚本确认 |
| 弹窗里写“mihomo 接口密钥不正确” | 密钥变了。可以让用户在插件设置页（弹窗右下角的“设置”）里直接改，也可以重新走第 3、4 步 |
| 已经在设置页保存过，改 `.env.local` 再构建却没生效 | `.env.local` 只提供默认值，用户在设置页保存过的值优先。让用户在设置页里改，或者移除插件后重新加载 |
| cloudflare.com 的弹窗里可信度不是“已确认” | 网站拦截了 `/cdn-cgi/trace` 请求，或者网络异常。换一个接了 Cloudflare 的网站试，比如 `https://chatgpt.com/` |

## 更新插件

`git pull`，`pnpm install`，`pnpm build`，然后请用户在扩展页上点插件卡片的刷新按钮。
