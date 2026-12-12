# Transmission Web Control Plus 安装与回退

`v1.7.0-rc.1` 是本地候选版。安装只涉及 Web 资源。网页沿用 Transmission 的同源 RPC，静态文件不需要额外后端。请先在测试实例演练，并保留原来的 Web 目录设置。

## 独立目录试用

推荐新建独立目录并设置 `TRANSMISSION_WEB_HOME`。使用本地静态包和可信来源提供的 SHA-256 文件。在包含 `release/` 和 `artifacts/` 的目录执行以下命令。Linux 也可以使用 `sha256sum -c`。

```sh
(cd artifacts && shasum -a 256 -c twc-plus-1.7.0-rc.1-SHA256SUMS)
mkdir -p "$HOME/twc-ui"
target="$HOME/twc-ui/current"
digest=$(awk 'NR == 1 {print $1}' artifacts/twc-plus-1.7.0-rc.1-SHA256SUMS)
sh release/install-tr-control.sh install --target "$target" \
  --package artifacts/twc-plus-1.7.0-rc.1-web.tar.gz --sha256 "$digest"
```

安装脚本需要 Python 3.9 或更新版本，并需要对目标的父目录有写权限。脚本、`webui.py` 必须放在同一目录。脚本不会下载文件、搜索系统目录、修改 Transmission 设置或重启服务。安装工具包中的目录结构与仓库相同，解压后已有静态包和校验文件。使用前请对照独立的构建记录核对工具包摘要。

将守护进程的环境变量 `TRANSMISSION_WEB_HOME` 指向上面 `target` 的绝对路径，确认其运行用户有读取权限，再重启测试实例。浏览器打开该实例的 `/transmission/web/`，核对状态栏版本、任务和目录。没有 Python 的设备可以在另一台机器上校验并解压到新目录，指向其中的 `web/`。直接解压不创建自动备份，请保留原目录。

## Docker Compose 示例

将以下配置并入现有 Transmission 服务。宿主机的 `./twc-ui/current` 对应安装目标。挂载父目录能让容器看到升级时更换的新目录。仅将 `current` 用作 Web 根目录，备份留在它的外面。

```yaml
services:
  transmission:
    environment:
      TRANSMISSION_WEB_HOME: /twc-ui/current
    volumes:
      - ./twc-ui:/twc-ui:ro
```

保留已有的下载和配置卷。环境变量或挂载点变化后重建该服务的容器。若容器已直接挂载原 Web 目录，在宿主机替换目录后应重新挂载，避免容器继续读取旧目录。

## 升级已有界面

- `--target` 接受绝对路径，可以是新目录、空目录或含 `index.html` 的 Web 目录。父目录必须存在。省略目标时使用当前进程的 `TRANSMISSION_WEB_HOME`。
- `--root /path/to/transmission` 只检查下一层的 `web/` 和 `public_html/`。两者同时存在或均不存在时停止，请改用 `--target`。不要把下载目录、配置目录、仓库或挂载点本身设为目标。
- 使用对应版本的包和摘要重复运行安装命令。工具先校验摘要和包内路径，在同一文件系统中准备新目录，保留已有的 `tr-web-control/config.js`。其他自定义资源在原始备份和历史快照中，升级后自行检查兼容性。含链接或特殊文件的旧目录会被拒绝。
- 初始备份位于目标旁的 `.<目录名>.twc-backups/`，后续安装不会覆盖它。每次切换前的目录另存于其中的 `before-*/web/`。请为备份留出空间，不要并行运行安装或回退。两个目录改名之间可能短暂无法加载新页面，若第二次改名失败，脚本会尝试将旧目录移回。

## 回退

若最初使用的是独立新目录，先恢复守护进程原有的环境变量和挂载配置，重启并验证原界面。以下命令恢复**第一次安装前**的状态，首次安装前不存在的目标会移入历史目录。

```sh
sh release/install-tr-control.sh rollback --target "$HOME/twc-ui/current"
```

若替换了原 Web 目录，使用相同的 `--target` 或 `--root` 回退。恢复前会核对初始备份的文件摘要，异常时停止。回退后强制刷新浏览器，核对原版本和任务。若操作系统意外中断，先检查目标和备份中的 `before-*/web/`，勿覆盖仍需保留的现场。网页回退不会撤销已通过 RPC 提交的设置和任务变更。
