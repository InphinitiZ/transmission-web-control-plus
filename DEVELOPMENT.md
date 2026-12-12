# 本地开发

使用 Node.js 24 和 npm。首次在干净的工作目录运行 `npm ci`，随后运行 `npm run check`。日常修改不需要运行 Transmission、Docker 或安装脚本。

| 命令 | 验证内容 |
| --- | --- |
| `npm test` | 加载未压缩源码，检查 RPC 会话协商、过期重试、首次加载、增量刷新与任务移除。 |
| `npm run build` | 在临时目录构建，成功后替换 `dist/`。入口脚本与样式使用文件内容的 SHA-256 前 12 位更新缓存参数。 |
| `npm run test:dist` | 独立构建第二份静态包，比较文件清单与哈希，检查语言包、表格定义和入口资源，并在 jsdom 内渲染两端的任务列表。 |
| `npm run check` | 按上述顺序运行全部步骤。 |

## 修改和调试

1. 将回归用例放在 `test/source.test.mjs` 或 `test/dist.test.mjs`，先让它在旧行为下失败。模拟 RPC 定义在 `test/rpc.mjs`，仅使用虚构的地址和数据。未注册的 RPC 方法会让测试失败。
2. 修改 `src/tr-web-control/script/` 中的源码。构建会重新生成 `public`、`transmission`、`transmission.torrents`、`system`、`system.mobile` 的压缩文件。请勿手工编辑 `dist/` 或 `src/.../script/min/`。
3. 运行 `npm run check`。两端共用全局变量，部分模板依赖动态表达式，esbuild 只压缩空白并保留标识符。FileSaver、EasyUI、jQuery 等第三方文件保持原样。
4. 需要联机测试时，将独立测试实例的 `TRANSMISSION_WEB_HOME` 指向 `dist/` 的绝对路径，访问该实例的 `/transmission/web/`。直接双击 HTML 无法提供所需的同源 RPC。联机验证使用虚构的 Tracker 地址、隔离的下载目录和测试账号。

## 上游基线

基线为 [归档分支 054e2ed](https://github.com/ronggang/transmission-web-control/commit/054e2edf7ee1ec859cec3ee5661a550481321a27)，对照版本为 [v1.6.1-update1](https://github.com/ronggang/transmission-web-control/releases/tag/v1.6.1-update1)。两者有 44 个文件不同。可用 `git diff v1.6.1-update1 upstream/master -- src/tr-web-control/script` 查看脚本变化。

上游两个 HTML 入口直接加载仓库内的压缩文件。对比原版和本次重建后两个入口的 `system`、`transmission` 和 `transmission.torrents` 方法，桌面端新增可用的 `expandIpInfoUrl`，未发现丢失的方法。对应 [#638](https://github.com/ronggang/transmission-web-control/issues/638) 的 URL 展开逻辑已有测试。原始 `src/` 仍可用于对照。

## 测试边界

测试使用发布包中的实际脚本和 jQuery 请求流程，通过内存传输层响应会话、统计、磁盘空间及任务列表请求。模拟服务不会连接外部地址。jsdom 没有可视窗口，移动端测试模拟了媒体查询支持和滚动接口。浏览器排版、触控、真实守护进程、安装与回退另按[测试矩阵](DEVELOPMENT_PLAN.md)验证。
