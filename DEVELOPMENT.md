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

## 在 Docker 里测试两套 Transmission

安装 Docker Compose v2 或更新版本，确认本机 9405、9415 端口空闲。首次运行会下载镜像，从[官方发布包](https://github.com/transmission/transmission/releases/tag/4.1.5)校验并编译 4.1.5。4.0.5 使用固定摘要的 LinuxServer 镜像，直接运行守护进程。

```sh
npm run lab:up
npm run test:lab
```

| 版本 | RPC | 桌面端 | 移动端 |
| --- | --- | --- | --- |
| 4.0.5 | 17 | [本机 9405](http://127.0.0.1:9405/transmission/web/) | [移动页面](http://127.0.0.1:9405/transmission/web/index.mobile.html) |
| 4.1.5 | 19 | [本机 9415](http://127.0.0.1:9415/transmission/web/) | [移动页面](http://127.0.0.1:9415/transmission/web/index.mobile.html) |

点「全部」或「已暂停」查看 `TWC-Demo-A` 与 `TWC-Demo-B`。两个私有测试种子各有两个文件，旧 Tracker `https://old.example.invalid/announce` 在 A 的第一组、B 的第二组。要复现批量替换，在桌面端插件菜单里将该地址替换为 `https://new.example.invalid/announce`，分别检查两个任务的服务器列表。正常情况下应同时保留各自的备用 Tracker 和分组顺序。

- `npm run test:lab` 先比对本地 Web 文件、会话、版本、隔离配置和下载目录，再为每个实例添加一个临时任务。使用该任务的哈希限定写入范围，验证选文件、单任务限速、启动、暂停、增量刷新、分组写入与删除。此项直接调用 RPC，界面批量替换另测。
- `npm run lab:up` **每次都会重建测试容器并重置测试数据**。两个实例分别使用内存目录，下载空间各 64 MiB。网页只读挂载自 `artifacts/lab-web/`，普通构建不会改变运行中实例。修改前端后重新运行该命令加载新版本。
- `npm run lab:seed` 补充缺失的演示任务，`npm run lab:down` 停止并移除本项目的测试容器及网络。

两套守护进程分属不同的内部网络，没有默认外网路由。只有 Caddy 的 HTTP 入口映射到本机回环地址，未发布 Peer 端口。4.1.5 可能记录无法获取外网源地址的 `ip-cache` 日志，这是隔离环境的预期现象。测试实例免登录，仅用于本机模拟任务，无法验证公网下载和真实做种。

## 测试边界

`npm run check` 使用发布包中的实际脚本和 jQuery 请求流程，通过内存传输层响应会话、统计、磁盘空间及任务列表请求。模拟服务不会连接外部地址。jsdom 没有可视窗口，移动端测试模拟了媒体查询支持和滚动接口。真实守护进程使用上面的 Docker 环境，浏览器、安装与回退详见[测试矩阵](DEVELOPMENT_PLAN.md)。
