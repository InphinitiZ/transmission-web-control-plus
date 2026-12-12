# 本地开发

[Transmission RPC 功能对照](RPC_COMPATIBILITY.md)列出协议版本、24 个方法、字段差异和后续验收标准。

使用 Node.js 24 和 npm。首次在干净的工作目录运行 `npm ci`，随后运行 `npm run check`。日常修改不需要运行 Transmission、Docker 或安装脚本。

| 命令 | 验证内容 |
| --- | --- |
| `npm test` | 加载未压缩源码，检查 RPC 会话协商、过期重试、首次加载、增量刷新、任务移除、目录分组、服务端标签、带宽分组、顺序下载与 Tracker 替换。 |
| `npm run build` | 在临时目录构建，成功后替换 `dist/`。入口脚本与样式使用文件内容的 SHA-256 前 12 位更新缓存参数。 |
| `npm run test:dist` | 独立构建第二份静态包，比较文件清单与哈希，检查语言包、表格定义和入口资源，并在 jsdom 内渲染两端的任务列表。 |
| `npm run check` | 按上述顺序运行全部步骤。 |

## 修改和调试

1. 将回归用例放在 `test/source.test.mjs`、`test/tracker.test.mjs`、`test/bandwidth.test.mjs` 或 `test/dist.test.mjs`，先让它在旧行为下失败。模拟 RPC 定义在 `test/rpc.mjs`，仅使用虚构的地址和数据。未注册的 RPC 方法会让测试失败。
2. 修改 `src/tr-web-control/script/` 中的源码。构建会重新生成 `public`、`transmission`、`transmission.torrents`、`bandwidth`、`sequential`、`refresh`、`system`、`system.mobile` 的压缩文件。请勿手工编辑 `dist/` 或 `src/.../script/min/`。
3. 运行 `npm run check`。两端共用全局变量，部分模板依赖动态表达式，esbuild 只压缩空白并保留标识符。FileSaver、EasyUI、jQuery 等第三方文件保持原样。
4. 需要联机测试时，将独立测试实例的 `TRANSMISSION_WEB_HOME` 指向 `dist/` 的绝对路径，访问该实例的 `/transmission/web/`。直接双击 HTML 无法提供所需的同源 RPC。联机验证使用虚构的 Tracker 地址、隔离的下载目录和测试账号。

## 上游基线

