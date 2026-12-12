# Transmission RPC 功能对照

对照版本为 Transmission **4.1.5**、[上游 v1.6.1-update1](https://github.com/ronggang/transmission-web-control/releases/tag/v1.6.1-update1) 和 [Plus v1.7.0](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.7.0)。核对日期为 2026-12-12。开发进度单列，避免把分支上的能力误认为正式版承诺。

- [官方 RPC 规范](https://github.com/transmission/transmission/blob/4.1.5/docs/rpc-spec.md)第 3、4 节定义 24 个方法，第 5 节记录历次变更。下表采用新版命名。旧请求使用 `torrent-get`、`hashString` 等名称，不能简单地替换连接符。
- [原作者说明](https://github.com/ronggang/transmission-web-control/wiki/Home-CN)给出的最低版本为 2.40。1.6.1 系列发布于 2020 年 9 月，当时 3.00 已经发布。最低要求不代表支持此后增加的全部功能。
- “已接入”表示桌面界面存在调用路径。“部分”指出未覆盖的操作。“未接入”表示未找到对应入口。未逐项运行过的操作保留源码判断，实测范围见末节。移动端只复用部分功能。

## 版本与能力

| 守护进程 | RPC 整数 / 语义版本 | WebUI 需要识别的变化 |
| --- | --- | --- |
| 2.40–2.7x | 14 / 5.0.0 | 队列、跳过队列启动、停滞设置。 |
| 2.80–2.94 | 15 / 5.1.0 | 路径改名、目录可用空间、重复任务返回值、`etaIdle`。 |
| [3.00](https://github.com/transmission/transmission/releases/tag/3.00) | 16 / 5.2.0 | 对已有任务读写原生标签，按字段读取会话，表格响应，`editDate` 与 `session-id`。 |
| [4.0.x](https://github.com/transmission/transmission/releases/tag/4.0.0) | 17 / 5.3.0 | 加种时带标签，带宽组，Tracker 分组文本，脚本事件，新增统计。开始报告 `rpc-version-semver`。 |
| [4.1.0](https://github.com/transmission/transmission/releases/tag/4.1.0) | 18 / 6.0.0 | 增加 JSON-RPC 2.0、顺序下载、分协议端口测试、传输偏好。 |
| [4.1.1–4.1.5](https://github.com/transmission/transmission/releases/tag/4.1.5) | 19 / 6.0.1 | 会话和带宽组限速读数恢复为整数。 |

5.x 的早期语义版本为官方回溯编号，旧实例可能只报告整数。4.1.x 仍兼容旧请求。判断功能时区分服务端能力、连接实际使用的协议以及字段是否真的返回。不能仅按 WebUI 版本、服务器显示字符串或一个端口号推断。

## 24 个方法

| 方法 | 1.6.1 | Plus 1.7.0 | 功能与边界 |
| --- | --- | --- | --- |
| `torrent_start` | 已接入 | 已接入 | 启动已选任务，遵守下载和做种队列。 |
| `torrent_start_now` | 未接入 | 未接入 | 忽略队列立即启动，应与普通启动分开。 |
| `torrent_stop` | 已接入 | 已接入 | 暂停任务。 |
| `torrent_verify` | 已接入 | 已接入 | 重新校验本地数据。 |
| `torrent_reannounce` | 已接入 | 已接入 | 请求重新向 Tracker 汇报。 |
| `torrent_get` | 部分 | 部分 | 列表、详情、文件、Peer、Tracker，Plus 增加断线后的全量同步。未使用表格响应。 |
| `torrent_set` | 部分 | 部分 | 文件选择、优先级、任务限速、做种条件和 Tracker。Plus 只提交修改的限速字段，批量替换会回读。 |
| `torrent_add` | 部分 | 部分 | URL、磁力链接、种子文件、保存目录、暂停和重复任务。均未在请求中带原生标签或顺序下载选项。 |
| `torrent_remove` | 已接入 | 已接入 | 区分移除任务与同时删除数据。 |
| `torrent_set_location` | 已接入 | 已接入 | 指定目录，可选择移动文件。 |
| `torrent_rename_path` | 已接入 | 已接入 | 任务内路径改名。 |
| `session_get` | 部分 | 部分 | 获取配置，未使用 `fields` 精简响应。 |
| `session_set` | 部分 | 部分 | 目录、队列、限速、网络等，见下表。 |
| `session_stats` | 已接入 | 已接入 | 会话和累计统计，列表速度与数量。 |
| `blocklist_update` | 已接入 | 已接入 | 更新屏蔽列表。 |
| `port_test` | 部分 | 部分 | 现有单次测试，未区分 IPv4 与 IPv6。 |
| `session_close` | 仅封装 | 仅封装 | 有 `closeSession` 方法，未找到用户入口。这会关闭守护进程。 |
| `queue_move_top` | 已接入 | 已接入 | 队首。 |
| `queue_move_up` | 已接入 | 已接入 | 上移。 |
| `queue_move_down` | 已接入 | 已接入 | 下移。 |
| `queue_move_bottom` | 已接入 | 已接入 | 队尾。 |
| `free_space` | 部分 | 部分 | 查询剩余空间，未展示目录所在卷总容量。 |
| `group_get` | 未接入 | 未接入 | 查询一个、多个或全部带宽组。 |
| `group_set` | 未接入 | 未接入 | 修改组级上下行限额及是否遵守全局限制。 |

## 字段与用户操作

下表按用户操作归类。除特别注明外，两版表现相同。字段名以 4.1.5 规范为准，旧接口字段只在说明差异时列出。

| 操作 | 已有能力 | 差异、缺口与验证重点 |
| --- | --- | --- |
| 选择与刷新 | `ids`、`fields`、`recently-active`、`removed`，Plus 恢复后全量同步 | `format=table` 可减少重复键。需先实测耗时和体积。重启后数字 ID 可能变化，跨请求修改用任务哈希。 |
| 进度和详情 | 名称、状态、目录、大小、已传输量、速度、分享率、`percent_done`、检查进度、错误与日期 | 区分所选文件与整种完成率 `percent_complete`。补充 `edit_date`、`eta_idle`、`is_stalled`、`file_count`、`primary_mime_type` 等。 |
| 分片和文件 | `pieces`、`piece_count`、`piece_size`、`files`、`file_stats`、勾选和优先级 | `availability` 表示各片来源数，-1 表示本机已有。4.1 增加 `files.begin_piece/end_piece`。兼容 `wanted` 的 0/1 和布尔数组。 |
| 用户标签 | 浏览器按哈希保存 `labelMaps`，值是本地标签索引 | 原生 `labels` 是字符串数组。3.00 支持读写已有任务，4.0 支持加种时写入。不能把本地编号发送给服务端。 |
| 带宽和做种 | 全局、备用时段、单任务上下行开关与限额、连接数、分享率、空闲时长 | `group` 是任务所属的共享带宽组。组内任务合用上限。组名、`honors_session_limits`、`speed_limit_up/down` 和各自开关需独立回读。 |
| 顺序下载 | 两版都没有开关 | 4.1 的 `sequential_download` 可以设会话默认值、加种参数和单任务值。`sequential_download_from_piece` 只用于任务。测试与文件优先级的交互。 |
| Tracker 修改 | 单项增删改仍用旧字段。Plus 在 4.x 批量替换时使用 `trackerList`，旧版按真实 ID 修改 | 完整分组编辑应使用 `tracker_list`，空行分隔层级。旧 `tracker_add/remove/replace` 已弃用。`default_trackers` 面向公开种子，勿批量套用到私有任务。 |
| Tracker 和 Peer 信息 | 汇报状态、做种/下载人数、Peer 地址、客户端、速度等 | 站点名 `sitename`、`downloader_count`、Peer 累计流量与状态可进一步展示。区别 `download_count` 和 `downloader_count`。`manual_announce_time` 已弃用。 |
| 目录和加种 | `filename` 或 `metainfo`、`paused`、下载目录、文件重命名、重复提示、`free_space.size_bytes` | 补 `total_size`。不要再依赖已移除的 `/upload`。加种时的文件和优先级参数要与添加后的 `torrent_set` 区分。 |
| 自动化 | 下载完成事件 `script_torrent_done_*` | 4.0 增加任务添加 `script_torrent_added_*`、做种结束 `script_torrent_done_seeding_*`。仅在目标实例允许时提供配置。 |
| 网络设置 | DHT、PEX、LPD、端口映射、屏蔽列表、加密、µTP 开关 | 4.1 推荐 `preferred_transports`，替代旧 TCP/µTP 开关。`port_test.ip_protocol` 可分别指定两种 IP 协议。 |
| 服务配置与统计 | 默认目录、未完成目录、队列、缓存、限速和统计 | 新协议 `cache_size_mib` 和加密值 `allowed` 要显式映射。保留会话与累计统计的单位差异。 |
| 协议和错误 | 旧 `method/arguments/result` 请求，Plus 处理 409、认证失败、断线和业务错误 | JSON-RPC 2.0 需处理 `id/params/result/error` 和字段改名。先对照只读结果。写请求超时后先回读，禁止跨协议自动重放。 |

BitTorrent v2、混合种子、IPv6 Tracker 支持及下载引擎优化属于守护进程。单独记录 UI 能展示或配置的部分，不把内核支持计为网页操作已完成。

## 1.8 开发进度

`1.8.0-alpha.1` 已在桌面端接入已有任务的服务端标签，支持查看、筛选、统计、配色、批量增减和预览后合并本地标签。在 RPC 17 以上（含 17）使用桌面及移动端添加任务时支持直接指定标签。单独使用 `serverLabels` 存放字符串，保留浏览器原有的 `labels` 列。按 RPC 整数与可用的语义版本取共同支持的能力。JSON-RPC 2.0 目前只识别版本，客户端继续使用旧协议。详见[试用步骤](DEVELOPMENT.md#服务端标签)。

`1.8.0-alpha.2` 已在桌面端接入[带宽分组](DEVELOPMENT.md#带宽分组)。RPC 17 起，列表的 `torrent-get` 一并读取 `group`，打开管理窗口才调用 `group-get` 取得包含空组的完整列表。旧协议用 `group-set` 写入 `name` 和变动的 `speed-limit-up`、`speed-limit-down`、对应的 `-enabled` 开关及 `honorsSessionLimits`。任务分配只发送 `torrent-set` 的哈希列表和 `group`，空字符串表示移出。保存分组与分配任务分开执行，均复核并回读。上方的方法表仍以已发布的 1.7.0 为基准。

`1.8.0-alpha.3` 已接入[顺序下载](DEVELOPMENT.md#顺序下载)。符合 [4.1 的 RPC 版本要求](https://github.com/transmission/transmission/blob/4.1.5/docs/rpc-spec.md)时，桌面和移动端列表请求 `sequential_download`。4.1.5 在旧协议下也使用这个下划线字段名。桌面端的 `session-set` 修改新任务的默认值。`torrent-add` 只在明确选择开启或关闭时发送布尔值，跟随默认时省略字段。已有任务的 `torrent-set` 只发送需要变更的哈希和开关。暂不写 `sequential_download_from_piece`。

`1.8.0-beta.1` 的[跨页批量操作](DEVELOPMENT.md#18-beta-试用)沿用以上能力判断。勾选清单使用当前任务快照，刷新时同时核对任务编号和哈希。标签写入按任务逐个进行。停止后续操作时，已发出的 `torrent-set` 仍会回读核对。超时或响应格式异常时只核对一次，不重发写入请求。

## 后续开发与验收

| 优先级 | 工作 | 通过标准 |
| --- | --- | --- |
| 1.8 第一阶段（已实现） | 能力识别、已有任务的服务端标签 | 新旧标签能同时存在。旧实例不请求未知字段。多选时按各自当前值增减，不覆盖其他标签。跨客户端修改后回读并提示冲突。 |
| 1.8 第二阶段（本地试用） | 添加任务时设置标签、可选迁移 | 4.x 可随添加请求传入。重复任务不自动覆盖。本地迁移先预览，逐项确认，保留原数据。 |
| 1.8 第三阶段（本地试用） | 带宽组 | 读取组、分配和移出任务、修改组限速。核对组内共享额度和全局开关。 |
| 1.8 第四阶段（本地试用） | 顺序下载 | 4.0 隐藏入口，4.1 读写会话默认与单任务开关，验证已存在任务和新任务的区别。 |
| 1.9 | Tracker、分片与高级配置 | 区分公开与私有任务，验证层级、可用性图例和端口测试结果。 |
| 1.10 | JSON-RPC 2.0、性能 | 比较两种协议的列表和详情结果，在混合版本下验证会话续期、错误与无重复写入。记录大批量任务下的请求体积、刷新时间和内存。 |

## 复核方法

1. 固定目标服务端的发布标签。对照规范第 3、4 节的方法和参数表，再检查第 5 节的新增、弃用和类型变化。区分新增字段与同一字段在新协议下的改名。
2. 对比源文件 [请求和响应](src/tr-web-control/script/transmission.js)、[刷新](src/tr-web-control/script/refresh.js)、[任务](src/tr-web-control/script/transmission.torrents.js)、[桌面](src/tr-web-control/script/system.js)、[移动](src/tr-web-control/script/system.mobile.js)和[弹窗](src/tr-web-control/template)。搜索时包括动态拼接的操作名。单纯在配置或语言包里出现不算已接入。
3. 按[开发说明](DEVELOPMENT.md)跑隔离测试。先对两种协议只读核对，再用临时任务测试修改、拒绝、超时、外部编辑和移除。回读结果并清理测试任务。对未实测的版本保留模拟标记。
4. 发布时更新版本行、方法状态、验收环境与未完成项。将已验证的工作从开发进度移到对应发布版。

2026-12-12 在隔离环境完成只读核对。4.0.5 和 4.1.5 的旧协议均返回原生标签、带宽组、Tracker 分组文本和分片可用性，均可调用带宽组查询。4.1.5 还以 JSON-RPC 2.0 成功读取顺序下载、传输偏好与分片区间。这个结果只说明守护进程提供相应字段。2.x 与 3.00 尚无真机结果。

## 附录 · 字段索引与版本检查

用目标版本的 `docs/rpc-spec.md` 在仓库根目录运行以下命令。脚本只读取本地文件，核对方法名、每张参数表的字段名与数量。升级后若规范改版，请先人工检查章节和表格顺序。类型、默认值、弃用语义及正文中的参数仍需人工对照。

```sh
python3 scripts/check-rpc-doc.py /path/to/transmission/docs/rpc-spec.md
```

正文补充项包括任务动作的 `ids`，任务查询的 `ids/fields/format` 与 `torrents/removed`，添加结果 `torrent_added/torrent_duplicate`，改名结果 `id/path/name`，会话查询 `fields`，更新屏蔽列表的 `blocklist_size`，端口测试的 `ip_protocol` 与组查询的 `name`。会话参数表同时列出只读属性，写入前按规范 4.1.1 节排除只读项。

<details>
<summary>展开 4.1.5 规范中全部 23 张字段表，按规范顺序排列</summary>

字段索引用于检查协议变化。每项功能的实际支持状态见上方对照表。

| 对象 | 字段数 | 字段 |
| --- | ---: | --- |
| `torrent_set` | 27 | `bandwidth_priority` `download_limit` `download_limited` `files_unwanted` `files_wanted` `group` `honors_session_limits` `ids` `labels` `location` `peer_limit` `priority_high` `priority_low` `priority_normal` `queue_position` `seed_idle_limit` `seed_idle_mode` `seed_ratio_limit` `seed_ratio_mode` `sequential_download` `sequential_download_from_piece` `tracker_add` `tracker_list` `tracker_remove` `tracker_replace` `upload_limit` `upload_limited` |
| `torrent_get` | 79 | `activity_date` `added_date` `availability` `bandwidth_priority` `bytes_completed` `comment` `corrupt_ever` `creator` `date_created` `desired_available` `done_date` `download_dir` `download_limit` `download_limited` `downloaded_ever` `edit_date` `error` `error_string` `eta` `eta_idle` `file_count` `file_stats` `files` `group` `hash_string` `have_unchecked` `have_valid` `honors_session_limits` `id` `is_finished` `is_private` `is_stalled` `labels` `left_until_done` `magnet_link` `manual_announce_time` `max_connected_peers` `metadata_percent_complete` `name` `peer_limit` `peers` `peers_connected` `peers_from` `peers_getting_from_us` `peers_sending_to_us` `percent_complete` `percent_done` `piece_count` `piece_size` `pieces` `primary_mime_type` `priorities` `queue_position` `rate_download` `rate_upload` `recheck_progress` `seconds_downloading` `seconds_seeding` `seed_idle_limit` `seed_idle_mode` `seed_ratio_limit` `seed_ratio_mode` `sequential_download` `sequential_download_from_piece` `size_when_done` `start_date` `status` `torrent_file` `total_size` `tracker_list` `tracker_stats` `trackers` `upload_limit` `upload_limited` `upload_ratio` `uploaded_ever` `wanted` `webseeds` `webseeds_sending_to_us` |
| `torrent_get.files` | 5 | `begin_piece` `bytes_completed` `end_piece` `length` `name` |
| `torrent_get.file_stats` | 3 | `bytes_completed` `priority` `wanted` |
| `torrent_get.peers` | 19 | `address` `bytes_to_client` `bytes_to_peer` `client_is_choked` `client_is_interested` `client_name` `flag_str` `is_downloading_from` `is_encrypted` `is_incoming` `is_uploading_to` `is_utp` `peer_id` `peer_is_choked` `peer_is_interested` `port` `progress` `rate_to_client` `rate_to_peer` |
| `torrent_get.peers_from` | 7 | `from_cache` `from_dht` `from_incoming` `from_lpd` `from_ltep` `from_pex` `from_tracker` |
| `torrent_get.trackers` | 5 | `announce` `id` `scrape` `sitename` `tier` |
| `torrent_get.tracker_stats` | 28 | `announce` `announce_state` `download_count` `downloader_count` `has_announced` `has_scraped` `host` `id` `is_backup` `last_announce_peer_count` `last_announce_result` `last_announce_start_time` `last_announce_succeeded` `last_announce_time` `last_announce_timed_out` `last_scrape_result` `last_scrape_start_time` `last_scrape_succeeded` `last_scrape_time` `last_scrape_timed_out` `leecher_count` `next_announce_time` `next_scrape_time` `scrape` `scrape_state` `seeder_count` `sitename` `tier` |
| `torrent_add` | 15 | `bandwidth_priority` `cookies` `download_dir` `filename` `files_unwanted` `files_wanted` `labels` `metainfo` `paused` `peer_limit` `priority_high` `priority_low` `priority_normal` `sequential_download` `sequential_download_from_piece` |
| `torrent_remove` | 2 | `delete_local_data` `ids` |
| `torrent_set_location` | 3 | `ids` `location` `move` |
| `torrent_rename_path` | 3 | `ids` `name` `path` |
| `session_get/set` | 61 | `alt_speed_down` `alt_speed_enabled` `alt_speed_time_begin` `alt_speed_time_day` `alt_speed_time_enabled` `alt_speed_time_end` `alt_speed_up` `anti_brute_force_enabled` `blocklist_enabled` `blocklist_size` `blocklist_url` `cache_size_mib` `config_dir` `default_trackers` `dht_enabled` `download_dir` `download_dir_free_space` `download_queue_enabled` `download_queue_size` `encryption` `idle_seeding_limit` `idle_seeding_limit_enabled` `incomplete_dir` `incomplete_dir_enabled` `lpd_enabled` `peer_limit_global` `peer_limit_per_torrent` `peer_port` `peer_port_random_on_start` `pex_enabled` `port_forwarding_enabled` `preferred_transports` `queue_stalled_enabled` `queue_stalled_minutes` `rename_partial_files` `reqq` `rpc_version` `rpc_version_minimum` `rpc_version_semver` `script_torrent_added_enabled` `script_torrent_added_filename` `script_torrent_done_enabled` `script_torrent_done_filename` `script_torrent_done_seeding_enabled` `script_torrent_done_seeding_filename` `seed_queue_enabled` `seed_queue_size` `seed_ratio_limit` `seed_ratio_limited` `sequential_download` `session_id` `speed_limit_down` `speed_limit_down_enabled` `speed_limit_up` `speed_limit_up_enabled` `start_added_torrents` `tcp_enabled` `trash_original_torrent_files` `units` `utp_enabled` `version` |
| `session_get.units` | 6 | `memory_bytes` `memory_units` `size_bytes` `size_units` `speed_bytes` `speed_units` |
| `session_stats` | 7 | `active_torrent_count` `cumulative_stats` `current_stats` `download_speed` `paused_torrent_count` `torrent_count` `upload_speed` |
| `session_stats.current/cumulative` | 5 | `downloaded_bytes` `files_added` `seconds_active` `session_count` `uploaded_bytes` |
| `port_test.result` | 2 | `ip_protocol` `port_is_open` |
| `queue_move_*` | 1 | `ids` |
| `free_space.params` | 1 | `path` |
| `free_space.result` | 3 | `path` `size_bytes` `total_size` |
| `group_set` | 6 | `honors_session_limits` `name` `speed_limit_down` `speed_limit_down_enabled` `speed_limit_up` `speed_limit_up_enabled` |
| `group_get.result` | 1 | `group` |
| `group_get.group` | 6 | `honors_session_limits` `name` `speed_limit_down` `speed_limit_down_enabled` `speed_limit_up` `speed_limit_up_enabled` |

</details>
