<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="web/src/assets/auth/board.webp">
    <img src="web/src/assets/auth/take.webp" width="94" alt="米可兔举起场记板">
  </picture>
</p>

<h1 align="center">米可 Miiqo</h1>

<p align="center">
  <strong>让想法变成镜头</strong><br>
  AI 视频创作平台。把剧本、参考图和视频放在同一张画布上，和米可兔一起打磨分镜。
</p>

<p align="center">
  简体中文 · <a href="README.md">English</a> · <a href="docs/assets/miiqo/tour-zh.mp4?raw=1">▶ 30 秒操作演示</a> · <a href="#本地运行">本地运行</a> · <a href="#品牌与许可">品牌与许可</a>
</p>

<p align="center">
  <a href="docs/assets/miiqo/tour-zh.mp4?raw=1">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/miiqo/studio-night-zh.jpg">
      <img src="docs/assets/miiqo/studio-sky-zh.jpg" width="100%" alt="米可创作台，已放入雨夜街景参考图，选择 16:9 画幅和 5 秒视频。点击查看操作演示">
    </picture>
  </a>
</p>

米可基于 [Kule 连镜 v0.8.6](https://github.com/zaylora/video-canvas/tree/9ff6bfc7d72c5b24589649546a5585151287ab07) 二次开发。你可以从一张参考图试拍，也可以导入整部小说，逐集制作短剧。

在**创作台**拖入一张参考图，切到「视频生成」，写下镜头怎么动。登录后可以接着编辑草稿。生成按钮旁的胡萝卜是预估消耗，方便你在提交前调整画幅、时长和模型。

*截图和录屏取自本地运行的米可。项目、余额和助手对话使用演示数据，画面来自项目内置样片。*

## 把一场雨拆成三个镜头

> 雨声渐小，林禾听见咖啡馆的门铃。她回过头，灯下的椅子空着。橱窗的倒影里，另一盏灯忽然亮了。

在**短剧工作室**展开《雨停前的留言》，可以用同一张图试三种取景。远景交代街道，近景留住林禾回头的一刻，特写把视线引到玻璃上。点「带入剧本」，就能改写这场戏。也可以直接粘贴正文，或上传 `.txt`、`.md`、`.docx` 文件。

![短剧工作室内置样例《雨停前的留言》，并排展示远景、近景和特写，下方可以带入剧本](docs/assets/miiqo/shots-zh.jpg)

## 在画布上和米可兔改戏

把剧本、路灯的光线参考和隔着玻璃拍摄的构图连到一起。点击画布右下角的米可兔，用 `@` 引用节点，给它一个具体的限制。

> 帮我把咖啡馆门口这场戏拆成 3 个镜头。只用 12 秒，最后一秒再揭示那盏灯。

![米可画布左侧是剧本和两张参考图，右侧是主画面与米可兔给出的 12 秒分镜建议](docs/assets/miiqo/canvas-zh.jpg)

想让观众猜到林禾在等谁，又想去掉旁白？米可兔建议先拍空椅子，第二盏灯亮时，再让观众看见椅背上的围巾。

- 米可兔发起生成时，**逐项勾选镜头**，查看合计消耗后再批准。删除节点也需要确认。
- 启用**创作记忆**后，可以让米可兔记住「对白镜头尽量用固定机位」，并选择只用于当前画布或用于自己的所有画布。
- 用**剪辑节点**在画布上编排多轨时间线。做系列短剧时，还可以按集管理剧本、角色、场景和片段。

## 给商品片选一个开场

**营销工作室**里，同一杯咖啡可以先拍杯沿上的侧光，也可以跟着捧杯的人走过街角。点「试用开场」会把镜头写法追加到现有描述里，已选商品、模特和参数会保留。

![营销工作室的咖啡示例，左边从杯沿特写开始，右边从人物动作开始](docs/assets/miiqo/coffee-zh.jpg)

## 本地运行

准备 Docker Compose v2 和 Node.js 22.19 或更高版本。从本仓库根目录执行以下命令。开发容器会挂载本机的 Agent 目录，因此先安装它的依赖。

```sh
npm ci --prefix agent
docker compose -f docker-compose.dev.yml up --build
```

1. 访问[后端健康检查](http://localhost:8080/health)，确认服务就绪后打开[本地创作台](http://localhost:5173)。
2. 在空数据库上注册第一个账号，该账号会成为超级管理员。
3. 在后台配置渠道并启用所需模型。要使用米可兔，还需启用 Agent 模型。在「短剧工作室」可以直接试读内置剧本。

<details>
<summary>站点域名与部署</summary>

在后端进程环境或 Compose 的本地 `.env` 中设置入口主机名。只填域名，省略协议、端口和路径。反向代理应按实际入口固定转发给后端的 `Host`。

| 环境变量 | 示例 | 用途 |
| --- | --- | --- |
| `APP_SERVER_MIIQO_HOST` | `app.example.com` | 对该入口应用后台的「仅允许 Gmail 注册」设置。留空时跳过这项规则。 |
| `APP_SERVER_STUDIO_HOST` | `studio.example.com` | 该入口使用连镜助手。留空时所有入口使用米可兔。 |

生产版 Compose 默认引用上游镜像。部署米可时，请指定从本仓库构建的镜像。

</details>

### 开发入口

| 模块 | 职责 |
| --- | --- |
| [Web](web/) | React 创作台、无限画布、短剧和营销工作室 |
| [Go 后端](backend/README.md) | 身份校验、模型渠道、生成队列、计费和素材存储 |
| [Agent](agent/) | TypeScript 服务，使用 SQLite 持久化会话、运行记录和审批状态 |
| [命令行](cli/README.md) | 通过设备码登录，用 `vc` 读写画布、提交生成任务和等待结果 |

[开发指南](docs/development.zh-CN.md) · [Docker 开发环境](docs/docker-development.zh-CN.md) · [模型插件契约](backend/docs/plugin-contract.md) · [上游版本](UPSTREAM.txt)

## 品牌与许可

**未经相应权利人事先书面授权，第三方不得将 Miiqo（含 miiqo）、米可、米可兔、字标、图标或吉祥物用作商业品牌。** 这项约定适用于应用、网站、域名、托管服务、付费 API、转售版本和广告。依法如实注明来源或说明兼容性时，应避免暗示官方认可或合作关系。

米可原创代码、文档和自有美术素材由相应权利人保留权利。完整条款见 [LICENSE](LICENSE)。

感谢 Kule 连镜的作者与贡献者。Kule 原有代码及修改文件中的上游部分遵循 [MIT 许可](licenses/Kule-MIT.txt)，Copyright (c) 2026 Smooth。第三方内容适用各自条款，详见[短剧](backend/internal/drama/prompts/NOTICE.md)、[营销](backend/internal/marketing/methods/NOTICE.md)和[角色模型](web/public/director/LICENSE.txt)的来源声明。
