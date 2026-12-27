<p align="center"><img src="web/public/miiqo.png" alt="Miiqo rabbit" width="88"></p>

# Miiqo 米可

Miiqo is a private AI video creation platform built on [Kule v0.8.6](https://github.com/zaylora/video-canvas/tree/9ff6bfc7d72c5b24589649546a5585151287ab07). Start with a prompt or a reference image, generate assets in the studio, then work with Miiqo Agent on the canvas to plan shots and assemble a short film.

[简体中文](README.zh-CN.md) · [Upstream revision](UPSTREAM.txt) · [Licensing](LICENSE)

## Local development

Install Docker Compose and Node.js 22.19 or later. From the repository root, install the Agent dependencies and start the development stack.

```sh
npm ci --prefix agent
docker compose -f docker-compose.dev.yml up --build
```

Open the [studio](http://localhost:5173) and check [API health](http://localhost:8080/health). An administrator must configure models and providers before generation. The production Compose file defaults to upstream images. Select images built from this repository to deploy Miiqo.

## Site configuration

Set these variables in the backend environment or the local Compose `.env` file. Use hostnames without a scheme, port or path. Configure the reverse proxy to set the Host header for each site.

| Variable | Example | Behavior |
| --- | --- | --- |
| `APP_SERVER_MIIQO_HOST` | `app.example.com` | Applies the admin Gmail-only registration setting to this host. Leave empty to skip this site rule. |
| `APP_SERVER_STUDIO_HOST` | `studio.example.com` | Selects the Kule assistant for this host. Leave empty to use Miiqo Agent on all hosts. |

[Development](docs/development.md) · [Docker development](docs/docker-development.md) · [Backend API](backend/README.md) · [CLI](cli/README.md)

## Rights and licensing

The respective rights holders reserve all rights in original Miiqo contributions and artwork, including the rabbit character, sign-in illustrations, animation sprites and carrot graphics. See the [Miiqo notice](LICENSE).

Kule code, including upstream portions of modified files, is covered by the [MIT License](licenses/Kule-MIT.txt), Copyright (c) 2026 Smooth. Third-party materials carry their own terms. See the notices for [drama](backend/internal/drama/prompts/NOTICE.md), [marketing](backend/internal/marketing/methods/NOTICE.md) and [character models](web/public/director/LICENSE.txt).