基线为 [归档分支 054e2ed](https://github.com/ronggang/transmission-web-control/commit/054e2edf7ee1ec859cec3ee5661a550481321a27)，对照版本为 [v1.6.1-update1](https://github.com/ronggang/transmission-web-control/releases/tag/v1.6.1-update1)。两者有 44 个文件不同。可用 `git diff v1.6.1-update1 upstream/master -- src/tr-web-control/script` 查看脚本变化。

上游两个 HTML 入口直接加载仓库内的压缩文件。对比原版和本次重建后两个入口的 `system`、`transmission` 和 `transmission.torrents` 方法，桌面端新增可用的 `expandIpInfoUrl`，未发现丢失的方法。对应 [#638](https://github.com/ronggang/transmission-web-control/issues/638) 的 URL 展开逻辑已有测试。现在 `src/` 的入口直接加载可编辑脚本，`dist/` 加载构建生成的压缩脚本。对照上游时可用 `git show 054e2ed:src/index.html`。

## 本地试用

建议先用下方隔离实例和演示任务验证。下载 [v1.7.0 发布包](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.7.0)，按[正式版安装说明](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.7.0/release/INSTALL.md)校验后使用。分支上的试用版请用本地构建和[对应的安装说明](release/INSTALL.md)。只下载其中一个包时，按文件名筛选对应的校验行。若在本地用 `npm run package:web` 同时生成了两个包，可以在仓库根目录验证全部文件。

```sh
version=$(node -p "require('./package.json').version")
(cd artifacts && shasum -a 256 -c "twc-plus-$version-SHA256SUMS")
```

### 1.8 Beta 试用

使用 `1.8.0-beta.1` 打开桌面端，选择「全部」，勾选两个演示任务。左下角会显示已选数量、任务名称和当前服务端支持的操作。4.0.5 可用「服务端标签」和「带宽分组」，4.1.5 还可以切换「顺序下载」。已有页面请强制刷新。

- **跨页核对**。同一分类里翻页会保留勾选。「清空选择」会清除所有页的勾选。换分类或更换搜索词会清空选择。右键点击已勾选的任务可操作整批，右键点击未勾选的任务只操作这一项。启用「在种子列表上单击鼠标右键时，仅选中一个种子」后，右键始终只操作当前项。
- **列表刷新**。如果选中的任务被移除或离开当前筛选范围，刷新时会清空本次选择。末页变空时会回到最近的有效页。已搜索过的任务改名或移除后，结果和数量随刷新更新。
- **批量改标签**。添加、移除或迁移标签时，弹窗显示已处理数量。点「停止后续操作」后，尚未发出的写入会跳过。已发出的请求会继续核对结果，已保存的标签会保留。遇到「未能确认」时，请刷新后查看该任务的服务端标签。

### 顺序下载

从 `1.8.0-alpha.3` 开始，连接 Transmission 4.1（RPC 18 及以上）可以让任务优先按顺序下载分片。这样更容易提前拿到文件开头的连续内容。播放器能否提前打开未完成的文件，还取决于格式、分片来源、下载速度和文件访问权限。Web 界面不提供播放器。

- **新任务的默认值**　桌面端点击工具栏的「参数」，打开「基本设置」，勾选或取消「新任务默认使用顺序下载」，再保存。只影响此后跟随默认值添加的任务，其他客户端也能读到该设置。
- **单次添加**　桌面端的链接、磁力、上传和拖放，以及移动端的链接表单，均可选「跟随服务端」「开启」或「关闭」。默认跟随提交时的服务端设置。明确选「关闭」可覆盖开启的默认值。批量添加会对整批应用选项。重复添加不会修改已有任务。
- **已有任务**　桌面端选中任务，右键选「顺序下载」，核对开关状态并选择开启或关闭。列表右侧有同名状态列。移动端勾选后使用底部的「顺序下载」，已开启的任务会显示标记。可多选。保存前按任务哈希复核，已变化或被移除的任务会跳过。写入后回读结果，超时不会重放。
- **保留其他设置**　切换现有任务仅修改顺序下载开关，保留文件选择、优先级、标签、分组、限速和启停状态。暂未提供指定起始分片的控件。回退网页不会撤销服务端上的修改。

### 带宽分组

`1.8.0-alpha.2` 在桌面端支持 Transmission 4.x 的带宽分组（RPC 17 及以上）。例如，可以给「后台下载」设一个 2,000 kB/s 的下载上限。同组任务合计使用这份额度，每个任务实际获得的速度会随连接情况变化。

1. 在左侧「带宽分组」旁点击「管理」。从下拉列表选择「＋ 新建分组」，填入组名。勾选需要限制的方向并输入正整数，单位为 kB/s。「遵守全局限速」开启时还会受到全局限速约束。保存分组会影响组内所有任务。
2. 勾选一个或多个任务，右键选择「带宽分组」。核对列表中的当前分组，选好目标组后点击「分配到所选组」。每个任务只能属于一个组。也可以在此窗口先创建分组，再分配任务。
3. 点击左侧组名查看任务数量、总容量和成员。选择这些任务后，右键进入同一窗口，点击「移出分组」即可解除归属。单任务限速和标签会保留。空组仍可从「管理」选择。当前协议没有删除组的操作。
4. 保存前会复核相关组的限速和任务归属。其他客户端已修改的组会阻止保存，已移除或更换分组的任务会跳过。保存后回读确认，断线时不自动重发写入。复核与写入之间仍有时间差，请避免同时在多端编辑。回退网页不会撤销服务端的修改。

### 服务端标签

从 `1.8.0-alpha.1` 开始，桌面端连接 RPC 16 及以上的实例后，列表右侧的「服务端标签」与原有的浏览器「用户标签」分开显示。无需开启本地标签即可读写原生标签。

1. **筛选与统计**。左侧展开「服务端标签」，选择一个名称可精确筛选。一个任务可以属于多个标签。「全部已标记」按任务去重，容量按完整任务大小统计。「未设置标签」只包含服务端明确返回空标签列表的任务。缺少或无法解析标签的任务会单列「标签未知」。选中的标签消失后，页面切回全部任务。
2. **颜色**。点击左侧名称前的色块，再选择颜色。修改同时反映在右侧列表，保存在当前浏览器中。其他客户端只会看到服务端的标签名称。
3. **增减和迁移**。勾选任务，右键选择「服务端标签」。可逐个添加、移除指定名称，或选择「迁移本地标签」。先核对每个任务名下带 + 的新增项，再点击「确认迁移」。只合并当前选择中缺失的名称。保留其他服务端标签和本地配置，空名称、未关联任务、已删除的本地标签不会写入。迁移后名称对连接同一服务端的其他客户端可见。
4. **添加任务**。连接 RPC 17 及以上时，桌面文件上传、拖放、链接及移动端链接表单都有可选的服务端标签输入框。用半角或全角逗号分隔名称。自动去除首尾空白与重复名称。标签随添加请求一次送出，不另发写请求修改重复任务。RPC 16 只能在添加后设置标签。
5. **复测冲突**。预览后用另一个客户端修改其中一个任务，再确认。已经变更或移除的任务会被跳过。保存前按哈希复核，写入后回读，超时后不重放。复核与写入之间仍有时间差，请避免同时编辑同一任务。部分成功时已完成的修改会保留。回退网页不会撤销服务端标签。

在隔离环境运行 `node --test --test-name-pattern='label|batch magnets|upload a file' test/rc.test.mjs` 可复测标签功能。移动端仅提供添加时设置标签的入口，管理与迁移请使用桌面端。

### 桌面端目录筛选

- 打开左侧「数据目录」，选择父目录。默认计入所有子目录的任务。在「服务器参数设置」→「额外设置」中启用「点击数据目录时，在列表中不显示子目录下的种子」，保存后只统计本目录的任务和总容量。即使关闭自动刷新，切换此选项也会立即生效。
- 修改任务位置后刷新页面或点击工具栏的刷新按钮。若选中的目录消失，界面会切回「全部」。旧版目录标识存在歧义，升级后首次打开也可能需要重新选择目录。标签、目录字典和其他偏好会保留。
- 路径区分大小写，将斜杠和反斜杠作为层级分隔符，保留盘符和网络共享前缀。Windows 路径仅通过模拟数据验证。移动端沿用原来的任务列表，不提供桌面目录树。

### 批量替换 Tracker

- 在「扩展功能/插件」→「替换 Tracker」精确匹配全部任务中的完整 URL。支持 HTTP、HTTPS、UDP。修改地址后需要重新预览。结果页只显示任务信息和原因，避免复制服务端可能带有密钥的错误原文。
- 4.x 按任务哈希读取 `trackerList`，写前复核，写后回读。任务已移除、列表已变化、新地址已存在或可能跨组合并时跳过。新地址在原组内被服务端重排时单独说明。若写入后无法核实，请先刷新并核对详情。
- 每个任务单独写入。复核与写入之间仍有时间差，操作期间请避免其他客户端同时编辑。部分失败不会回滚已成功的任务。
- 旧版 RPC 14–16 路径使用 `trackers` 中的实际 ID，仅做过模拟测试。新增文案提供简中、繁中和英文，其他语言缺少的条目使用英文。本机安装和回退已演练，NAS 与路由器的套件部署仍待实测。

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

点「全部」或「已暂停」查看 `TWC-Demo-A` 与 `TWC-Demo-B`。两个私有测试种子各有两个文件，旧 Tracker `https://old.example.invalid/announce` 在 A 的第一组、B 的第二组。要试用批量替换，在桌面端插件菜单里将该地址替换为 `https://new.example.invalid/announce`，分别检查两个任务的服务器列表。正常情况下应同时保留各自的备用 Tracker 和分组顺序。

- `npm run test:lab` 先比对本地 Web 文件、会话、版本、隔离配置和下载目录，再为每个实例添加一个临时任务。使用该任务的哈希限定写入范围，验证选文件、单任务限速、启动、暂停、增量刷新、分组写入与删除。此项直接调用 RPC，界面批量替换另测。
- 安装本机 Google Chrome 后，运行 `npm run test:browser`。Playwright 在两个实例中分别创建两个带随机测试地址的暂停任务，操作桌面弹窗并独立回读分组。覆盖零匹配、双击预览、全部成功、拦截一个写入模拟拒绝、并发编辑、跨组冲突和组内重排，同时检查移动入口的任务列表。另用六个暂停任务检查同名目录、子目录开关、数量和容量、偏好恢复，以及其他客户端移动或移除任务后的刷新。测试结束时移除自身创建的临时任务。
- `npm run test:groups` 用本机 Chrome 检查带宽分组。先构建 `dist/` 并备好测试镜像。该命令使用支持 `!override` 的 Docker Compose，单独创建临时项目，随机分配回环端口，测试后销毁。这样不会向演示实例写入无法删除的组。它检查配置、成员、冲突与保留的单任务设置，测试任务全程暂停，不测实际下载速度。
- `npm run test:sequential` 与分组测试使用相同的隔离方式。检查 4.0.5 隐藏入口、4.1.5 新任务继承与覆盖、旧任务批量更新、其他客户端改动以及文件选择和优先级。`npm run test:rc` 同时覆盖拖放、文件上传、批量磁力链接、重复任务和移动端交互。
- `npm run test:beta` 使用独立的临时实例和 12 个暂停任务，测试跨页选择、右键操作、末页回退、搜索刷新和三项功能组合使用。另用两个任务，在第一个写入请求发出后点击停止，回读确认第二个任务未变。可用 `TWC_ENGINE=webkit` 或 `TWC_ENGINE=firefox` 切换浏览器。
- `npm run lab:up` **每次都会重建测试容器并重置测试数据**。两个实例分别使用内存目录，下载空间各 64 MiB。网页只读挂载自 `artifacts/lab-web/`，普通构建不会改变运行中实例。修改前端后重新运行该命令加载新版本。
- `npm run lab:seed` 补充缺失的演示任务，`npm run lab:down` 停止并移除本项目的测试容器及网络。

两套守护进程分属不同的内部网络，没有默认外网路由。只有 Caddy 的 HTTP 入口映射到本机回环地址，未发布 Peer 端口。4.1.5 可能记录无法获取外网源地址的 `ip-cache` 日志，这是隔离环境的预期现象。测试实例免登录，仅用于本机模拟任务，无法验证公网下载和真实做种。

## 发布检查

`npm run package:web` 需要 Python 3.9+，依次运行 `npm run check`、`npm run test:install` 并在 `artifacts/` 生成带 `web/` 的静态包、SHA-256 和含安装脚本的工具包。归档时间取 `SOURCE_DATE_EPOCH` 或最近的 Git 提交时间。安装测试只操作临时目录，覆盖两种目录布局、不可唯一确定的路径、重复安装、损坏包、备份损坏、写入失败和第二次改名失败。打包后还会自动核对发布页的双文件校验表和 ZIP 内的单文件校验表，使用解压出的安装器验证两种校验文件和回退。GitHub Actions 使用同一条构建命令。

启动隔离环境后，按以下顺序运行，避免不同测试同时操作同一组任务。Chrome 使用本机安装，Firefox 和 WebKit 用 Playwright 提供的版本。

```sh
npm run package:web
npm run test:groups
npm run test:sequential
npm run test:beta
npm run test:lab
npm run test:browser
npm run test:rc
node_modules/.bin/playwright-core install firefox webkit
TWC_ENGINE=firefox npm run test:browser
TWC_ENGINE=firefox npm run test:rc
TWC_ENGINE=webkit npm run test:rc
npm run test:upgrade
```

`test:rc` 会在浏览器中拦截指定的 RPC 请求，模拟 401、重复 409、断线、空列表、业务拒绝和服务器保存失败。服务端标签、多选、限速保存、详情、添加文件以及 WebKit 的磁力任务启停均使用真实守护进程。测试地址和种子均为虚构数据。默认不访问外部 Tracker。

在 macOS 上若 Playwright Firefox 无法启动，可在 Linux Docker 容器中执行以下命令。只挂载测试、构建结果和 Playwright 库，使用本项目的 Caddy 容器网络。将末尾的 `test/browser.test.mjs` 替换为 `test/rc.test.mjs` 可执行第二组。

```sh
docker run --rm --network "container:$(docker compose -f compose.test.yaml ps -q web)" \
  -u pwuser -v "$PWD/test:/twc/test:ro" -v "$PWD/dist:/twc/dist:ro" \
  -v "$PWD/node_modules/playwright-core:/twc/node_modules/playwright-core:ro" \
  -w /twc -e TWC_ENGINE=firefox mcr.microsoft.com/playwright:v1.62.1-noble \
  node --test test/browser.test.mjs
```

`test:upgrade` 默认复制当前构建作为初始界面。跨版本验收时指定 `TWC_BASELINE_WEB=/path/to/old/web npm run test:upgrade`。测试只在临时目录中安装两次并回退，Chrome 从临时目录加载静态文件，RPC 仍连接两套隔离实例。测试前后比对界面文件、任务、文件信息及 Tracker 列表，并在同一浏览器环境中检查本地标签、任务关联和标签颜色配置是否保留。

## 测试边界

`npm run check` 使用发布包中的实际脚本和 jQuery 请求流程，通过内存传输层响应会话、统计、磁盘空间及任务列表请求。模拟服务不会连接外部地址。jsdom 没有可视窗口，移动端测试模拟了媒体查询支持和滚动接口。真实守护进程使用上面的 Docker 环境，浏览器、安装与回退详见[测试矩阵](DEVELOPMENT_PLAN.md)。
