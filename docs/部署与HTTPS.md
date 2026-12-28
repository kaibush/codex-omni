# 部署与 HTTPS / WSS

支持 npm 安装、源码构建和 Docker 自行构建。源码部署可以直接运行当前仓库的构建产物，更新时无需重新安装 npm 包。

本文的 `example.com`、`/app`、`/opt/codex-omni` 和端口都是示例，请按自己的环境调整。真实域名、证书、上游地址和机器配置只保存在服务器本地，不提交到开源仓库。

## 源码部署

需要 Node.js 22.13+、pnpm 10.15.1、rsync 和 systemd。源码服务同时提供前端页面、API 和 WebSocket。

```text
独立域名：浏览器 → HTTPS / WSS → Caddy → 静态目录 / 源码 API
子路径：  浏览器 → HTTPS / WSS → Caddy → 子路径代理 → Caddy 内部入口 → 静态目录 / 源码 API
```

在仓库根目录构建：

```bash
pnpm install --frozen-lockfile
pnpm deploy:web
pnpm --filter '@codex-omni/server...' build
```

前端默认发布到 `/var/www/codex-omni`；使用其他目录时设置 `CODEX_OMNI_FRONTEND_ROOT`，并将服务的 `CODEX_OMNI_STATIC` 设置为同一个目录。

### 安装 systemd 服务

复制配置到服务器本地：

```bash
sudo install -Dm600 deploy/source.env.example /etc/codex-omni/source.env
sudo install -Dm644 deploy/codex-omni-source.service /etc/systemd/system/codex-omni-source.service
sudo mkdir -p /var/lib/codex-omni
sudoedit /etc/codex-omni/source.env /etc/systemd/system/codex-omni-source.service
```

将单元中的 `WorkingDirectory=/opt/codex-omni/apps/server` 换成实际仓库的 `apps/server` 绝对路径，并确认 `ExecStart` 的 Node 路径。环境文件里的 Origin 填实际站点 Origin，例如 `https://example.com`，不带子路径。

| 配置                  | 含义                                           |
| --------------------- | ---------------------------------------------- |
| `CODEX_OMNI_HOST`     | 监听地址；本机反代建议 `127.0.0.1`             |
| `CODEX_OMNI_PORT`     | API 和前端服务端口，示例为 `8793`              |
| `CODEX_OMNI_ORIGIN`   | 允许的站点 Origin，支持逗号分隔                |
| `CODEX_OMNI_INSTANCE` | 服务实例名；共用数据库的不同服务应使用不同名字 |
| `CODEX_OMNI_DATABASE` | SQLite 持久化路径                              |
| `CODEX_OMNI_STATIC`   | 发布后的前端目录                               |
| `COOKIE_SECURE`       | HTTPS 部署设置为 `true`                        |

配置完成后启动：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now codex-omni-source
curl -fsS http://127.0.0.1:8793/api/health
```

### 独立域名

使用 `deploy/Caddyfile.example`，将 `example.com`、发布目录和 API 上游端口换成实际值，合并到服务器的 Caddy 配置。Caddy 直接读取静态目录，API 与 WebSocket 反代源码服务，支持 `https://example.com/` 访问，不需要子路径代理。

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
curl -fsS https://example.com/api/health
```

示例使用标准 Caddy，登录和初始化限流由 API 提供。合并配置时保留服务器已有的其他应用路由和 TLS 设置。

### 自定义子路径

要挂载到 `https://example.com/app/`，使用 `deploy/Caddyfile.prefix.example` 和子路径代理：

```bash
sudo install -Dm600 deploy/prefix-proxy.env.example /etc/codex-omni/prefix-proxy.env
sudo install -Dm644 deploy/codex-omni-prefix-proxy.service.example /etc/systemd/system/codex-omni-prefix-proxy.service
sudoedit /etc/codex-omni/prefix-proxy.env /etc/systemd/system/codex-omni-prefix-proxy.service
```

