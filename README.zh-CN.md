<h1 align="center">
  <a href="https://miiqo.cn/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/docs/assets/miiqo/banner-night.jpg">
      <img src="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/docs/assets/miiqo/banner-sky.jpg" alt="米可 Miiqo · AI 视频创作平台" width="100%">
    </picture>
  </a>
</h1>

<p align="center">
  <strong>米可 · 开源 AI 视频创作平台，在一张画布上写剧本、排分镜、剪短片。</strong>
</p>

<p align="center">
  <a href="https://miiqo.cn/"><strong>打开米可 ↗</strong></a> &nbsp;·&nbsp; <a href="docs/assets/miiqo/tour-zh.mp4?raw=1">▶ 30 秒演示</a> &nbsp;·&nbsp; <a href="#本地运行">本地运行</a> &nbsp;·&nbsp; <a href="docs/development.zh-CN.md">开发文档</a> &nbsp;·&nbsp; <a href="README.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/AnxForever/miiqo/actions/workflows/ci.yml"><img src="https://github.com/AnxForever/miiqo/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/code-MIT-3154A4?style=flat" alt="代码许可 MIT"></a>
  <a href="BRANDING.md"><img src="https://img.shields.io/badge/brand-guidelines-8952A6?style=flat" alt="米可品牌使用说明"></a>
</p>

<p align="center">
  <a href="docs/assets/miiqo/tour-zh.mp4?raw=1">
    <img src="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@d7dfeb6ff9d54398c9ece7ef2b8824a85af44e23/docs/assets/miiqo/canvas-zh.jpg" width="100%" alt="米可浅色画布、底部镜头带与米可兔的分镜建议 · 下载 30 秒演示（MP4）">
  </a>
  <br>
  <sub>《雨停前的留言》 · 咖啡馆门口的 12 秒，三个镜头 · <a href="docs/assets/miiqo/canvas-zh.jpg">查看画布原图</a></sub>
  <br>
  <sub>截图与录屏使用内置样片和演示数据。</sub>
</p>

## 拍一场 12 秒的戏

雨刚停，林禾听见身后咖啡馆的门铃。她回过头，灯下的椅子空着。橱窗里，另一盏灯忽然亮了。

