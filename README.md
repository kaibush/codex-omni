# Codex Omni

> 面向远程服务器的 Codex / Claude Code 一体化 Web 工作台：前后端同进程运行，支持单机部署、主控管理多节点、多工程、跨供应商续聊、中途实时转向、内置终端与进程树资源管理。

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
- Worker 可以读写工程文件并启动终端。只接入可信主控和节点，跨网络访问请配置 HTTPS 和 WebSocket 反向代理。

## 核心功能

- **多客户端对话工作台**：同一工程可分别创建 Codex 与 Claude Code 对话；支持流式输出、运行中实时插入转向（`turn/steer`）、消息队列、审批、草稿与失败自动重试。
- **工程与会话管理**：浏览服务器目录创建工程；会话支持搜索、重命名、置顶、归档、分叉、回退检查点与导出。
- **供应商与跨供应商续聊**：按客户端管理供应商、模型目录与默认模型；同一客户端切换供应商支持「当前对话直接继续」（复用原生会话 ID，凭据按运行隔离）或「新建续接对话」。
- **Claude Code 完整支持**：原生计划审批、提问表单、工具审批、子智能体与后台任务、单独停止子任务、思考强度、预算、原生命令、Skills / MCP 与 Hooks。
- **文件工作区与 Git**：文件树/文件名/内容一体化搜索、CodeMirror 编辑、Markdown 预览、冲突提示，以及分支切换、staged/working-tree Diff、暂存与提交。
- **内置终端与全局进程管理**：xterm.js + 预编译 `@lydell/node-pty`，支持普通终端与可持久化「终端对话」；顶栏常驻终端进程徽标，统一查看跨工程所有终端的实时进程树内存/CPU 占用，并一键停止空闲或全部终端释放物理资源。
- **运行中心与系统设置**：查看实时 Run、Worker PID、主机 CPU/内存/存储监控、Prompt 模板、项目规则、Skills、MCP、定时任务与 GitHub Releases 更新检查。

---

## 部署导航

