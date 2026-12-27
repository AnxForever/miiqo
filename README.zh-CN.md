<p align="center"><img src="web/public/miiqo.png" alt="米可兔" width="88"></p>

# 米可 Miiqo

米可是基于 [Kule 连镜 v0.8.6](https://github.com/zaylora/video-canvas/tree/9ff6bfc7d72c5b24589649546a5585151287ab07) 二次开发的 AI 视频创作平台。创作者可从一句描述或一张参考图开始，在创作台生成素材，再和米可兔助手一起编排画布、拆解分镜和制作短片。

[English](README.md) · [上游版本](UPSTREAM.txt) · [授权说明](LICENSE)

## 本地开发

安装 Docker Compose 和 Node.js 22.19 或更高版本。在项目根目录安装 Agent 依赖，随后从本仓库启动开发环境。

```sh
npm ci --prefix agent
docker compose -f docker-compose.dev.yml up --build
```

打开 [创作台](http://localhost:5173)，后端[健康检查](http://localhost:8080/health)可用于确认服务状态。生成任务需要管理员在后台配置模型和渠道。生产版 Compose 默认引用上游镜像，部署米可时请指定由本仓库构建的镜像。

## 站点配置

在后端进程环境或 Compose 的本地 `.env` 中配置入口主机名。只填写域名，省略协议、端口和路径。反向代理应根据实际入口固定传给后端的 Host。

| 环境变量 | 示例 | 用途 |
| --- | --- | --- |
| `APP_SERVER_MIIQO_HOST` | `app.example.com` | 此入口按后台的「仅允许 Gmail 注册」设置校验邮箱。留空时跳过该入口规则。 |
| `APP_SERVER_STUDIO_HOST` | `studio.example.com` | 此入口使用连镜助手。留空时所有入口使用米可兔。 |

[开发指南](docs/development.zh-CN.md) · [Docker 开发环境](docs/docker-development.zh-CN.md) · [后端接口](backend/README.md) · [CLI](cli/README.md)

## 版权与许可

米可原创代码和自有品牌素材由相应权利人保留权利，包括米可兔、登录页插画、动作图集和胡萝卜图形。使用这些内容须遵守[米可授权说明](LICENSE)。

Kule 原有代码及其在修改文件中保留的部分遵循 [MIT 许可](licenses/Kule-MIT.txt)，Copyright (c) 2026 Smooth。第三方内容适用各自条款，详见[短剧](backend/internal/drama/prompts/NOTICE.md)、[营销](backend/internal/marketing/methods/NOTICE.md)和[角色模型](web/public/director/LICENSE.txt)的来源声明。