将单元中的代理脚本路径换成实际仓库路径。环境文件配置 `PREFIX=/app`、实际 `PUBLIC_HOST`、上游地址和端口；Caddy 的路径匹配与代理的 `PREFIX` 必须一致。示例上游为 Caddy 的本机内部入口 `127.0.0.1:8794`：该入口动态提供静态资源，并将 API 和 WebSocket 转发至源码服务 `8793`。合并 Caddy 配置后先验证并 reload，再启用代理；发布目录须与 `CODEX_OMNI_FRONTEND_ROOT` 一致。修改前缀无需改变应用的构建前缀，前端继续按 `/` 构建。

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now codex-omni-prefix-proxy
curl -fsS http://127.0.0.1:8792/app/api/health
```

代理改写 HTML、静态资源、API、浏览器路由、重定向和 WebSocket，并为登录 Cookie 加上前缀，避免多个实例互相覆盖登录态。配置不同的监听端口与服务实例名，可以挂载多个实例。已有 systemd drop-in 可能覆盖 `ExecStart` 或环境变量，迁移时需一并检查。

可选的地区导航默认关闭。需要时在代理环境文件中设置 `REGION_NAV=us:美国,ca:加拿大`，当前 `PREFIX` 必须在列表中；导航资源位于 `deploy/region-nav/`，可用 `REGION_NAV_ICON_DIR` 指定外部 SVG 图标目录。清空 `REGION_NAV` 可关闭导航。

## 更新源码

在仓库根目录执行：

```bash
pnpm deploy:web
pnpm deploy:server
pnpm deploy
```

前端发布后刷新网页即可，不重启后端，并保留最近 7 天的哈希资源供已打开的页面加载。后端发布会构建运行时依赖、重启源码服务并检查健康状态；重启会关闭该服务中运行的对话和终端，用服务开发自身时先完成当前任务再发布后端。本机需要热更新时使用 `pnpm dev`，需要保持后端进程稳定时使用 `pnpm dev:stable`。

发布脚本不会覆盖服务器的 systemd、环境文件或 Caddy 配置。后端脚本检查工作目录是否指向当前仓库，避免构建源码后却重启 npm 安装版。Caddy 从磁盘动态读取前端文件；源码服务的静态路由也支持启动后新增的资源，并对缺失的哈希资源返回 404，避免把 SPA 首页作为脚本缓存。

| 发布参数                   | 默认值                             | 用途             |
| -------------------------- | ---------------------------------- | ---------------- |
| `CODEX_OMNI_FRONTEND_ROOT` | `/var/www/codex-omni`              | 前端发布目录     |
| `CODEX_OMNI_API_SERVICE`   | `codex-omni-source`                | 要重启的源码服务 |
| `CODEX_OMNI_HEALTH_URL`    | `http://127.0.0.1:8793/api/health` | 健康检查地址     |

自定义服务名或端口时，将发布参数与本地 systemd 配置保持一致，例如：

```bash
CODEX_OMNI_FRONTEND_ROOT=/srv/www/workbench pnpm deploy:web
CODEX_OMNI_API_SERVICE=my-workbench CODEX_OMNI_HEALTH_URL=http://127.0.0.1:9000/api/health pnpm deploy:server
```

## 可选的 Studio 与插件市场

应用可以独立运行，默认不连接外部 Studio 或插件市场。需要时在 `apps/web/.env.production.local` 配置自己的地址，或在构建命令的环境中提供：

```dotenv
VITE_STUDIO_URL=https://studio.example.com
VITE_PLUGIN_REGISTRY_URL=https://registry.example.com
```

这两个变量是前端构建参数，修改后执行 `pnpm deploy:web`；仅修改 systemd 环境不会改变已构建的页面。只配置 `VITE_STUDIO_URL` 时，插件市场默认使用同一地址。也可以在插件管理页面填写市场地址，各挂载实例分别保存浏览器设置；未配置时仍可上传本地扩展包。

子路径代理会把实际挂载前缀写入 HTML，前端据此设置浏览器路由、请求和返回首页地址，并隔离存储。无需针对具体域名或前缀重新构建页面；读取前缀不再依赖 React Router 压缩后的函数名称。代理仍兼容旧版前端资源。

开发服务默认只允许本机 Host；需要通过开发域名访问时，设置逗号分隔的 `CODEX_OMNI_WEB_ALLOWED_HOSTS`。长期在线服务继续使用构建后的源码服务和 HTTPS 反代。