登录后打开[短剧工作室](https://miiqo.cn/drama)，展开《雨停前的留言》，点**带入剧本**。这三个画面取自同一张参考图。先看街道，再看人物，最后把视线引向玻璃上的倒影。

![试读剧本，依次比较远景、人物近景和橱窗特写](https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/docs/assets/miiqo/shots-zh.jpg)

在画布里选中剧本节点，点右下角的米可兔。用 `@` 引用节点，试试这段指令。

> 拆成三个镜头，每镜 4 秒。门铃响了再让林禾回头。最后一秒才出现第二盏灯。去掉旁白，怎么让观众知道她在等谁？

米可兔给出的一个拍法是先拍空椅子，等第二盏灯亮起，让椅背上的围巾只出现在倒影里。你可以把这个想法写进分镜表，逐镜调整景别、运镜、对白和时长。

在浅色画布底部的「镜头带」点一张缩略图，视口会移到对应节点，保留当前选区。打开**画面对比**，左右分别选路灯参考图和林禾回头的主画面，拖动分隔线看两张图里光源的位置。点「适应画布」回到全图。

![在画面对比中拖动分隔线，对照路灯光线参考和林禾回头的主画面](https://cdn.jsdelivr.net/gh/AnxForever/miiqo@d7dfeb6ff9d54398c9ece7ef2b8824a85af44e23/docs/assets/miiqo/compare-zh.jpg)

窄屏点「镜头带」展开。画布默认浅色，想切换深色或跟随系统，打开「更多 → 画布设置 → 通用设置 → 画布主题」。画布和首页分别记住你的选择。

| 创作环节 | 在米可里可以做什么 |
| --- | --- |
| 画布 | 连接角色、场景和参考图，比较同一镜头的多个版本。邀请协作者共同编辑，或分享只读画布。 |
| 米可兔 | 选中节点让助手拆分镜、整理素材。批准生成前可逐项勾选并核对胡萝卜消耗，删除节点也需确认。 |
| 短剧 | 粘贴正文或导入 `.txt`、`.md`、`.docx` 文件，按集编排剧本、角色、场景和片段。 |
| 剪辑 | 把选好的镜头放入多轨时间线，调整顺序、裁剪片段并合成视频。 |

<details>
<summary><strong>让米可兔记住你的拍摄偏好</strong></summary>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/web/src/assets/auth/board.webp">
  <img align="right" src="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/web/src/assets/auth/take.webp" width="68" alt="米可兔打板">
</picture>

在启用了创作记忆的画布上，告诉它「以后拍对白，尽量用固定机位」。你可以只在这张画布使用这条偏好，也可以应用到自己的所有画布。随时可以查看、更正或忘记偏好。

<br clear="right">
</details>

## 从一张图开始

拖入参考图，切换到**视频生成**，选好画幅和时长。登录前写的草稿可以接着编辑。生成按钮旁的胡萝卜显示本次预计消耗。

<p align="center">
  <a href="https://miiqo.cn/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@d7dfeb6ff9d54398c9ece7ef2b8824a85af44e23/docs/assets/miiqo/studio-night-zh.jpg">
      <img src="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@d7dfeb6ff9d54398c9ece7ef2b8824a85af44e23/docs/assets/miiqo/studio-sky-zh.jpg" width="100%" alt="米可创作台中放入一张雨夜街景，设置 16:9 画幅与 5 秒时长">
    </picture>
  </a>
</p>

拍商品短片时，可以在 [营销工作室](https://miiqo.cn/marketing) 试两种开场。先给杯沿一道侧光，或者跟着捧杯的人走过街角。点**试用开场**会把拍法追加到商品描述里，保留已选的商品图、模特和参数。

![同一杯咖啡的两种开场，左侧是产品特写，右侧从人物动作开始](https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/docs/assets/miiqo/coffee-zh.jpg)

## 本地运行

准备好 Git、Docker Compose v2 和 Node.js 22.19 或更高版本。开发容器会挂载本地 Agent 目录。

```sh
git clone https://github.com/AnxForever/miiqo.git
cd miiqo
npm ci --prefix agent
docker compose -f docker-compose.dev.yml up --build
```

打开 [本地创作台](http://localhost:5173)，在空数据库上注册的第一个账号会成为超级管理员。可以先试读内置剧本。实际生成前，请在后台配置渠道并启用相应模型。米可兔需要启用 Agent 模型。

[后端健康检查](http://localhost:8080/health) · [Docker 开发指南](docs/docker-development.zh-CN.md) · [本地源码开发](docs/development.zh-CN.md#本地开发)

<details>
<summary>站点域名与部署</summary>

在后端进程环境或 Compose 的本地 `.env` 中设置入口主机名。只填域名，省略协议、端口和路径。反向代理应按实际入口固定转发给后端的 `Host`。

| 环境变量 | 示例 | 用途 |
| --- | --- | --- |
| `APP_SERVER_MIIQO_HOST` | `app.example.com` | 对该入口应用后台的「仅允许 Gmail 注册」设置。留空时跳过这项规则。 |
| `APP_SERVER_STUDIO_HOST` | `studio.example.com` | 该入口使用连镜助手。留空时所有入口使用米可兔。 |

生产版 Compose 默认引用上游镜像。部署米可时，请指定从本仓库构建的镜像。

</details>

## 开发与贡献

| 模块 | 入口 |
| --- | --- |
| [Web](web/) | React 创作台、无限画布、短剧和营销工作室 |
| [Go 后端](backend/README.md) | 身份校验、模型渠道、生成队列、计费与素材存储 · [模型插件契约](backend/docs/plugin-contract.md) |
| [Agent](agent/) | TypeScript 服务，使用 SQLite 保存会话、运行记录和审批状态 · [创作记忆](agent/src/creative-memory.ts) |
| [命令行](cli/README.md) | 用 `vc` 登录、读写画布、提交任务和等待结果 |

遇到问题可以[提交 Issue](https://github.com/AnxForever/miiqo/issues/new/choose)。开发环境、测试命令和提交约定见[开发指南](docs/development.zh-CN.md)和[贡献指南](CONTRIBUTING.zh-CN.md)。

## 许可与品牌

**代码采用 [MIT 许可](LICENSE)，可以修改、分发、商用和提供收费服务。** 分发副本或实质性部分时，请保留版权和许可声明。

New API 等中转站可以嵌入完整画布，按用户已有余额扣费。本地试用、仅接入 API 且未沿用米可品牌，或完整换标后对外提供服务时，GitHub 链接可选。

对外部署时沿用 Miiqo、米可、米可兔的名称、标志、角色形象或品牌动效，**须事先取得书面授权，并在界面显著展示直达 [本项目 GitHub 仓库](https://github.com/AnxForever/miiqo) 的链接**。第三方独立经营收费创作站须使用自己的品牌和美术素材。详见[品牌授权与换标指南](BRANDING.md#沿用品牌的部署)。

米可基于 [Kule 连镜 v0.8.6](https://github.com/zaylora/video-canvas/tree/9ff6bfc7d72c5b24589649546a5585151287ab07) 二次开发。感谢 Smooth 和上游贡献者。米可在此基础上加入了随时间变化的创作台、米可兔交互、创作记忆与胡萝卜用量展示。

[上游版本](UPSTREAM.txt) · [Kule MIT 原文](licenses/Kule-MIT.txt) · [短剧素材](backend/internal/drama/prompts/NOTICE.md) · [营销素材](backend/internal/marketing/methods/NOTICE.md) · [角色模型](web/public/director/LICENSE.txt)
