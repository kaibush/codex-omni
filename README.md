# Codex Omni

> 面向远程服务器的 Codex / Claude Code 一体化 Web 工作台：一条命令安装，前后端同进程运行，支持多工程、跨供应商续聊、中途实时转向、内置终端与进程树资源管理。

![Node.js](https://img.shields.io/badge/Node.js-22.13%2B-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111827)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)

## 界面预览

<table>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/home-dashboard.png" alt="首页工作台" />
      <p align="center"><b>首页工作台</b> · 工程空间、近期多客户端会话与实时主机资源</p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/workspace-chat.png" alt="对话工作台" />
      <p align="center"><b>对话工作台</b> · 流式输出、可折叠思考/工具轴与悬浮输入栏</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/terminal-processes.png" alt="全局终端进程管理" />
      <p align="center"><b>终端进程管理</b> · 跨工程进程树内存/CPU 监控与一键释放空闲进程</p>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/mobile-workspace.png" alt="移动端适配" width="240" />
      <p align="center"><b>移动端 / iOS 适配</b> · 顶部资源条、触控抽屉与独立滚动对话流</p>
    </td>
  </tr>
</table>

## 一眼了解

Codex Omni 把 Codex 和 Claude Code 跑在远程服务器上，用电脑或手机浏览器完成「打开工程 → 提问 → 改文件 → 看 Diff → 终端验证 → 提交」的闭环。

- **零编译安装**：数据库使用 Node 内置 `node:sqlite`，内置终端使用全平台预编译 `@lydell/node-pty`，Linux / macOS / Windows 安装无需 `python3`、`make`、`g++`。
- **前后端一体**：全局安装包内置编译好的前端页面（`public/`）与 Fastify 后端、WebSocket、Codex SDK 与 Claude Agent SDK，启动单个 `codex-omni` 进程即可同时提供网页和 API。
- 单机仍可直接启动 `codex-omni`。从 v0.2.0 起，还可以在同一个主控台管理多台服务器。登录主控后，在「设置 → 客户端节点」生成接入命令，由远程 Agent 主动连接主控。详见[多节点接入、升级与回滚](docs/多节点部署.md)。
- Worker 可以读写工程文件并启动终端。只接入可信主控和节点，**切勿直接把裸 HTTP 端口暴露到公网**。跨网络访问请配置 HTTPS 和 WebSocket 反向代理。

## 核心功能

- **多客户端对话工作台**：同一工程可分别创建 Codex 与 Claude Code 对话；支持流式输出、运行中实时插入转向（`turn/steer`）、消息队列、审批、草稿与失败自动重试。
- **工程与会话管理**：浏览服务器目录创建工程；会话支持搜索、重命名、置顶、归档、分叉、回退检查点与导出。
- **供应商与跨供应商续聊**：按客户端管理供应商、模型目录与默认模型；同一客户端切换供应商支持「当前对话直接继续」（复用原生会话 ID，凭据按运行隔离）或「新建续接对话」。
- **Claude Code 完整支持**：原生计划审批、提问表单、工具审批、子智能体与后台任务、单独停止子任务、思考强度、预算、原生命令、Skills / MCP 与 Hooks。
- **文件工作区与 Git**：文件树/文件名/内容一体化搜索、CodeMirror 编辑、Markdown 预览、冲突提示，以及分支切换、staged/working-tree Diff、暂存与提交。
- **内置终端与全局进程管理**：xterm.js + 预编译 `@lydell/node-pty`，支持普通终端与可持久化「终端对话」；顶栏常驻终端进程徽标，统一查看跨工程所有终端的实时进程树内存/CPU 占用，并一键停止空闲或全部终端释放物理资源。
- **运行中心与系统设置**：查看实时 Run、Worker PID、主机 CPU/内存/存储监控、Prompt 模板、项目规则、Skills、MCP、定时任务与 GitHub Releases 更新检查。

---

## 安装与运行

### 环境要求

- **Node.js `22.13+`**（推荐 Node 22 LTS 或 Node 24 LTS）
- 无需安装 `python3`、`make`、`g++`

### 第 1 步：安装 CLI

从 GitHub Release 一条命令全局安装（已包含前后端与双客户端 SDK）：

```bash
npm i -g https://github.com/kaibush/codex-omni/releases/latest/download/codex-omni.tgz
```

验证安装成功：

```bash
codex-omni --version
```

> 若 npm Registry 已发布，也可直接执行 `npm i -g @kaibush/codex-omni`。

### 第 2 步：运行方式（二选一）

装完后**不需要**再单独起前端或数据库，直接跑 `codex-omni` 即可同时提供前端页面和后端 API。根据你的使用场景二选一：

#### 方式 A：直接前台运行（适合本机使用或快速试跑）

```bash
# 仅本机访问（默认监听 127.0.0.1:8790，数据库在当前目录 ./data/codex-omni.db）
codex-omni
```

如果是远程服务器临时体验、需要用局域网 IP 访问：

```bash
codex-omni start --host 0.0.0.0 --port 8790 --data /var/lib/codex-omni/codex-omni.db
```

> 前台运行时，按 `Ctrl+C` 或关闭当前 SSH 窗口后服务会随之停止。长期部署在 Linux 服务器上请按下面「方式 B」装成后台服务。

#### 方式 B：安装为 Linux `systemd` 后台常驻服务（推荐服务器长期使用）

装成 systemd 服务后，断开 SSH 不会退出、异常自动拉起、重启机器自动开机启动：

**1）查出 `codex-omni` 与 `node` 的绝对路径，并创建固定数据目录：**

```bash
which codex-omni
dirname "$(which node)"
sudo mkdir -p /var/lib/codex-omni
```

> 如果用 `nvm` 安装的 Node，路径通常类似 `/root/.nvm/versions/node/v24.18.0/bin`；系统包管理器安装的一般是 `/usr/bin`。请把下面配置里的路径替换成你机器上实际输出的路径。

**2）创建 `/etc/systemd/system/codex-omni.service`：**

```ini
[Unit]
Description=Codex Omni Web Workbench
After=network.target

[Service]
Type=simple
WorkingDirectory=/var/lib/codex-omni
# 把下面 PATH 里的第一段换成你机器上 `dirname "$(which node)"` 的结果
Environment=PATH=/usr/local/bin:/usr/bin:/bin
Environment=CODEX_OMNI_HOST=127.0.0.1
Environment=CODEX_OMNI_PORT=8790
Environment=CODEX_OMNI_DATABASE=/var/lib/codex-omni/codex-omni.db
Environment=CODEX_OMNI_INSTANCE=prod
# 如通过 HTTPS 域名反代访问，请取消下面两行注释并填你的域名：
# Environment=CODEX_OMNI_ORIGIN=https://codex.example.com
# Environment=COOKIE_SECURE=true
# 如不需要反代、仅内网 IP 直连，可把上面 CODEX_OMNI_HOST 改为 0.0.0.0

# 把下面路径换成你机器上 `which codex-omni` 的实际输出
ExecStart=/usr/local/bin/codex-omni
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

**3）加载并启动服务（含开机自启）：**

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now codex-omni
```

**4）常用运维命令：**

```bash
# 查看运行状态
sudo systemctl status codex-omni

# 实时查看日志
sudo journalctl -u codex-omni -f

# 健康检查（返回 {"ok":true} 即成功）
curl http://127.0.0.1:8790/api/health
```

### 第 3 步：首次登录

浏览器打开 `http://127.0.0.1:8790`（或你配置的域名/IP），首次进入页面会自动引导创建管理员账户。也可以先用命令行预建管理员：

```bash
CODEX_OMNI_DATABASE=/var/lib/codex-omni/codex-omni.db \
  codex-omni user create --username admin --password 'change-this-password'
```

登录后在侧栏「供应商」配置 Codex 或 Claude Code 的 API Key / Base URL（或选用原生目录），再添加本地工程目录即可开始使用。

### 第 4 步：公网 HTTPS 反代（推荐 Caddy）

因为 `codex-omni` 已经内置前端静态资源，Caddy 配置极简（自动签发 HTTPS 证书）：

```caddy
codex.example.com {
	@api path /api /api/*
	handle @api {
		reverse_proxy 127.0.0.1:8790 {
			flush_interval -1
			transport http {
				read_timeout 3600s
				write_timeout 3600s
			}
		}
	}

	handle {
		encode zstd gzip
		reverse_proxy 127.0.0.1:8790
	}
}
```

> Nginx、子路径反代、源码部署与安全细节见 [部署与 HTTPS](docs/部署与HTTPS.md)。

### 第 5 步：日常升级

升级前先等任务结束，停服并备份数据库所在目录及外置客户端目录。用原来的安装账号更新，保持服务用户、工作目录和数据库路径不变。多节点部署请[先升级主控，再逐台升级节点](docs/多节点部署.md)。

```bash
npm i -g https://github.com/kaibush/codex-omni/releases/latest/download/codex-omni.tgz
sudo systemctl restart codex-omni
```

---

## 本地源码开发

```bash
pnpm install
pnpm dev
```

如果要用当前仓库自己对话开发，请改用不会热重启 Server 的命令，避免改文件触发热加载中断运行中的任务：

```bash
pnpm dev:stable
```

- 开发前端：`http://localhost:5173`
- 开发 API：`http://localhost:8790`
- 预创建管理员：`pnpm user:create --username admin --password 'change-this-password'`
- 本地打包发布包：`pnpm pack:release`（详见 [安装与发布](docs/安装与发布.md)）

### 服务器源码运行

服务器可直接运行当前仓库构建出的服务，无需重新安装 npm 包。支持独立域名和自定义子路径；安装步骤见 [部署与 HTTPS](docs/部署与HTTPS.md)。配置好 `codex-omni-source` 后，在仓库根目录执行：

```bash
pnpm deploy:web     # 修改前端后构建发布，刷新网页即可，无需重启后端
pnpm deploy:server  # 修改后端或运行时包后构建并重启源码服务
pnpm deploy         # 同时发布前后端
```

后端重启会中断该服务中运行的对话与终端；如果正用它修改源码，先完成当前任务再发布后端。迁移时将 `CODEX_OMNI_DATABASE` 指向原数据库，并保留同级数据目录，即可继续使用原账户、工程、会话和供应商配置。

## 使用 Claude Code 与跨供应商续聊

1. 在「供应商」选择 Claude Code，添加 Anthropic Messages 兼容供应商的 Base URL、API Key 和模型；也可选择「客户端原生配置」复用固定目录登录态。
2. 新建对话时选择 Codex 或 Claude Code；创建后客户端固定，两种客户端各自保留默认供应商，同一工程共享文件工作区。
3. 切换同一客户端的供应商时，默认「在当前对话继续」（使用原会话 ID 从固定 HOME 恢复，仅切换独立 Worker 凭据与配置，不改写共享登录文件），也可选择「新建续接对话」。

Codex 与 Claude Code 各自使用固定 HOME，默认位于数据库同级目录的 `runtime/clients/codex` 和 `runtime/clients/claude-code`，可通过 `CODEX_OMNI_CODEX_HOME`、`CODEX_OMNI_CLAUDE_HOME` 覆盖。

## 版本检查与更新

Codex Omni 启动后会读取 [`kaibush/codex-omni`](https://github.com/kaibush/codex-omni) 的最新 GitHub Release，之后每 1 小时检查一次；发现新版本时会在界面提醒，也可在「系统设置 → 版本更新」查看更新说明并手动检查。

## 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `CODEX_OMNI_HOST` | `127.0.0.1` | 监听地址；仅局域网直连时可改为 `0.0.0.0` |
| `CODEX_OMNI_PORT` | `8790` | 服务端口 |
| `CODEX_OMNI_DATABASE` | `./data/codex-omni.db` | SQLite 数据库路径（同目录下会自动创建 `runtime/`） |
| `CODEX_OMNI_HUB` | `true` | 设为 `false` 可关闭主控功能，等同于 `start --no-hub` |
| `CODEX_OMNI_LOCAL_NODE` | `true` | 设为 `false` 时主控不列出本机节点，并停用本机定时任务、桌面自启及主机指标 |
| `CODEX_OMNI_HUB_URL` | 空 | 为 `start` 指定上级主控地址，保留本站 Web 服务并接入上级主控 |
| `CODEX_OMNI_HUB_TOKEN` | 空 | 节点首次接入时临时提供注册令牌，成功后移除，后续启动读取数据库同目录的凭据 |
| `CODEX_OMNI_CODEX_HOME` | 数据库目录下的 `runtime/clients/codex` | Codex 固定配置、登录与会话目录 |
| `CODEX_OMNI_CLAUDE_HOME` | 数据库目录下的 `runtime/clients/claude-code` | Claude Code 固定配置、登录与会话目录 |
| `CODEX_OMNI_INSTANCE` | 空（随机 id） | 同库多进程时的实例名；生产建议设为 `prod` |
| `CODEX_OMNI_ORIGIN` | 空（回显请求 Origin） | CORS Origin 白名单，逗号分隔；HTTPS 生产应设为站点域名 |
| `COOKIE_SECURE` | `false` | HTTPS 部署时设为 `true` |
| `CODEX_OMNI_STATIC` | 打包内的 `public/` | 自定义前端静态目录 |
| `CODEX_OMNI_FS_ROOTS` | 系统根目录 | 工程目录浏览范围，逗号分隔 |
| `CODEX_OMNI_VERSION` | `package.json` 的 version | 覆盖展示/比较用的版本号 |
| `CODEX_OMNI_GITHUB_REPO` | `kaibush/codex-omni` | 应用内更新检查读取的 GitHub Releases 仓库 |
| `CODEX_OMNI_SHELL` | 当前用户登录 shell | 工程终端启动的 shell；systemd 环境下会自动回退到 zsh/bash |
| `VITE_STUDIO_URL` | 空 | 可选 Studio 地址；前端构建时读取 |
| `VITE_PLUGIN_REGISTRY_URL` | 空 | 可选插件市场地址；未设置时复用 Studio 地址 |
| `CODEX_OMNI_WEB_ALLOWED_HOSTS` | 空 | 开发服务允许的额外 Host，逗号分隔 |

## 本地自检

```bash
pnpm ci:check
```

等价于 `pnpm typecheck && pnpm test && pnpm lint && node scripts/check-codex-sdk.mjs`。

## 工程结构

- `apps/web`：React + Vite 工作台（`@codex-omni/web`）
- `apps/server`：Fastify API、WebSocket 与 `codex-omni` CLI（`@codex-omni/server`）
- `packages/protocol`：HTTP / WS / Bridge 的 Zod 协议（`@codex-omni/protocol`）
- `packages/db`：`node:sqlite` 兼容层、schema 与 repository（`@codex-omni/db`）
- `packages/codex-runtime`：Codex SDK Bridge Worker（`@codex-omni/codex-runtime`）
- `packages/claude-runtime`：Claude Agent SDK Bridge Worker（`@codex-omni/claude-runtime`）
- `packages/agent-runtime`：客户端共用的进程桥接与生命周期管理（`@codex-omni/agent-runtime`）
- `packages/node-tunnel` 负责主控与节点之间的 HTTP 和 WebSocket 多路复用、心跳与重连。

## 许可

源码以本仓库为准。仓库暂未附加 LICENSE 文件。