## 从 npm 安装版迁移

迁移前备份 systemd 单元、drop-in、原数据库和同级数据目录。运行中的 SQLite 使用在线备份，不能只复制 `.db` 而忽略 WAL。

将源码服务的 `CODEX_OMNI_DATABASE` 指向原数据库，保留原运行客户端目录，账户、工程、会话和供应商配置可以继续使用。并行迁移时为新旧服务设置不同的端口与实例名，等待旧服务的任务结束后再停止旧进程，并让反代切换到源码服务。保持域名与挂载前缀一致，可继续使用原登录 Cookie。

## Docker 与 Nginx

保留 `Dockerfile`、`deploy/docker-compose.yml` 和 `deploy/nginx.conf` 作为可选方案。GitHub Actions 不构建或推送镜像，需要时自行构建：

```bash
pnpm install --frozen-lockfile
pnpm --filter '@codex-omni/web...' build
mkdir -p deploy/certs
cd deploy
docker compose up -d --build
```

启动前通过 `CODEX_OMNI_ORIGIN` 设置 Compose 的公开 Origin，并将 Nginx 的 `example.com` 换成实际域名，在服务器本地的 `deploy/certs/` 放入 `fullchain.pem`、`privkey.pem`。`deploy/*.env` 和 `deploy/certs/` 已由 Git 忽略，示例文件可以正常提交。Docker 构建也排除了本机依赖、数据和私有环境文件；Studio 参数通过构建变量显式传入。首次访问通过页面创建管理员。

Nginx 需保留 WebSocket 的 `Upgrade` / `Connection` 头、足够长的读写超时、静态页面的 `index.html` 回退和安全响应头；加载第三方统计脚本时按实际情况调整 CSP。

## 每日历史清理

npm 实例可使用独立的 Python 维护任务，无需依赖源码构建产物。示例以
`/var/lib/codex-omni-npm/codex-omni.db` 为数据库，运行目录取数据库旁的 `runtime/`。

```bash
python3 deploy/retention.py --database /var/lib/codex-omni-npm/codex-omni.db --days 7
python3 -m unittest discover -s deploy -p test_retention.py -v

sudo install -d -m 755 /usr/local/lib/codex-omni-maintenance
sudo install -m 644 deploy/retention.py /usr/local/lib/codex-omni-maintenance/retention.py
sudo install -m 644 deploy/codex-omni-retention.service /etc/systemd/system/
sudo install -m 644 deploy/codex-omni-retention.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now codex-omni-retention.timer
systemctl list-timers codex-omni-retention.timer
journalctl -u codex-omni-retention.service -n 30 --no-pager
```

默认每天 UTC 03:30（北京时间 11:30），附加最多 5 分钟随机延迟。
仅清理超过 7 天无活动的会话及其消息、运行记录和关联历史，以及过期的已完成或已取消任务。
运行中、置顶、收藏、排队、待审批、活动终端、未完成任务或启用的定时任务引用的会话会保留。
判断活动时间同时检查会话、消息、运行心跳等记录。

关联的 Codex/Claude 历史仅按已删除会话的线程 ID 清理，共享线程会保留。
项目文件、供应商凭据、主题、插件和 Skills 不在清理范围内。
运行库锁定或中途退出时，`retention-pending.json` 保留重试队列。
维护任务不重启应用，也不对在线数据库执行需要独占锁的 `VACUUM`。

其他数据目录须同时修改 service 的 `WorkingDirectory`、`CODEX_OMNI_DATABASE`、
`ReadWritePaths` 和 `ConditionPathExists`。调整保留天数修改 service 的 `--days`，
调整执行时间修改 timer 的 `OnCalendar`，然后执行 `systemctl daemon-reload` 并重启 timer。
脚本默认只读预览，只有传入 `--apply` 才会删除数据。

## 运行与验证

```bash
systemctl status codex-omni-source codex-omni-prefix-proxy
journalctl -u codex-omni-source -f
node --test deploy/path-prefix-proxy.test.mjs
```

公网入口使用 HTTPS / WSS，服务端口仅监听回环地址或受控内网。Provider 凭据、SQLite 数据和客户端运行目录均保存在服务器本地。
