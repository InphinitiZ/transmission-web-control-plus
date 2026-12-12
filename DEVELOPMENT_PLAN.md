# Transmission Web Control Plus 开发计划

2026-12-12 · 社区维护版 · 首个目标版本 `v1.7.0`

先让老用户能在 Transmission 4.x 上继续用熟悉的界面，能放心地升级和回退。保留桌面端的高密度表格、PT 站点分组和移动端入口。发布包仍是静态文件，使用者无需安装 Node.js 或额外后端。

[v1.7.0 正式版](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.7.0)的下载、校验和回退步骤见[安装说明](release/INSTALL.md)。已验证的环境和仍待真机复测的项目分别列在下方。

## 一、从哪里开始

- 以原仓库归档时的 [master · 054e2ed](https://github.com/ronggang/transmission-web-control/commit/054e2edf7ee1ec859cec3ee5661a550481321a27) 为起点，保留 Git 历史、MIT 许可、原作者及第三方声明。将原仓库设为 `upstream`，在 `plus/1.7` 分支开发。首轮在本地完成。
- 用 [最后发布标签 v1.6.1-update1 · c26a076](https://github.com/ronggang/transmission-web-control/commit/c26a0761e3a8fe3cff2480735ec363dc253c5105) 做行为对照。两个版本的入口、脚本和安装程序均有差异。先记录原版行为，再引入改动。
- 参考 [uuunit](https://github.com/uuunit/transmission-web-control) 的构建方式和 [helixzz](https://github.com/helixzz/transmission-web-control) 的协议适配。按问题逐项评估，采用外部补丁时记录来源、许可和测试结果。

## 二、按什么顺序做

按一人投入估算，共约 **7–10 个开发日**。前提是能启动隔离的 Transmission 测试实例。真机等待和用户试用时间另计。每项单独提交，复现用例先于修复。

| 顺序 | 工作与预计投入 | 完成标准 |
| --- | --- | --- |
| 01 | 建立基线和构建流程，1–2 日 | 在全新工作目录中可以安装锁定的开发依赖、运行测试、生成静态包。桌面和移动入口都从发布包加载成功。 |
| 02 | 搭建模拟 RPC 与隔离实例，1 日 | 固定测试数据可回放首次加载、增量刷新、任务移除与会话过期。记录原版在两套 4.x 实例上的结果。 |
| 03 | 修复批量替换 Tracker，2 日 | 通过下方用例 A。生成 `v1.7.0-alpha.1` 本地试用包，附构建记录和已知限制。 |
| 04 | 修复目录分组和筛选，1 日 | 通过用例 B。两个入口共用的数据处理逻辑有回归测试。 |
| 05 | 完成 4.x 兼容修复与安装回退，1–2 日 | 通过用例 C、D。在隔离实例演练安装、重复升级、失败回退，形成 `v1.7.0-rc.1`。 |
| 06 | 验收候选包，1–2 日 | 用同一份候选包跑完测试矩阵，记录结果。通过后准备 `v1.7.0` 静态包、校验值、变更与回退说明。 |

### 01 的具体交付

本地开发版 `1.7.0-dev.0` 已生成。源码、内存模拟 RPC 和两个入口共 6 项检查通过。详细流程见[开发说明](DEVELOPMENT.md)。

- [x] 对比 [桌面入口](https://github.com/ronggang/transmission-web-control/blob/master/src/index.html)、[移动入口](https://github.com/ronggang/transmission-web-control/blob/master/src/index.mobile.html) 引用的 `script/min/` 与源码。例如 `system.js` 定义了 `expandIpInfoUrl`，当前 `system.min.js` 缺少对应逻辑，见 [#638](https://github.com/ronggang/transmission-web-control/issues/638)。记录差异，避免一次重压缩引入未经检查的行为变化。
- [x] 调整上游忽略 `package.json` 的规则，提交依赖清单和锁文件。使用 npm、esbuild、Node 内置测试工具和 jsdom。开发流程统一为 `npm ci` → `npm test` → `npm run build` → `npm run test:dist`。可通过 `npm run check` 一次执行安装之后的三步。
- [x] 构建到 `dist/`，自动生成项目自有脚本的压缩文件并更新两个入口的缓存版本。保留第三方资源、模板和语言包。检查资源引用、版本号及关键行为，连续两次干净构建的文件清单和内容哈希应一致。
- [x] 全新克隆后执行 `npm ci` 和 `npm run check` 通过。[候选版的 GitHub Actions 检查](https://github.com/InphinitiZ/transmission-web-control-plus/actions/runs/48945213352)已通过。

### 02 的实测结果 · 2026-12-12

基线为 `496009d` 的 Web 源码，环境为 OrbStack ARM64。4.0.5（RPC 17）与 4.1.5（RPC 19）分别使用隔离容器。两版均通过 `npm run test:lab` 的任务生命周期和分组写入验证。在 Chrome 158 中，分别使用归档版 `src/` 和重建版 `dist/` 的资源，桌面和移动入口均能显示两条演示任务。移动端使用浏览器模拟，未做真机验证。

两个版本的桌面端都复现了 [#639](https://github.com/ronggang/transmission-web-control/issues/639)。任务 A 的目标 Tracker 位于位置 0，ID 为 0，替换成功。任务 B 的目标位于位置 1，ID 为 3，页面发送了 1，回读仍是旧地址。错误分支读取 `system.lang.dialog.error` 时抛出异常，实际语言包位于 `system.lang.error`。

### 03 的实测结果 · 2026-12-12

`v1.7.0-alpha.1` 已在本地构建。[试用说明](DEVELOPMENT.md#本地试用)列出了操作步骤和限制。Chrome 158 在两套 4.x 实例上均验证了零匹配、分组顺序不同的两个任务同时替换、部分失败、预览后列表改变及分组冲突。部分失败由浏览器拦截其中一项写入模拟。其余写入和全部回读使用真实守护进程。

两版服务端都会将主机和路径相同的地址归入同一组，且可能调整新地址在组内的位置。界面会跳过可能跨组合并的任务。只有新地址在原组内移动、其他地址和顺序不变时，计为成功并提示重排。旧版 Tracker ID 和超时回读使用模拟 RPC 验证。

### 04 的实测结果 · 2026-12-12

在 `a556434` 上，原本应有 11 个目录节点的模拟用例只生成了 9 个。Chrome 158 在 4.0.5 和 4.1.5 上也都复现了同名子目录消失的问题。修复后，目录树和任务列表共用按完整路径建立的索引，桌面端增量读取 `downloadDir`。两个实例均通过包含和隐藏子目录、任务跨目录移动、空目录统计、选中节点被移除、偏好恢复的检查。单独保存隐藏子目录的设置不会发送 `session-set`。Windows 盘符与 UNC 共享路径使用模拟数据验证。

### 05 的实测结果 · 2026-12-12

桌面端和移动端共用刷新逻辑。启用自动刷新后，网络中断会按原周期重新读取，401/403 暂停自动尝试，409 每个请求最多重新协商一次。首次加载、恢复、任务数变化、会话变化和每隔约一分钟使用完整列表，其余常规刷新使用增量。写操作遇到超时不会自动重放。

Chrome 158、Linux Firefox 153 和 WebKit 26.5 在两套实例完成[候选版检查](DEVELOPMENT.md#发布检查)。WebKit 使用移动视口。批量编辑时不再用首个任务的限速覆盖其他任务。两版都验证了单独调整连接数后，另一任务的上传限速仍为 42 KB/s。随后把第一项改为 57 KB/s，两项回读各自保持设置。[群晖长期限速问题 #649](https://github.com/ronggang/transmission-web-control/issues/649) 仍未复现，不列为已修复。

初始界面使用 `alpha.2`。在临时 `public_html/` 和 `web/` 目录分别安装 `rc.1` 两次再回退，Chrome 每次均能打开对应版本。回退后全部原始文件摘要一致，服务端任务、文件信息及 Tracker 列表一致。未在群晖或 OpenWrt 真机安装。旧版协议仅有模拟测试。

### 06 的验收记录 · 2026-12-12

候选版公开试用后发现，发布页的校验文件同时包含 ZIP 和网页包，原安装示例固定读取首行，会把 ZIP 的摘要用于网页包。正式版安装器按文件名精确匹配，拒绝缺失、重复或错误的摘要。打包时自动验收解压后的工具包与两种校验文件。完整测试范围、结果和摘要见[构建记录](https://github.com/InphinitiZ/transmission-web-control-plus/releases/download/v1.7.0/twc-plus-1.7.0-BUILD.md)。群晖、OpenWrt 和手机真机仍待系统验证。

## 三、首版验收用例

### A. 批量替换 Tracker · [#630](https://github.com/ronggang/transmission-web-control/issues/630) / [#639](https://github.com/ronggang/transmission-web-control/issues/639)

[原版替换逻辑](https://github.com/ronggang/transmission-web-control/blob/master/src/tr-web-control/script/transmission.torrents.js#L444-L496) 用数组位置代替服务端 Tracker ID。模拟两个任务的首项 ID 分别为 37 和 92，原版为两者都发送了 0。只改 ID 仍可能触发多次回调，导致弹窗提前关闭。

- [x] 先用上面两条任务复现，再加入同一地址位于不同位置、零匹配、多个分组及部分请求失败的用例。
- [x] 按原版规则在全部任务中匹配完整地址，确认前显示受影响的任务数。在 4.x 上预览时读取各任务的 `trackerList`，写入前复核。仅替换匹配行，保留其他地址、顺序和分组空行。内容已变化时跳过并提示。旧版路径按真实 ID 处理。
- [x] 所有请求结束后只汇总一次，区分成功、跳过和失败。回读服务端验证，未匹配任务零写入。超时先回读，避免重复写入。测试和日志均使用虚构地址或脱敏值，隐藏 PT passkey。

### B. 目录分组与筛选 · [#648](https://github.com/ronggang/transmission-web-control/issues/648)

原版把路径分段编码后直接拼接。按该算法，`/下载/电影` 与 `/下载电影` 都得到 `folders-5LiL6L2955S15b2x`。筛选时还会去掉路径分隔符。

- [x] 在 `transmission.torrents.js` 统一生成保留路径层级的标识，`system.js` 直接使用同一份目录索引。显示文字、节点标识和路径比较分开处理。
- [x] 用上述中文路径、`/abc/def` 与 `/abcdef`、同名子目录和反斜杠路径测试。分别验证包含和隐藏子目录时的任务集合、数量、容量及刷新结果。旧节点选中状态失效时回到有效节点，保留标签和其他偏好。

### C. RPC 与核心操作

按 [Transmission 4.1.5 协议说明](https://github.com/transmission/transmission/blob/4.1.5/docs/rpc-spec.md)，4.0 起提供 `trackerList`，4.1 引入 JSON-RPC 2.0。4.x 仍支持旧协议，官方已将其标为弃用。首版暂用旧协议，集中处理版本差异。若目标实例实际拒绝旧协议，优先补齐该实例所需的适配并重新估时。

- [x] 对照全量加载和 `recently-active` 增量刷新，新增、暂停、恢复、删除测试任务后，列表、速度、计数与服务端一致。空列表、磁力链接元数据未就绪和断线恢复均不应卡住刷新。
- [x] 会话失效后更新会话 ID，重试有上限。认证失败、连接中断和 RPC 业务错误均有可见提示，操作按钮恢复可用。
- [x] 使用隔离目录和自建测试种子，检查添加、文件选择、详情、限速保存与回读。对 [#649](https://github.com/ronggang/transmission-web-control/issues/649) 记录触发条件，尚未复现前不承诺修复。

### D. 部署、升级与回退 · [#637](https://github.com/ronggang/transmission-web-control/issues/637)

- [x] 首选独立目录加 `TRANSMISSION_WEB_HOME`，提供 Docker 挂载示例。更新[安装脚本](https://github.com/ronggang/transmission-web-control/blob/master/release/install-tr-control.sh)和页面更新检查，避免从原仓库下载旧版覆盖 Plus。首轮使用本地发布包。
- [x] 覆盖显式目录、`web/`、`public_html/`、两个目录并存以及目录不存在。无法唯一确定目标时停止并说明原因。替换前校验文件、备份原界面和自定义配置。重复升级不得覆盖初始备份。
- [x] 模拟包损坏、写入失败和手动回退。恢复后核对文件哈希并打开原界面，确认任务及下载数据未变。安装过程仅操作 Web 资源。

## 四、测试矩阵与发布条件

| 环境 | 检查重点 | 首版要求 |
| --- | --- | --- |
| Transmission 4.0.5 | 复现 #639，验证 Tracker 分组、目录及基础操作 | 隔离实例必测 |
| Transmission 4.1.5 | 旧协议兼容、任务刷新、批量操作、升级回退 | 隔离实例必测 |
| Transmission 2.94 / 3.00 | 旧字段、Tracker ID、基础操作 | 先做模拟回归，单独标记实测状态 |
| 桌面 Chromium、Firefox | 发布包加载、表格多选、详情、筛选与设置 | 两套 4.x 都执行 |
| 移动端 WebKit | 移动入口、列表、添加、暂停与恢复 | 记录模拟浏览器和真机的区别 |
| 群晖 DSM 7、OpenWrt | 套件路径、权限、升级与回退 | 先测目录样例，真机通过后再列为已验证 |

每次验收记录提交号、包哈希、服务端版本、浏览器、步骤、预期和实测结果。**误改任务、配置丢失、无法回退、必测环境核心操作失败，任一项都阻止正式发布。** 只在模拟数据上通过的功能单列说明。全程使用隔离实例和虚构数据。

## 五、1.8 开发与后续路线

[RPC 功能对照](RPC_COMPATIBILITY.md)按方法和字段区分已发布能力、待开发功能与实测范围。保留 `plus/1.7` 的正式版，在 `plus/1.8` 分支分阶段交付。

1. **已完成首轮** · 识别 RPC 能力，支持在桌面端为已有任务增减原生标签，与浏览器本地标签共存。详见[服务端标签](DEVELOPMENT.md#服务端标签)。
2. **alpha.1 本地试用** · 增加标签分类、数量和容量、颜色、加种时指定标签与迁移预览。
3. **alpha.2 本地试用** · 桌面端支持[带宽分组](DEVELOPMENT.md#带宽分组)，可创建分组、编辑共享限速并批量分配或移出任务。下一阶段验证 4.1 的顺序下载。
4. 1.9 评估 Tracker 分组、分片可用性和服务器设置。1.10 完成 JSON-RPC 2.0 适配并测量大量任务下的性能。
5. 2.0 再评估桌面与移动端布局、共享逻辑及框架选择。

### 1.8.0-dev.0 本地验证 · 2026-12-12

共 70 项通过。源码与模拟 RPC 25 项、静态包 4 项、安装 8 项、工具包 1 项、守护进程 2 项、Chrome 和 Linux Firefox 各 12 项、移动视口 WebKit 4 项、从 1.7.0 重复升级和回退 2 项。两套隔离守护进程为 4.0.5 与 4.1.5。3.00 与更早版本只做模拟。尚未发布 1.8。

### 1.8.0-alpha.2 本地验证 · 2026-12-12

共 100 项通过，按浏览器、服务端和升级起始版本分别计数。源码与模拟 RPC 35 项、静态包 4 项、安装 8 项、工具包 1 项、守护进程 2 项、Chrome 和 Linux Firefox 各 20 项、WebKit 6 项。从 1.7.0 和 1.8.0-alpha.1 重复升级及回退各 2 项。WebKit 其中 2 项是桌面分组操作，另外 4 项用移动视口。尚未在群晖、OpenWrt 或手机真机上验证。

另用两个本机数据源在临时容器中向两个私有任务传送生成的数据。两任务同组，下载限速填 256。预热后每种状态约采样 10.5 秒，按两项 `downloadedEver` 增量合计除以实际时长，1 kB 按 1,000 字节计算。此项仅检查下载方向的共享额度，不计入上面的自动测试。

| Transmission | 只开组限速 | 再开全局限速 96 并遵守 | 保留全局限速并让该组忽略 |
| --- | ---: | ---: | ---: |
| 4.0.5 | 262.0 kB/s | 98.3 kB/s | 262.0 kB/s |
| 4.1.5 | 255.7 kB/s | 95.1 kB/s | 255.6 kB/s |
