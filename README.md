# Pixiv Animation

[![CI](https://github.com/Xephyrus/pixiv-animation/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/Xephyrus/pixiv-animation/actions/workflows/ci.yml)
[![GitHub](https://img.shields.io/badge/repo-Xephyrus%2Fpixiv--animation-181717?logo=github)](https://github.com/Xephyrus/pixiv-animation)

[![PHP](https://img.shields.io/badge/PHP-8.2%2B-777BB4?logo=php&logoColor=white)](https://www.php.net/)
[![SQLite](https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Bootstrap](https://img.shields.io/badge/Bootstrap-6-7952B3?logo=bootstrap&logoColor=white)](https://getbootstrap.com/)
[![cURL](https://img.shields.io/badge/cURL-073551?logo=curl&logoColor=white)](https://curl.se/)
[![GD](https://img.shields.io/badge/GD-thumbnails-43A047)](https://www.php.net/manual/en/book.image.php)
[![SSE](https://img.shields.io/badge/Realtime-SSE-FF6F00)](#api)
[![Fancybox](https://img.shields.io/badge/Fancybox-4-FF7800)](https://fancyapps.com/fancybox/)
[![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![License](https://img.shields.io/badge/License-Private-lightgrey)](#说明)

用 PHP + SQLite 实现的 Pixiv 作品抓取与本地浏览站：输入作品 ID 抓取插画 / 漫画 / 动图，元数据落库，动图按真实帧延迟在网页里播放。

**零 Composer 依赖**，核心逻辑均在 `src/` 自研实现。

## 部署建议

本项目按**本机或局域网自用**设计，**不要暴露到公网**：

- 推荐：本机 `127.0.0.1`，或仅局域网可访问
- API **无登录鉴权**，并允许跨域；开放到公网会有被滥用的风险
- 内置 `php -S` 为单进程，下载期间其它请求会排队，适合个人 / 小范围使用

## 功能

- **作品库**：分页展示、关键词搜索（角色 / 标题 / ID / 标签）、浅色 / 深色 / 自动主题切换；翻页后滚回顶部；支持键盘 ← / → 翻页（Fancybox 打开或输入框聚焦时不触发）
- **界面**：冷色工具玻璃风格（`assets/css/tokens.css`），导航下划线强调；主题按钮 hover 不位移、不放大
- **图标**：内联 SVG（`src/icons.php` / `assets/js/icons.js`），优先使用 `assets/*.svg`，其余回退 Bootstrap Icons
- **大图查看**：作品页 Fancybox 灯箱加载**原图**，支持缩放、1:1、旋转、全屏、缩略图与左右切换；移动端关闭 Hash / 缩略条与打开缩放动画，并在灯箱期间关掉页面玻璃模糊，减轻滑动卡顿
- **缩略图**：`/thumb/{folder}/{file}?w=420` 用 GD（有 Imagick 则优先）生成并缓存 JPEG；大图会按尺寸临时提高内存上限（最高约 512M），失败则回退原图
- **自然排序**：多页文件按 `p1`、`p2`、`p10` 自然序排列
- **抓取下载**：按作品 ID 或链接抓取，`illustType` 0/1 取原图，2 下载 ugoira 压缩包并解压
- **实时进度**：SSE 推送事件；前端按文件聚合进度（单调不回退），完成后续「查看作品 / 查看动画」入口
- **并发下载**：多图作品按 `DOWNLOAD_CONCURRENCY` 并行下载，失败文件自动换扩展名重试
- **动图播放**：读取 `meta_json` 里的 `frames.file` 与逐帧 `delay`，按原速播放
- **本地同步**：扫描已有的 `downloads/{id}_ugoira1920x1080/` 目录入库
- **编辑信息**：`/edit/{id}` 可修改人物名称、标题、显示名与标签
- **元数据修复**：可用登录 Cookie 批量重抓，或导入浏览器里复制的 `ugoira_meta` 响应
- **容器与 CI**：提供 Dockerfile；GitHub Actions 在 PHP 8.2–8.5 矩阵做语法检查、冒烟测试与镜像构建

## 环境要求

- PHP **8.2+**（CI 覆盖 8.2 / 8.3 / 8.4 / 8.5；开发机可用 8.5）
- 扩展：`pdo_sqlite`、`sqlite3`、`curl`、`zip`、`openssl`、`gd`（缩略图需要；缺失时回退原图）
- 可选：`imagick`（大图缩略更稳，非必须）
- 能访问 `www.pixiv.net` / `i.pximg.net` 的网络；本机代理默认探测 `127.0.0.1:7897`、`127.0.0.1:7890`
- 已登录 Pixiv 的完整 Cookie（须含 HttpOnly 的 `PHPSESSID`；不要只贴 `document.cookie`）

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
- 作品页 <http://127.0.0.1:5400/artworks/{id}>
- 动图播放 <http://127.0.0.1:5400/play/{id}>
- 编辑信息 <http://127.0.0.1:5400/edit/{id}>

也可以不用启动脚本：

```sh
# 仅本机
php -S 127.0.0.1:5400 router.php

# 或局域网可访问（仍勿映射到公网）
php -S 0.0.0.0:5400 router.php
```

## 配置

复制 `config.env.example` 为 `config.env`（已被 `.gitignore` 忽略）：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 监听地址；仅本机可改为 `127.0.0.1` |
| `PORT` | `5400` | 端口 |
| `DOWNLOAD_DIR` | `./downloads` | 插画 / 漫画目录 |
| `UGOIRA_DIR` | `./downloads` | 动图目录（`{id}_ugoira1920x1080`） |
| `DB_PATH` | `./data/pixiv.db` | SQLite 文件 |
| `PROXY_HOST` | `127.0.0.1` | 下载代理地址 |
| `PROXY_PORT` | `7897` | 下载代理端口 |
| `DOWNLOAD_DELAY_MS` | `1000` | 仅当并发数为 1 时，多图作品的下载间隔 |
| `DOWNLOAD_CONCURRENCY` | `4` | 同时下载的文件数（1–8） |
| `DOWNLOAD_TIMEOUT_SEC` | `60` | 单次请求超时 |
| `CURL_CA_FILE` | `./data/cacert.pem` | CA 证书 |
| `SSL_VERIFY` | `1` | 代理 HTTPS 解密报证书错误时可临时设 `0` |

Cookie 只随单次请求发送，不写入数据库或配置文件；网页端填写的 Cookie 保存在浏览器本地。

## Docker

```sh
docker build -t pixiv-animation .
docker run -d --name pixiv-animation \
  -p 127.0.0.1:5400:5400 \
  -v "$PWD/data:/var/www/html/data" \
  -v "$PWD/downloads:/var/www/html/downloads" \
  pixiv-animation
```

建议把端口绑到 `127.0.0.1`，避免容器端口对全网卡开放。访问宿主代理示例：

```sh
docker run -d --name pixiv-animation -p 127.0.0.1:5400:5400 \
  --add-host=host.docker.internal:host-gateway \
  -e PROXY_HOST=host.docker.internal -e PROXY_PORT=7897 \
  -v "$PWD/data:/var/www/html/data" \
  -v "$PWD/downloads:/var/www/html/downloads" \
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

Cookie 与代理端口可通过请求头 `X-Pixiv-Cookie`、`X-Proxy-Port` 传入；也可以直接带标准 `Cookie` 请求头。

`GET /thumb/{folder}/{file}?w=420`：按宽度生成 JPEG，缓存到 `downloads/.thumbs/{folder}/`；源图不宽于目标宽、或无法缩放时返回原图。`w` 取值 64–960，默认 420。

`POST /api/download`：请求头带 `Accept: text/event-stream` 时以 SSE 推送 `open` / `start` / `file` / `progress` / `phase` / `info` / `done` / `error`；否则返回完成后的 JSON。进度按文件聚合；ugoira 解压前会推送 `phase: extract`。

## 命令行脚本

```sh
# 扫描 downloads/{id}_ugoira1920x1080 目录入库
php scripts/sync.php

# 用 Cookie 重新抓取 ugoira_meta，只重写 works.meta_json（写前自动备份数据库）
php scripts/refresh_meta.php --cookie-file=./cookie.txt --dry-run
php scripts/refresh_meta.php --cookie-file=./cookie.txt --only=151545941

# 从浏览器复制的 ugoira_meta 响应写入 meta_json
php scripts/import_meta_json.php meta.json --dry-run
```

`refresh_meta.php` 需要能拿到 `ugoira_meta` 的登录 Cookie；R-18 与「仅登录可见」作品匿名请求会返回 404。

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
  vendor/fancybox/    Fancybox 4 本地构建
data/                 SQLite 数据库与 CA 证书
downloads/            作品文件（{id}/ 或 {id}_ugoira1920x1080/）
  .thumbs/            缩略图 JPEG 缓存
scripts/              CLI 脚本与启动脚本
src/                  核心类（Config / Database / HttpClient / PixivApi / Downloader / icons.php）
web/                  页面模板与前端脚本
router.php            内置服务器路由
```

## 持续集成

GitHub Actions 工作流 [`.github/workflows/ci.yml`](.github/workflows/ci.yml) 在 push 到 `master`、Pull Request 与手动触发时执行：

1. PHP 8.2 / 8.3 / 8.4 / 8.5 矩阵：`php -l` 全量语法检查，并启动内置服务器做冒烟测试（`/api/health`、`/api/list`、首页、下载页、缩略图、`sync.php` / 元数据写入）
2. 构建 Docker 镜像并以容器方式启动，验证 `/api/health`

## 说明

- 推荐**本地 / 局域网**部署与使用，不要把服务暴露到公网。
- 仅用于个人备份与浏览已购买 / 可访问的作品，请遵守 Pixiv 的服务条款与当地法律，不要二次分发。
- 项目不含任何账号凭证；`config.env`、`.env`、`cookie.txt`、数据库、下载内容都已加入 `.gitignore`。请勿把 Cookie / 密钥提交进仓库。
