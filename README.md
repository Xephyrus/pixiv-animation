# Pixiv Animation

[![CI](https://github.com/Xephyrus/pixiv-animation/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/Xephyrus/pixiv-animation/actions/workflows/ci.yml)
[![GitHub](https://img.shields.io/badge/repo-Xephyrus%2Fpixiv--animation-181717?logo=github)](https://github.com/Xephyrus/pixiv-animation)

[![PHP](https://img.shields.io/badge/PHP-8.1%2B-777BB4?logo=php&logoColor=white)](https://www.php.net/)
[![SQLite](https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Bootstrap](https://img.shields.io/badge/Bootstrap-6-7952B3?logo=bootstrap&logoColor=white)](https://getbootstrap.com/)
[![cURL](https://img.shields.io/badge/cURL-073551?logo=curl&logoColor=white)](https://curl.se/)
[![GD](https://img.shields.io/badge/GD-thumbnails-43A047)](https://www.php.net/manual/en/book.image.php)
[![SSE](https://img.shields.io/badge/Realtime-SSE-FF6F00)](#api)
[![Fancybox](https://img.shields.io/badge/Fancybox-4-FF7800)](https://fancyapps.com/fancybox/)
[![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![License](https://img.shields.io/badge/License-Private-lightgrey)](#说明)

用 PHP + SQLite 实现的 Pixiv 作品抓取与播放站：输入作品 ID 抓取插画 / 漫画 / 动图，元数据落库，动图按真实帧延迟在网页里播放。

## 功能

- **作品库**：分页展示、关键词搜索（角色 / 标题 / ID / 标签）、浅色 / 深色 / 自动主题切换
- **界面**：冷色工具玻璃风格（`assets/css/tokens.css`），导航下划线强调；主题按钮 hover 不位移、不放大，避免页面跳动
- **图标**：内联 SVG（`src/icons.php` / `assets/js/icons.js`），优先使用 `assets/*.svg`，其余回退 Bootstrap Icons；已去掉 Font Awesome
- **大图查看**：作品页集成 Fancybox 灯箱，支持缩放、1:1、旋转、全屏、缩略图与左右切换（手机可滑动翻页与双指缩放）
- **缩略图**：`/thumb/{folder}/{file}?w=420` 用 GD 生成并缓存 JPEG，卡片加载小图、灯箱才取原图，首屏更快更稳
- **自然排序**：多页文件按 `p1`、`p2`、`p10` 自然序排列（非字典序）
- **抓取下载**：按作品 ID 或链接抓取，`illustType` 0/1 取原图，2 下载 ugoira 压缩包并解压
- **实时进度**：SSE 推送 `start` / `file` / `progress` / `phase` / `info` / `done` / `error`；前端按文件聚合进度（适配并发下载），ugoira 解压阶段单独提示
- **并发下载**：多图作品按 `DOWNLOAD_CONCURRENCY` 并行下载，失败文件自动换扩展名重试
- **动图播放**：读取 `meta_json` 里的 `frames.file` 与逐帧 `delay`，按原速播放，支持播放 / 暂停与进度显示
- **元数据**：动图记录 `src`、`originalSrc`、`mime_type` 与逐帧延迟，播放节奏与 Pixiv 一致
- **本地同步**：扫描已有的 `downloads/{id}_ugoira1920x1080/` 目录入库
- **编辑信息**：`/edit/{id}` 可修改人物名称、标题、显示名与标签；下载页的人物名称不再缓存填充
- **元数据修复**：可用登录 Cookie 批量重抓，或直接导入浏览器里复制的 `ugoira_meta` 响应
- **容器与 CI**：提供 Dockerfile，GitHub Actions 跑语法检查、冒烟测试与镜像构建

## 环境要求

- PHP **8.1+**（开发机为 8.5），扩展：`pdo_sqlite`、`sqlite3`、`curl`、`zip`、`openssl`、`gd`（缩略图端点需要，缺失时自动回退原图）
- 能访问 `www.pixiv.net` / `i.pximg.net` 的网络环境；本机代理默认探测 `127.0.0.1:7897`、`127.0.0.1:7890`
- 已登录 Pixiv 的 Cookie（动图与受限作品的 `ugoira_meta`、原图下载都需要）。必须是完整的 `Cookie` 请求头，包含 HttpOnly 的 `PHPSESSID`；浏览器 `document.cookie` 读不到它，只贴 `document.cookie` 会以未登录身份请求，受限作品会返回 404

## 快速开始

```sh
git clone https://github.com/Xephyrus/pixiv-animation.git
cd pixiv-animation

cp config.env.example config.env   # 按需修改端口 / 代理 / 路径
php scripts/sync.php               # 可选：把已有 ugoira 目录同步进数据库
./scripts/start.sh                 # Windows: ./scripts/start.ps1
```

打开：

- 图库 <http://127.0.0.1:5400/>
- 下载页 <http://127.0.0.1:5400/download>
- 动图播放 <http://127.0.0.1:5400/play/{id}>
- 编辑信息 <http://127.0.0.1:5400/edit/{id}>

也可以不用启动脚本：

```sh
php -S 0.0.0.0:5400 router.php
```

## 配置

复制 `config.env.example` 为 `config.env`（该文件已被 `.gitignore` 忽略）：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 监听地址 |
| `PORT` | `5400` | 端口 |
| `DOWNLOAD_DIR` | `./downloads` | 插画 / 漫画目录 |
| `UGOIRA_DIR` | `./downloads` | 动图目录（`{id}_ugoira1920x1080`） |
| `DB_PATH` | `./data/pixiv.db` | SQLite 文件 |
| `PROXY_HOST` | `127.0.0.1` | 下载代理地址 |
| `PROXY_PORT` | `7897` | 下载代理端口 |
| `DOWNLOAD_DELAY_MS` | `1000` | 仅当并发数为 1 时，多图作品的下载间隔 |
| `DOWNLOAD_CONCURRENCY` | `4` | 同时下载的文件数（1–8），越大越快，但请求更密集 |
| `DOWNLOAD_TIMEOUT_SEC` | `60` | 单次请求超时 |
| `CURL_CA_FILE` | `./data/cacert.pem` | CA 证书 |
| `SSL_VERIFY` | `1` | 代理做 HTTPS 解密报证书错误时可设 `0` |

Cookie 只随单次请求发送，不写入数据库或配置文件；网页端填写的 Cookie 保存在浏览器本地。

## Docker

```sh
docker build -t pixiv-animation .
docker run -d --name pixiv-animation \
  -p 5400:5400 \
  -v "$PWD/data:/var/www/html/data" \
  -v "$PWD/downloads:/var/www/html/downloads" \
  pixiv-animation
```

容器内访问宿主代理需要额外配置，例如：

```sh
docker run -d --name pixiv-animation -p 5400:5400 \
  --add-host=host.docker.internal:host-gateway \
  -e PROXY_HOST=host.docker.internal -e PROXY_PORT=7897 \
  pixiv-animation
```

## API

接口前缀 `/api`，返回 `{"success":true,"data":...}` 或 `{"success":false,"error":...}`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/list` | 作品列表，支持 `page`、`pageSize`、`search`、`illustType`、`sort`、`order` |
| GET | `/api/works/{id}` | 单条作品（含 `files`、`coverUrl`、`viewUrl`） |
| GET | `/api/illust/{id}` | 代理 Pixiv `ajax/illust` |
| GET | `/api/ugoira_meta/{id}` | 代理 Pixiv `ugoira_meta` |
| POST | `/api/download` | 按 ID 抓取并落库，可带 `redownload`、`character` |
| PUT | `/api/works/{id}` | 更新作品信息（`character`、`title`、`name`、`tags`） |
| PUT | `/api/works/{id}/character` | 更新动图人物名 |
| DELETE | `/api/works/{id}` | 删除作品，可带 `deleteFiles` |
| POST | `/api/sync` | 扫描已有 ugoira 目录入库 |

Cookie 与代理端口可通过请求头 `X-Pixiv-Cookie`、`X-Proxy-Port` 传入；也可以直接带浏览器里的标准 `Cookie` 请求头，例如 `curl -H "Cookie: PHPSESSID=..." http://127.0.0.1:5400/api/ugoira_meta/{id}`。

`GET /thumb/{folder}/{file}?w=420` 是作品页使用的缩略图端点：用 GD 按宽度生成 JPEG，缓存到 `downloads/.thumbs/{folder}/`；源图比目标窄、或没有 `gd` 时直接返回原图。`w` 取值 64–960，默认 420。

`POST /api/download` 支持两种返回方式：请求头带 `Accept: text/event-stream` 时以 SSE 推送 `open` / `start` / `file` / `progress` / `phase` / `info` / `done` / `error` 事件，下载页即用这种方式实时显示进度（进度按文件聚合，适配并发；ugoira 解压前会推送 `phase: extract`）；不带时仍返回下载完成后的最终 JSON。注意 `php -S` 是单进程，下载期间其它请求会排队，生产环境建议用 nginx / php-fpm 或容器部署。

## 命令行脚本

```sh
# 扫描 downloads/{id}_ugoira1920x1080 目录入库
php scripts/sync.php

# 用 Cookie 重新抓取 ugoira_meta，只重写 works.meta_json（写前自动备份数据库）
php scripts/refresh_meta.php --cookie-file=./cookie.txt --dry-run
php scripts/refresh_meta.php --cookie-file=./cookie.txt --only=151545941

# 从浏览器复制的 ugoira_meta 响应写入 meta_json（同样只改这一列）
php scripts/import_meta_json.php meta.json --dry-run
```

`refresh_meta.php` 需要能拿到 `ugoira_meta` 的登录 Cookie；R-18 与“仅登录可见”的作品匿名请求会返回 404。

## 数据结构

SQLite 两张表：

- `works`：作品主记录（标题、人物、类型、路径、大小、标签、`meta_json` 等）
- `files`：作品下的文件名与大小

`meta_json` 只对动图有意义，结构如下：

```json
{
  "src": "https://i.pximg.net/img-zip-ugoira/img/.../151545941_ugoira600x600.zip",
  "originalSrc": "https://i.pximg.net/img-zip-ugoira/img/.../151545941_ugoira1920x1080.zip",
  "mime_type": "image/jpeg",
  "frames": [
    { "file": "000000.jpg", "delay": 80 },
    { "file": "000001.jpg", "delay": 50 }
  ]
}
```

## 目录结构

```
api/                  API 路由
assets/               前端 CSS / JS / SVG 图标（tokens.css、icons.js、*.svg）
data/                 SQLite 数据库与 CA 证书
downloads/            作品文件（{id}/ 或 {id}_ugoira1920x1080/）
scripts/              CLI 脚本与启动脚本
src/                  核心类（Config / Database / HttpClient / PixivApi / Downloader / icons.php）
web/                  页面模板
router.php            内置服务器路由
```

## 持续集成

GitHub Actions 工作流 [`.github/workflows/ci.yml`](.github/workflows/ci.yml)（原 `test-and-build.yml`）在 push 到 `master`、Pull Request 与手动触发时执行：

1. PHP 8.2 / 8.3 / 8.4 / 8.5 矩阵下做 `php -l` 全量语法检查，并启动内置服务器做冒烟测试（`/api/health`、`/api/list`、首页、下载页、缩略图、`sync.php` / 元数据写入）
2. 构建 Docker 镜像并以容器方式启动，验证 `/api/health`

## 说明

- 仅用于个人备份与浏览已购买 / 可访问的作品，请遵守 Pixiv 的服务条款与当地法律，不要二次分发。
- 项目不含任何账号凭证；`config.env`、`.env`、`cookie.txt`、数据库、下载内容都已加入 `.gitignore`。请勿把 Cookie / 密钥提交进仓库。