- [选择单机、主控或子 Agent](#选择部署形态)
- [单机：从 0 手动安装与运行](#单机从-0-手动安装与运行)
- [多节点：从 0 部署主控与子 Agent](#多节点从-0-部署主控与子-agent)
- [旧版本升级：保留单机、升级主控、改为子 Agent 或保留旧站点接入](#从旧版本升级)
- [源码部署与开发](#源码部署与开发)
- [Docker Compose 部署](#docker-compose-部署)
- [数据目录与备份](#数据目录与备份)
- [环境变量](#环境变量) · [常见问题](#常见问题) · [本地自检](#本地自检)

本文按当前仓库 **v0.2.9** 的 CLI 编写；旧版本（例如 v0.1.25）升级流程见下文。示例中的域名、账号、安装路径和数据库路径都要按实际环境替换。单机、Hub 与 Agent 使用同一个安装包；安装包已包含前端、后端及双客户端 SDK，无需额外部署 Vite 或数据库服务。

## 选择部署形态

| 需求                     | 启动命令                                             | 行为                                                         |
| ------------------------ | ---------------------------------------------------- | ------------------------------------------------------------ |
| 一台机器直接使用         | `codex-omni start`                                   | 默认启用主控和本机节点；没有远程节点时仍可直接使用本机工作台 |
| 单机使用并关闭主控功能   | `codex-omni start --no-hub`                          | 保留本机 Web 工作台，关闭主控和节点网关                      |
| 主控也执行工程任务       | `codex-omni hub`                                     | 提供统一入口，管理本机与远程节点                             |
| 主控只列出远程节点       | `codex-omni hub --no-local-node`                     | 不列出本机节点，停用本机定时任务、桌面自启和主机指标         |
| 子 Agent，仅从主控访问   | `codex-omni agent --hub https://hub.example.com`     | 在节点本机执行任务，主动连接主控，不提供独立 Web 登录入口    |
| 保留旧站点，同时接入主控 | `codex-omni start --hub-url https://hub.example.com` | 原网页和原登录入口继续可用，同时可从上级主控进入             |

表中的 Agent 和混合模式命令适用于**已完成首次注册**的节点；第一次运行需要注册令牌。`start --hub` 是启用本机主控的开关；接入上级主控要用 `start --hub-url <url>`，独立 Agent 则用 `agent --hub <url>`。

```mermaid
flowchart LR
  Browser[电脑或手机浏览器] -->|HTTPS / WSS| Hub[主控 Hub]
  AgentA[子 Agent A] -->|主动建立 WSS 隧道| Hub
  AgentB[子 Agent B] -->|主动建立 WSS 隧道| Hub
  Hub --- Local[本机执行节点，可选]
```

主控保存账号、节点注册信息和主控自己的数据；各节点的工程文件、会话历史、客户端配置、终端及数据库仍在各自机器上。接入主控不会自动搬迁文件或合并旧站点账号。登录主控后可通过隧道访问已接入节点，无需再登录每个节点的旧站点；供应商配置可以在节点上配置，也可以从主控界面分发到选中的节点。

`--no-local-node` 用于选择界面和后台行为，并不提供系统权限隔离。主控和 Agent 都应使用只拥有所需工程权限的账号；接入主控意味着允许其操作节点文件、终端，并接收分发的供应商密钥。

## 单机：从 0 手动安装与运行

### 1. 准备系统与安装账号

运行要求是 **Node.js 22.13+**，推荐 Node 24 LTS；源码构建另需 pnpm 10.15.1。Linux / macOS / Windows 均可安装 CLI。以下常驻部署步骤以 **Ubuntu / Debian、Bash、systemd** 为例，macOS / Windows 可先使用前台运行方式。

在服务器上，以之后实际运行服务、且能访问工程目录的账号登录。**Node 和 npm 包都用这个账号安装**；仅安装系统依赖、创建系统目录和管理 systemd 时使用 `sudo`。已有实例升级时沿用旧账号，不要先按新安装流程创建另一套数据。

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git xz-utils gnupg
```

发布包使用 Node 内置 SQLite 和预编译终端依赖，常规安装无需 `python3`、`make`、`g++`。需要 Git 操作时保留 `git`。服务器应能访问 GitHub、Node.js 下载站、npm，以及实际使用的模型供应商。

### 2. 安装 Node.js

已有符合要求的 Node 可跳过安装，先检查 `node --version`。没有 Node 时，可以用 nvm 在当前账号下安装：

```bash
curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh -o /tmp/codex-omni-nvm-install.sh
bash /tmp/codex-omni-nvm-install.sh
export NVM_DIR="$HOME/.nvm"
. "$NVM_DIR/nvm.sh"
nvm install 24
nvm alias default 24
node --version
npm --version
```

也可以使用官方 Node 安装器或系统包安装满足版本要求的 Node。nvm 的目录包含具体 Node 版本，后续升级 Node 时需要同步修改 systemd 的 `PATH` 和 CLI 路径。

### 3. 安装 Codex Omni

```bash
npm install -g https://github.com/kaibush/codex-omni/releases/latest/download/codex-omni.tgz
codex-omni --version
codex-omni --help
```

生产环境可以固定 Release 版本，例如：

```bash
npm install -g https://github.com/kaibush/codex-omni/releases/download/v0.2.9/codex-omni.tgz
```

如目标版本已发布到 npm Registry，也可用 `npm install -g @kaibush/codex-omni`。已有离线包时用 `npm install -g /path/to/codex-omni-0.2.9.tgz`；安装时仍需可用的依赖或 npm 缓存。

### 4. 固定数据目录并前台试运行

下面创建的数据目录归当前安装账号所有：

```bash
sudo install -d -m 700 -o "$(id -un)" -g "$(id -gn)" /var/lib/codex-omni
cd /var/lib/codex-omni
codex-omni start --host 127.0.0.1 --port 8790 --data /var/lib/codex-omni/codex-omni.db
```

在另一个 SSH 窗口检查：

```bash
curl -fsS http://127.0.0.1:8790/api/health
```

返回 `{"ok":true}` 表示服务可用。如果浏览器在服务器本机，打开 `http://127.0.0.1:8790`。远程服务器可在**自己电脑的终端**建立 SSH 转发，再打开这个地址：

```bash
ssh -N -L 8790:127.0.0.1:8790 your-user@your-server
```

首次进入网页会引导创建管理员，密码至少 8 位。也可以在服务停止时，用相同账号和同一个数据库预建管理员：

```bash
CODEX_OMNI_DATABASE=/var/lib/codex-omni/codex-omni.db \
  codex-omni user create --username admin --password 'replace-with-your-own-password'
```

已有管理员的旧实例不需要重新创建。登录后，在「供应商」配置 Codex / Claude Code 的 API Key、Base URL 和模型，或选择已有的原生客户端配置目录；然后添加该账号有权限访问的工程目录，创建对话并验证终端。

按 `Ctrl+C` 停止前台进程后，再配置常驻服务。前台进程会随 SSH 断开而停止，不能与下面的服务同时操作同一数据库。

### 5. 安装 systemd 常驻服务

**在安装 CLI 的同一个账号下**执行。先保存运行配置：

```bash
sudo install -d -m 755 /etc/codex-omni
sudo tee /etc/codex-omni/server.env >/dev/null <<'EOF'
CODEX_OMNI_HOST=127.0.0.1
CODEX_OMNI_PORT=8790
CODEX_OMNI_DATABASE=/var/lib/codex-omni/codex-omni.db
CODEX_OMNI_INSTANCE=prod
CODEX_OMNI_HUB=true
CODEX_OMNI_LOCAL_NODE=true
COOKIE_SECURE=false
EOF
sudo chmod 600 /etc/codex-omni/server.env
```

再生成服务文件。这里自动写入当前账号、当前 Node 目录与 CLI 绝对路径，适用于 nvm 安装：

```bash
omni_service_user="$(id -un)"
omni_service_group="$(id -gn)"
omni_node_dir="$(dirname "$(command -v node)")"
omni_cli_path="$(command -v codex-omni)"
sudo tee /etc/systemd/system/codex-omni.service >/dev/null <<EOF
[Unit]
Description=Codex Omni Web Workbench
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$omni_service_user
Group=$omni_service_group
WorkingDirectory=/var/lib/codex-omni
Environment="PATH=$omni_node_dir:/usr/local/bin:/usr/bin:/bin"
Environment=NODE_ENV=production
EnvironmentFile=/etc/codex-omni/server.env
ExecStart="$omni_cli_path" start
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now codex-omni
sudo systemctl status codex-omni --no-pager
curl -fsS http://127.0.0.1:8790/api/health
```

常用命令：

```bash
sudo journalctl -u codex-omni -f
sudo systemctl restart codex-omni
sudo systemctl stop codex-omni
```

修改服务文件或 drop-in 后执行 `daemon-reload` 再重启；只修改 `server.env` 时重启即可。重启会中断该实例运行中的对话和终端，请先等任务结束。

### 6. 配置 HTTPS 与 WebSocket 反代

仅通过本机或 SSH 转发访问时可继续使用 HTTP。跨网络访问主控或站点时，准备解析到服务器的域名和有效证书，以 HTTPS / WSS 提供入口；主控的 `8790` 保持仅监听回环地址，开放反代的 `80/443`。

下面以 Caddy 为例，已经安装时跳过安装命令。Ubuntu / Debian 可按 [Caddy 官方安装文档](https://caddyserver.com/docs/install#debian-ubuntu-raspbian)安装：

```bash
sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
sudo chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
sudo apt-get update
sudo apt-get install -y caddy
```

编辑 `/etc/codex-omni/server.env`，增加或修改以下两项（Origin 不带路径前缀）：

```dotenv
CODEX_OMNI_ORIGIN=https://codex.example.com
COOKIE_SECURE=true
```

将下面站点块加入 `/etc/caddy/Caddyfile`，把域名换成自己的，保留已有站点配置：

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

Caddy 会处理 WebSocket Upgrade 并自动签发证书。确认 DNS、生效的防火墙 / 云安全组和 `80/443` 可达后执行：

```bash
sudo systemctl restart codex-omni
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
curl -fsS https://codex.example.com/api/health
```

从域名登录后测试一次对话流式输出和终端。Nginx、子路径挂载（如 `/omni`）及源码反代配置见[部署与 HTTPS](docs/部署与HTTPS.md)。HTTPS 入口和 HTTP 直连不要混用同一套 Cookie 配置。

## 多节点：从 0 部署主控与子 Agent

### 1. 选主控并完成基础安装

选一台能被浏览器和各 Agent 访问的机器，按上面的单机流程安装 CLI、固定数据目录、创建管理员、配置 systemd 和 HTTPS。**各机器独立安装，同版本优先，Node 均需 22.13+。** 主控域名示例为 `https://hub.example.com`，将主控配置中的 `CODEX_OMNI_ORIGIN` 与 Caddy 域名都改为这个地址。

新版默认 `start` 已启用主控；也可以把服务的 `ExecStart` 明确写为：

```ini
# 将 CLI 路径换成主控机器的实际安装路径
ExecStart=/absolute/path/to/codex-omni hub
```

如果主控只列出远程节点，用：

```ini
ExecStart=/absolute/path/to/codex-omni hub --no-local-node
```

修改后 `sudo systemctl daemon-reload && sudo systemctl restart codex-omni`。如果是已有实例，先走[旧版本升级](#从旧版本升级)，保留本机节点以便验收原工程，再根据需要关闭本机展示。

### 2. 在主控生成接入令牌

登录主控，在「设置 → 客户端节点」（`/settings/nodes`）点击「接入新客户端」，填写节点名称、标签等信息，生成一次性接入命令。也可从主控总览的同名按钮进入向导。

检查生成的地址确实能从子 Agent 访问：应是 `https://hub.example.com`，而非主控的 `127.0.0.1`。主控若挂在 `/omni`，地址应为 `https://hub.example.com/omni`；反代需去掉上游路径前缀并设置 `X-Forwarded-Prefix: /omni`，前缀只出现一次。生成地址默认采用 `CODEX_OMNI_ORIGIN` 中第一个明确的 Origin。

每个节点分别生成令牌。令牌有有效期和使用次数限制，首次注册成功后使用持久凭据重连，不要每次启动都重新注册。

### 3. 在子 Agent 机器安装并首次接入

在另一台机器，使用有工程访问权限的服务账号，按单机步骤 1～3 安装 Node 和同版本 Codex Omni。**新 Agent** 可以使用下面的数据目录；旧实例转成 Agent 要使用原数据库，见升级流程。

```bash
sudo install -d -m 700 -o "$(id -un)" -g "$(id -gn)" /var/lib/codex-omni-agent
cd /var/lib/codex-omni-agent
curl -fsS https://hub.example.com/api/health
read -rsp '粘贴一次性接入令牌: ' omni_enroll_token
printf '\n'
CODEX_OMNI_HUB_TOKEN="$omni_enroll_token" \
  codex-omni agent --hub https://hub.example.com --name worker-01 \
  --data /var/lib/codex-omni-agent/codex-omni.db
unset omni_enroll_token
```

按实际主控地址替换上述 URL；令牌就是向导生成的 `omni_enroll_...`。也可以直接执行向导生成的命令，并补上固定的 `--data` 路径。使用交互输入可避免把令牌留在 shell 历史中。

等主控显示节点在线后，按 `Ctrl+C` 停止前台 Agent；上面的 `unset` 会在命令退出后执行。首次接入会在**数据库同目录**创建 `node-credentials.json`，示例路径为 `/var/lib/codex-omni-agent/node-credentials.json`。该文件包含节点身份和密钥，按凭据保护，不能复制给另一台节点使用。

独立 Agent 在本机使用 Unix socket 或回环随机端口处理请求，不需要对公网开放 `8790` 或部署节点 HTTPS 反代；只需能主动访问主控的 HTTPS 注册接口和 WSS 隧道。浏览器始终访问主控。

### 4. 安装子 Agent 常驻服务

仍在首次注册所用的账号下执行。确认前台 Agent 已退出，生成无注册令牌的服务：

```bash
omni_agent_user="$(id -un)"
omni_agent_group="$(id -gn)"
omni_agent_node_dir="$(dirname "$(command -v node)")"
omni_agent_cli_path="$(command -v codex-omni)"
sudo tee /etc/systemd/system/codex-omni-agent.service >/dev/null <<EOF
[Unit]
Description=Codex Omni Remote Node Agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$omni_agent_user
Group=$omni_agent_group
WorkingDirectory=/var/lib/codex-omni-agent
Environment="PATH=$omni_agent_node_dir:/usr/local/bin:/usr/bin:/bin"
Environment=NODE_ENV=production
ExecStart="$omni_agent_cli_path" agent --hub https://hub.example.com --data /var/lib/codex-omni-agent/codex-omni.db
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now codex-omni-agent
sudo systemctl status codex-omni-agent --no-pager
sudo journalctl -u codex-omni-agent -f
```

将服务中的主控地址换成首次注册时的同一地址，包括子路径。需要外置客户端 HOME、额外工具路径等配置时，在该服务的 `Environment` 或 `EnvironmentFile` 中保留相应设置。重启只读取已有 `node-credentials.json`，不再传 `--token`，也不保留 `CODEX_OMNI_HUB_TOKEN`。

### 5. 验收并增加更多节点

1. 打开主控 `/hub` 或「客户端节点」，确认节点在线、版本正确，主机指标持续更新。
2. 切换到远程节点，添加该机器上的工程目录，检查已有文件、会话、供应商配置和终端；可在终端用 `hostname` 确认执行位置。
3. 发起一次对话，检查流式消息和工具操作。新节点需要配置可用的模型供应商，接入本身不会自动复制主控供应商。
4. 执行 `sudo systemctl restart codex-omni-agent`，确认原节点重新上线，列表中没有新增重复节点。
5. 其余服务器分别重复生成令牌、安装、注册和常驻步骤，数据目录与凭据留在各自机器。

反代必须覆盖整个 `/api/`，允许长连接和 WebSocket，包含 `/api/hub/tunnel`、`/api/ws` 和 `/api/nodes/<nodeId>/api/...`；使用 Nginx 时关闭影响流式输出的缓冲，并按上传需求配置请求体上限。完整说明见[多节点部署与升级](docs/多节点部署.md)。

## 从旧版本升级

先选择升级后的角色，再操作对应分支。以 v0.1.25 升到 v0.2.9 为例，已有单机可以直接成为主控；需要执行任务的旧服务器可以成为子 Agent，也可以保留站点同时接入。

### 1. 所有旧实例先做：确认路径、停服、备份、升级程序

**先升级主控并验收，再逐台升级 Agent。** 不要在所有机器同时停服。下面以 npm 安装、服务名 `codex-omni` 为例，源码服务常见名称是 `codex-omni-source`，已有 Agent 则是 `codex-omni-agent`。

**1）记录旧启动方式和配置：**

```bash
codex-omni --version
sudo systemctl cat codex-omni
sudo systemctl show codex-omni --property=User --property=WorkingDirectory --property=ExecStart
```

同时检查原 `EnvironmentFile`、drop-in、反代配置及实际运行日志，记录数据库绝对路径和外置客户端 HOME。默认数据库相对于**进程工作目录**，不一定相对于仓库根目录：源码旧实例可能在 `apps/server/data/`；很早的版本可能使用 `data/codex-web.db`。代码仅在默认新库不存在、旧库存在时回退读取旧文件，升级时最好明确指定原库路径，**不必改名**。

源码实例没有全局 CLI 时，在原仓库根目录用 `node apps/server/dist/cli/codex-omni.js --version` 检查版本；备份命令中记录版本的那一行也做同样替换。

**2）等待对话和终端任务结束，停止所有操作该数据库的进程，备份整个数据目录：**

```bash
# 按旧实例修改：数据库同级目录，不能随意改为一个新目录
omni_service=codex-omni
omni_data_dir=/var/lib/codex-omni
omni_backup_dir="$HOME/codex-omni-backups/$(date -u +%Y%m%dT%H%M%SZ)"
umask 077
mkdir -p "$omni_backup_dir"
codex-omni --version > "$omni_backup_dir/version.txt"
sudo systemctl cat "$omni_service" > "$omni_backup_dir/service.txt"
sudo systemctl stop "$omni_service"
sudo tar -czpf "$omni_backup_dir/data.tar.gz" -C "$omni_data_dir" .
sudo chmod 600 "$omni_backup_dir/data.tar.gz"
sudo tar -tzf "$omni_backup_dir/data.tar.gz" >/dev/null
```

如果原来是前台、PM2、容器或其他进程管理方式，使用其对应停止命令，不能只停一个新建的 systemd 服务。另行备份实际的服务文件、drop-in、环境文件和反代配置；`service.txt` 是配置记录，不是可以直接恢复的单元文件。工程文件和数据库目录外的 Codex / Claude Code HOME 也需单独备份。详见[数据目录与备份](#数据目录与备份)。

**3）用原安装账号更新 CLI：**

```bash
npm install -g https://github.com/kaibush/codex-omni/releases/download/v0.2.9/codex-omni.tgz
codex-omni --version
```

日常升级到更新版本时可将 URL 换成 `releases/latest/download/codex-omni.tgz`，或明确指定目标标签。升级 npm 包不会替你修改 systemd 配置。保留原服务用户、工作目录、数据库路径、客户端 HOME 和工程权限；如果同时换了 Node，核对新 CLI 绝对路径和服务 `PATH`。

**源码安装**将上面的 npm 更新替换为[更新源码实例](#更新源码实例)的获取版本和安装依赖命令，然后执行 `pnpm build` 并发布前端；保持停服，完成下面的角色配置后再启动原源码服务。源码实例的 `codex-omni` 命令相应替换为原 Node 和 `dist/cli/codex-omni.js`，注意命令路径相对于实际工作目录。**Docker 安装**按下文的卷备份和重建流程操作。各部署方式都无需建立新数据库。

以下分支均在这一步完成、旧服务仍停止的状态下操作；**选择一个分支，不要同时启动旧服务和新 Agent 访问同一数据库**。

### 2. 分支 A：旧单机继续单机运行

保留原服务和数据库配置即可。新版默认启用主控；如果希望关闭主控，在原服务中设置 `CODEX_OMNI_HUB=false`，或将原启动命令改为 `codex-omni start --no-hub`。

```bash
sudo systemctl daemon-reload
sudo systemctl start codex-omni
curl -fsS http://127.0.0.1:8790/api/health
```

用原账号登录，确认工程、会话和供应商仍在；已有管理员不需要再次初始化。实际服务名和端口不同时替换命令中的示例值。

### 3. 分支 B：旧单机升级为主控 Hub

1. 保留原账号、数据库和客户端 HOME，在原服务中设 `CODEX_OMNI_HUB=true`、`CODEX_OMNI_LOCAL_NODE=true`，确认启动参数没有 `--no-hub`。可继续使用原 `start`，也可把 `ExecStart` 改为实际路径的 `codex-omni hub`。
2. 启动原服务并检查健康接口，用原管理员登录，先确认本机原工程和会话可用。
3. 按[主控 HTTPS 配置](#6-配置-https-与-websocket-反代)设置域名、Origin、Secure Cookie，检查外部健康接口与 WebSocket。
4. 打开「设置 → 客户端节点」，生成接入令牌，再按下面分支将其他旧服务器接入。
5. 若以后主控只需列出远程节点，再改为 `hub --no-local-node`；原本机数据仍保留，可恢复本机节点展示。

主控直接沿用旧数据库，不需要导出导入，也不需要先建立一个空的新主控库。

### 4. 分支 C：旧单机改为独立子 Agent

适合以后只从主控访问这台服务器的情况。先确保主控已升级并生成了该节点的接入令牌。**这里使用原数据库，不能照搬新 Agent 的空目录。** 以下以原库 `/var/lib/codex-omni/codex-omni.db` 为例，如果旧库是 `codex-web.db`，两个启动命令都必须填写那个原文件路径。

**1）用原服务账号、原工作目录和原客户端环境，前台注册一次：**

```bash
cd /var/lib/codex-omni
read -rsp '粘贴主控生成的接入令牌: ' omni_enroll_token
printf '\n'
CODEX_OMNI_HUB_TOKEN="$omni_enroll_token" \
  codex-omni agent --hub https://hub.example.com \
  --data /var/lib/codex-omni/codex-omni.db
unset omni_enroll_token
```

主控显示节点在线后，先从主控检查原工程和会话，再按 `Ctrl+C` 结束前台进程。确认原数据库同目录已生成 `node-credentials.json`。

**2）修改原服务的启动命令，继续使用原服务名和环境：**

```bash
sudo systemctl edit codex-omni
```

在 drop-in 中填写实际 CLI 路径、主控地址和原库路径：

```ini
[Service]
ExecStart=
ExecStart=/absolute/path/to/codex-omni agent --hub https://hub.example.com --data /var/lib/codex-omni/codex-omni.db
```

原 `User`、`WorkingDirectory`、工具 `PATH` 和外置客户端 HOME 保留，删除持久配置里的 `CODEX_OMNI_HUB_TOKEN`。不要再同时启用另一份 `codex-omni-agent.service` 操作这个库。

**3）启动并验收：**

```bash
sudo systemctl daemon-reload
sudo systemctl start codex-omni
sudo journalctl -u codex-omni -f
```

在主控验证原工程、历史会话、终端和供应商；再重启原服务，确认同一个节点重新上线。此时这台机器不再提供原 Web 站点，可停用专门服务于旧站点的反代路由，节点无须开放新的公网端口。独立 Agent 的验收以主控在线状态和远程操作为准，原来的固定端口健康检查不再适用。

源码安装转 Agent 时先按[源码部署与开发](#源码部署与开发)构建新版；前台与 `ExecStart` 均改用原仓库的 Node 和 `dist/cli/codex-omni.js agent --hub ... --data ...`，仍保留原工作目录和原库路径。

### 5. 分支 D：保留旧站点，同时作为子节点接入主控

适合仍需要原站点、原域名和独立登录入口的机器。同一个进程提供原工作台并连接上级主控。

1. 完成公共备份和升级步骤，原服务保持停止。
2. 用分支 C 的前台 `agent` 命令，指定原数据库首次注册；上线后按 `Ctrl+C` 停止。独立 Agent 和混合模式共用同一份持久凭据，不需要另注册一个节点。
3. 保留原服务的 `start` 命令，在原环境文件里添加下列变量；若此前用过分支 C 的 `ExecStart` drop-in，先将启动命令恢复为原 `start`。

```dotenv
CODEX_OMNI_HUB_URL=https://hub.example.com
```

也可以在原 `start` 命令后追加 `--hub-url https://hub.example.com`，不要给 `hub` 子命令追加这个参数。已注册后不要在服务配置中保留 `--hub-token` 或 `CODEX_OMNI_HUB_TOKEN`。

```bash
sudo systemctl daemon-reload
sudo systemctl start codex-omni
curl -fsS http://127.0.0.1:8790/api/health
```

同时验证原域名登录、原工程和主控节点入口；随后重启服务，确认凭据自动复用。要关闭本站管理下级节点的能力，可以再设 `CODEX_OMNI_HUB=false`；它仍可连接上级主控。要解除上级接入，移除 `CODEX_OMNI_HUB_URL` / `--hub-url` 后重启即可。

### 6. 以后升级已有主控和 Agent

每次都先等待任务结束、停对应服务、备份数据及持久凭据，再更新包并启动。主控先升级验收，Agent 逐台升级；各机器使用原安装账号和原配置。首次接入完成后，升级或重启不需要再生成注册令牌。

```bash
# 主控机器：先完成停服和备份
npm install -g https://github.com/kaibush/codex-omni/releases/latest/download/codex-omni.tgz
sudo systemctl start codex-omni
```

```bash
# 每台 Agent 机器：先完成停服和备份，服务名按实际替换
npm install -g https://github.com/kaibush/codex-omni/releases/latest/download/codex-omni.tgz
sudo systemctl start codex-omni-agent
```

### 7. 回滚或只停用多节点

只需恢复单机行为时，停止独立 Agent，将原服务启动命令恢复为 `start --no-hub`；混合模式先移除上级主控 URL。保留原库和客户端目录即可，通常不需要降级安装包。

需要退回旧版本时，先停止相关服务，将升级后的新数据另存，再恢复**升级前备份的数据目录、外置客户端 HOME 和实际服务 / 环境配置**，安装备份记录中的旧版本。不要直接用旧程序打开已经升级过的数据库。

以下仅演示数据目录恢复，路径均应与实际备份一致：

```bash
sudo systemctl stop codex-omni
sudo mv /var/lib/codex-omni "/var/lib/codex-omni.after-upgrade-$(date -u +%Y%m%dT%H%M%SZ)"
sudo mkdir -p /var/lib/codex-omni
sudo tar -xzpf /path/to/backup/data.tar.gz -C /var/lib/codex-omni
npm install -g https://github.com/kaibush/codex-omni/releases/download/v0.1.25/codex-omni.tgz
# 还原旧服务文件、drop-in、环境及外置客户端 HOME 后再执行
sudo systemctl daemon-reload
sudo systemctl start codex-omni
```

检查还原目录的属主、权限和旧启动参数。旧备份不包含备份之后新增的会话；升级后的副本保留用于后续恢复。细节见[多节点部署与升级](docs/多节点部署.md)。

源码实例回滚时切回备份记录的 Git 版本，重新安装依赖、构建并发布匹配的前后端；Docker 实例恢复旧数据卷和匹配版本的镜像及宿主机前端。上面的 npm 安装命令仅用于 npm 安装的实例。

## 源码部署与开发

### 从 0 部署源码服务

适合需要修改源码或运行当前仓库的服务器。先按单机步骤准备 Node、Git 和安装账号，然后安装 pnpm、rsync，克隆并构建：

```bash
npm install -g pnpm@10.15.1
sudo apt-get install -y rsync
sudo install -d -m 755 -o "$(id -un)" -g "$(id -gn)" /opt/codex-omni
git clone https://github.com/kaibush/codex-omni.git /opt/codex-omni
cd /opt/codex-omni
# 生产环境可固定到目标 Release；开发则使用需要的分支
git checkout v0.2.9
pnpm install --frozen-lockfile
pnpm build
```

可先在仓库根目录前台试运行，显式指向前端构建和固定数据库：

```bash
sudo install -d -m 700 -o "$(id -un)" -g "$(id -gn)" /var/lib/codex-omni
CODEX_OMNI_STATIC=/opt/codex-omni/apps/web/dist \
  node apps/server/dist/cli/codex-omni.js start \
  --host 127.0.0.1 --port 8793 --data /var/lib/codex-omni/codex-omni.db
```

用 `curl -fsS http://127.0.0.1:8793/api/health` 检查服务，浏览器打开这个端口完成管理员初始化；远程访问可将单机步骤的 SSH 转发端口替换为 `8793`。如需命令行预建管理员，先停服，在仓库根目录执行 `CODEX_OMNI_DATABASE=/var/lib/codex-omni/codex-omni.db node apps/server/dist/cli/codex-omni.js user create --username admin --password 'replace-with-your-own-password'`。

停止前台进程后，安装仓库提供的服务模板，并将前端复制到发布目录：

```bash
sudo install -d -m 755 /var/www/codex-omni
sudo rsync -a apps/web/dist/ /var/www/codex-omni/
sudo install -Dm600 deploy/source.env.example /etc/codex-omni/source.env
sudo install -Dm644 deploy/codex-omni-source.service /etc/systemd/system/codex-omni-source.service
sudoedit /etc/codex-omni/source.env /etc/systemd/system/codex-omni-source.service
```

在服务 `[Service]` 中补上当前安装账号的 `User` / `Group`，将 `WorkingDirectory` 改为实际仓库的 `apps/server` 绝对路径，`ExecStart` 的 Node 路径和 `PATH` 使用 `command -v node` 的实际结果。在 `source.env` 中确认原数据库绝对路径、`CODEX_OMNI_STATIC=/var/www/codex-omni`、端口 `8793`、实际域名 Origin 和 `COOKIE_SECURE`；仅本机 HTTP 试运行时使用 `COOKIE_SECURE=false`，通过 HTTPS 时为 `true`。

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now codex-omni-source
curl -fsS http://127.0.0.1:8793/api/health
```

最后按[部署与 HTTPS](docs/部署与HTTPS.md)安装独立域名或子路径反代。源码服务同样支持 `hub`、`agent`；修改 Node CLI 的子命令即可。混合模式也可在 `source.env` 中设置 `CODEX_OMNI_HUB_URL`，不需要再装全局 npm 包。

### 更新源码实例

先处理本地未提交修改，再获取目标版本。跨旧版本升级时，先按公共升级步骤停服和备份，保留原环境与数据路径：

```bash
cd /opt/codex-omni
git status --short
git fetch --tags origin
git checkout v0.2.9  # 按实际目标版本替换
pnpm install --frozen-lockfile
```

配置好源码服务后，仓库提供下列发布命令。执行账号需要有写入前端发布目录和重启服务的权限；使用 nvm 时，提权执行也必须保留其 Node / pnpm 路径。

```bash
pnpm deploy:web     # 构建并发布前端，刷新网页生效
pnpm deploy:server  # 构建后端和运行时依赖，重启源码服务并检查健康接口
pnpm deploy         # 依次发布前后端
```

默认发布目录为 `/var/www/codex-omni`，服务名 `codex-omni-source`，健康地址 `http://127.0.0.1:8793/api/health`。有自定义目录、服务名或端口时分别设置 `CODEX_OMNI_FRONTEND_ROOT`、`CODEX_OMNI_API_SERVICE`、`CODEX_OMNI_HEALTH_URL`，并与服务配置保持一致。首次跨版本更新应同时更新前端和后端。发布脚本不会安装或覆盖 systemd、环境文件与 Caddy 配置。

### 本地开发

```bash
pnpm install --frozen-lockfile
pnpm dev
```

如果用当前实例对话修改自身源码，改用不会热重启 Server 的命令，避免任务被热加载中断：

```bash
pnpm dev:stable
```

- 开发前端：`http://localhost:5173`
- 开发 API：`http://localhost:8790`
- 开发数据库：`apps/server/data/codex-omni-dev.db`；`dev` / `dev:stable` 显式使用它
- 预建开发管理员：`CODEX_OMNI_DATABASE=data/codex-omni-dev.db pnpm user:create --username admin --password 'replace-with-your-own-password'`
- 本地打包：`pnpm pack:release`，安装验证：`node scripts/verify-release-pack.mjs`，详见[安装与发布](docs/安装与发布.md)

## Docker Compose 部署

仓库提供 Dockerfile 和 Compose 示例，需要**自行构建**，GitHub Actions 不发布 Docker 镜像。先按 [Docker 官方文档](https://docs.docker.com/engine/install/)安装 Docker Engine 和 Compose 插件，并准备仓库源码、Node 与 pnpm。

当前 Compose 使用 Nginx 单独提供前端，因此除了 Docker 构建，还需在宿主机生成 `apps/web/dist`；它只默认挂载应用数据卷，实际工程也要自行绑定挂载进容器。

```bash
# 在仓库根目录执行
pnpm install --frozen-lockfile
pnpm --filter '@codex-omni/web...' build
mkdir -p deploy/certs
# 替换为自己域名的现有证书路径
install -m 644 /path/to/fullchain.pem deploy/certs/fullchain.pem
install -m 600 /path/to/privkey.pem deploy/certs/privkey.pem
```

将 `deploy/nginx.conf` 的 `example.com` 改成实际域名，在 `/api/` 的 location 中补上 `proxy_buffering off;`，并在 `deploy/docker-compose.yml` 的 `server.volumes` 加入工程挂载，例如 `/srv/projects:/srv/projects`；新增绑定目录须对容器运行用户可读写。证书需包含该域名，示例 Nginx 不会自动申请证书。

创建本地环境文件后构建并启动，真实配置与证书不要提交到仓库：

```bash
cat > deploy/docker.env <<'EOF'
CODEX_OMNI_ORIGIN=https://codex.example.com
EOF
docker compose --env-file deploy/docker.env -f deploy/docker-compose.yml build server
# 仅首次安装：开放入口前预建管理员，升级已有实例时跳过
docker compose --env-file deploy/docker.env -f deploy/docker-compose.yml run --rm --no-deps \
  --entrypoint node server dist/cli/codex-omni.js user create \
  --username admin --password 'replace-with-your-own-password'
docker compose --env-file deploy/docker.env -f deploy/docker-compose.yml up -d --build
docker compose --env-file deploy/docker.env -f deploy/docker-compose.yml ps
docker compose --env-file deploy/docker.env -f deploy/docker-compose.yml logs -f server
```

开放宿主机 `80/443`，访问配置的 HTTPS 域名，用预建的管理员登录。数据卷挂载在 `/app/data`，数据库为 `/app/data/codex-omni.db`；后端 `8790` 仅在 Compose 网络内使用。该部署默认启用主控，可接入其他机器的 Agent。

升级前停止容器并备份命名卷及外置工程，例如在当前仓库执行：

```bash
docker compose --env-file deploy/docker.env -f deploy/docker-compose.yml stop
umask 077
omni_docker_backup="$HOME/codex-omni-docker-data-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
docker compose --env-file deploy/docker.env -f deploy/docker-compose.yml run --rm --no-deps -T \
  --entrypoint tar server -czf - -C /app/data . > "$omni_docker_backup"
```

再更新源码、重新构建宿主机前端，运行同一条 `up -d --build`。保留命名卷、原工程挂载与客户端目录，正常升级不使用 `down -v`。旧主机实例迁入容器时，需要将完整旧数据复制到卷内，并保持工程在容器内的绝对路径与数据库记录一致。

## 数据目录与备份

数据库位置决定了其同级运行数据的位置，不要只备份一个 `.db` 文件。每台主控和节点分别备份，先等待任务结束并停服，再复制整个数据库目录：

| 内容                                       | 位置 / 处理方式                                                                                    |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| 账号、工程记录、会话、供应商、主控节点信息 | `CODEX_OMNI_DATABASE` 指向的 SQLite 文件，以及存在的 `-wal` / `-shm` 附属文件                      |
| 客户端原生登录、配置、历史和运行文件       | 数据库同级 `runtime/`，默认客户端 HOME 为 `runtime/clients/codex` 与 `runtime/clients/claude-code` |
| 节点身份与持久密钥                         | 数据库同级 `node-credentials.json`，首次注册后生成                                                 |
| 插件、Skills、品牌和壁纸等资源             | 数据库同级 `plugins/`、`skills/`、`branding/`、`wallpaper/` 等实际存在的目录                       |
| 外置客户端目录                             | `CODEX_OMNI_CODEX_HOME`、`CODEX_OMNI_CLAUDE_HOME` 指定的位置，单独备份                             |
| 工程源码与未提交修改                       | 各工程实际目录，单独备份；数据库仅保存工程路径                                                     |
| 运行环境                                   | 原服务文件、drop-in、环境文件、反代和证书配置；源码实例另记录 Git 版本与本地修改                   |

备份包含登录态、API Key 和节点密钥，应限制读取权限。还原后沿用原账号和原绝对路径；只迁移数据库、不保留 `runtime/` 或外置 HOME，可能失去原生会话续聊能力。节点凭据与主控地址绑定，更换主控需要在新主控重新注册，不能给多台节点复用同一份凭据。

## Git 技能的导入与更新

「系统设置 → Skills → 常用前端技能」提供 Impeccable、Taste Skill、UI/UX Pro Max、Emil 动效技能和 Vercel Web Design Guidelines 的按需安装。安装只导入经过选择的技能目录，保留脚本、数据和参考文件，不会导入仓库中的其他技能或各客户端重复副本。新安装项默认关闭，在技能列表中按项目或全局启用；已有项的启用状态和本地编辑保持不变。

后台和产品界面选 Impeccable，官网和落地页选 Taste Skill；每次任务点名其中一个主控。UI/UX Pro Max 用于查配色和字体，Emil 的 `emil-design-eng` / `improve-animations` 用于添加或审查动效，`web-design-guidelines` 用于上线前审查。Taste 完整脚本需要 Node.js 22+，UI/UX Pro Max 检索需要 Python 3；视觉检查还需要本机浏览器。配套 `awesome-design-md` 作为视觉参考库提供链接，选择合适的 `DESIGN.md` 放到项目根目录使用。

如果已安装 `frontend-design`，推荐区提供全局禁用入口；中央库受管项还可以直接卸载。其他技能继续使用现有列表的开关和编辑窗口管理。宿主机映射与项目自有项通过相应范围的开关管理。

在「系统设置 → Skills → 导入技能 → Git 仓库」填写仓库地址和可选分支。仓库根目录直接包含 `SKILL.md` 时，标识优先取自文件中的 `name`，缺少可用名称时使用仓库名。重复导入同一仓库的同一路径默认跳过。需要切换分支或重新安装时，开启覆盖后再导入。其他来源已经占用的标识会跳过并提示冲突。

技能列表显示导入时的分支和提交号。点击「检查并更新」可检查这一项，远端提交变化时会覆盖此技能的本地文件，保留启用设置。请先备份本地修改。已加载旧指令的会话可新开会话使用新版本。

从 v0.2.2 或更早版本升级后，首次投影会将同一仓库的旧版随机根目录副本归并为最后导入的一份，其他副本保存在 `skills/.omni-git-backups/`。识别条件、旧版子目录技能和备份说明见 [v0.2.3 发布说明](docs/releases/v0.2.3.md)。

## 使用 Claude Code 与跨供应商续聊

1. 在「供应商」选择 Claude Code，添加 Anthropic Messages 兼容供应商的 Base URL、API Key 和模型；也可选择「客户端原生配置」复用固定目录登录态。
2. 新建对话时选择 Codex 或 Claude Code；创建后客户端固定，两种客户端各自保留默认供应商，同一工程共享文件工作区。
3. 切换同一客户端的供应商时，默认「在当前对话继续」（使用原会话 ID 从固定 HOME 恢复，仅切换独立 Worker 凭据与配置，不改写共享登录文件），也可选择「新建续接对话」。

Codex 与 Claude Code 各自使用固定 HOME，默认位于数据库同级目录的 `runtime/clients/codex` 和 `runtime/clients/claude-code`，可通过 `CODEX_OMNI_CODEX_HOME`、`CODEX_OMNI_CLAUDE_HOME` 覆盖。

## 版本检查与更新

提供 Web 入口的实例启动后会读取 [`kaibush/codex-omni`](https://github.com/kaibush/codex-omni) 的最新 GitHub Release，之后每 1 小时检查一次；发现新版本时会在界面提醒，也可在「系统设置 → 版本更新」查看更新说明并手动检查。独立 Agent 默认不运行更新检查，升级仍需在节点机器上手动执行。

## 环境变量

CLI / 源码 Node 进程读取实际进程环境，不会自动加载仓库的 `.env.example` 或你复制出的 `.env`。前台运行用 `export` 或命令前的环境变量赋值；systemd 使用 `Environment` / `EnvironmentFile`。`VITE_*` 是前端构建参数，修改后需要重新构建前端。

| 变量                           | 默认                                         | 说明                                                                       |
| ------------------------------ | -------------------------------------------- | -------------------------------------------------------------------------- |
| `CODEX_OMNI_HOST`              | `127.0.0.1`                                  | 监听地址；仅局域网直连时可改为 `0.0.0.0`                                   |
| `CODEX_OMNI_PORT`              | `8790`                                       | 服务端口                                                                   |
| `CODEX_OMNI_DATABASE`          | `./data/codex-omni.db`                       | SQLite 数据库路径（同目录下会自动创建 `runtime/`）                         |
| `CODEX_OMNI_HUB`               | `true`                                       | 设为 `false` 可关闭主控功能，等同于 `start --no-hub`                       |
| `CODEX_OMNI_LOCAL_NODE`        | `true`                                       | 设为 `false` 时主控不列出本机节点，并停用本机定时任务、桌面自启及主机指标  |
| `CODEX_OMNI_HUB_URL`           | 空                                           | 为 `start` 指定上级主控地址，保留本站 Web 服务并接入上级主控               |
| `CODEX_OMNI_HUB_TOKEN`         | 空                                           | 节点首次接入时临时提供注册令牌，成功后移除，后续启动读取数据库同目录的凭据 |
| `CODEX_OMNI_CODEX_HOME`        | 数据库目录下的 `runtime/clients/codex`       | Codex 固定配置、登录与会话目录                                             |
| `CODEX_OMNI_CLAUDE_HOME`       | 数据库目录下的 `runtime/clients/claude-code` | Claude Code 固定配置、登录与会话目录                                       |
| `CODEX_OMNI_INSTANCE`          | 空（随机 id）                                | 运行实例名；生产建议设为 `prod`，不能代替数据库与进程隔离                  |
| `CODEX_OMNI_ORIGIN`            | 空（回显请求 Origin）                        | CORS Origin 白名单，逗号分隔；HTTPS 生产应设为站点域名                     |
| `COOKIE_SECURE`                | `false`                                      | HTTPS 部署时设为 `true`                                                    |
| `CODEX_OMNI_STATIC`            | 打包内的 `public/`                           | 自定义前端静态目录                                                         |
| `CODEX_OMNI_FS_ROOTS`          | 系统根目录                                   | 工程目录浏览范围，逗号分隔                                                 |
| `CODEX_OMNI_VERSION`           | `package.json` 的 version                    | 覆盖展示/比较用的版本号                                                    |
| `CODEX_OMNI_GITHUB_REPO`       | `kaibush/codex-omni`                         | 应用内更新检查读取的 GitHub Releases 仓库                                  |
| `CODEX_OMNI_SHELL`             | 当前用户登录 shell                           | 工程终端启动的 shell；systemd 环境下会自动回退到 zsh/bash                  |
| `VITE_STUDIO_URL`              | 空                                           | 可选 Studio 地址；前端构建时读取                                           |
| `VITE_PLUGIN_REGISTRY_URL`     | 空                                           | 可选插件市场地址；未设置时复用 Studio 地址                                 |
| `CODEX_OMNI_WEB_ALLOWED_HOSTS` | 空                                           | 开发服务允许的额外 Host，逗号分隔                                          |

## 常见问题

| 现象                                                 | 检查与处理                                                                                                                   |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 升级后出现首次初始化页面，或工程 / 会话列表为空      | 先核对所选节点、原服务账号、`WorkingDirectory` 和数据库绝对路径；很可能读到了新空库。不要急着重建账号或工程                  |
| 前台可启动，systemd 提示找不到 `node` / `codex-omni` | 检查 `User`、CLI 绝对路径及 `PATH`。systemd 不会加载 nvm 的交互式 shell 初始化；换 Node 版本后需更新路径                     |
| Agent 重启后提示缺少凭据                             | 检查注册与常驻启动是否使用同一个数据库、账号和主控地址，数据库同级的 `node-credentials.json` 是否可读                        |
| 注册令牌无效或已用完                                 | 在主控重新生成令牌；已成功注册的节点应移除令牌，使用持久凭据启动                                                             |
| Agent 注册成功但一直离线                             | 查看节点日志，检查主控证书、网络、`/api/hub/tunnel` 的 WebSocket 转发、代理超时和节点是否被禁用                              |
| 节点显示在线，但对话、终端或流式输出异常             | 检查整个 `/api/` 的转发、WebSocket Upgrade、代理缓冲和上传限制；确认节点供应商配置可用                                       |
| HTTPS 站点登录后又回到登录页                         | 检查 `CODEX_OMNI_ORIGIN` 是否为实际 Origin、`COOKIE_SECURE=true`、浏览器是否始终使用 HTTPS；子路径反代须正确处理 Cookie 路径 |
| 改了 `.env` 或 `VITE_*` 没生效                       | 服务配置用进程环境或 systemd 环境文件并重启；前端构建参数需要重新构建发布                                                    |
| 已有会话记录，但无法继续原生会话                     | 检查 `runtime/` 和外置客户端 HOME 是否保留、绝对路径与权限是否正确                                                           |
| 接入另一台主控，或更换主控域名后凭据不匹配           | 持久凭据绑定主控地址。接入新主控要重新注册；节点密钥轮换后按主控生成的命令更新本机凭据                                       |

## 本地自检

```bash
pnpm ci:check
```

等价于 `pnpm typecheck && pnpm test && pnpm lint && node scripts/check-codex-sdk.mjs`。

工作台的 `/` 菜单会优先展示常用命令，并标明未知执行能力或需要终端的命令。Claude Code 的目录来自当前 Agent SDK 进程，终端标记随会话能力更新。Codex app-server 未提供 TUI 命令目录，升级 Codex SDK 后运行 `pnpm update:codex-commands`，从对应发布版本生成目录并随代码提交。实际二进制版本不匹配时会隐藏旧原生命令目录，工作台操作仍可使用。

## 工程结构

主工作台、Studio 和扩展仓的功能入口、验收结果、提交号及待办详见[三仓前端适配推进记录](docs/前端适配推进.md)。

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
