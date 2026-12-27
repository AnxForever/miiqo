<h1 align="center">
  <a href="https://miiqo.cn/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/docs/assets/miiqo/banner-night.jpg">
      <img src="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/docs/assets/miiqo/banner-sky.jpg" alt="Miiqo · AI Video Studio" width="100%">
    </picture>
  </a>
</h1>

<p align="center">
  <strong>Miiqo is an open-source AI video studio for scripting, storyboarding and editing on one canvas.</strong>
</p>

<p align="center">
  <a href="https://miiqo.cn/"><strong>Open Miiqo ↗</strong></a> &nbsp;·&nbsp; <a href="docs/assets/miiqo/tour-en.mp4?raw=1">▶ 30-second tour</a> &nbsp;·&nbsp; <a href="#quick-start">Quick start</a> &nbsp;·&nbsp; <a href="docs/development.md">Docs</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="https://github.com/AnxForever/miiqo/actions/workflows/ci.yml"><img src="https://github.com/AnxForever/miiqo/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/code-MIT-3154A4?style=flat" alt="Code license MIT"></a>
  <a href="BRANDING.md"><img src="https://img.shields.io/badge/brand-guidelines-8952A6?style=flat" alt="Brand guidelines"></a>
</p>

<p align="center">
  <a href="docs/assets/miiqo/tour-en.mp4?raw=1">
    <img src="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@d7dfeb6ff9d54398c9ece7ef2b8824a85af44e23/docs/assets/miiqo/canvas-en.jpg" width="100%" alt="Miiqo’s light canvas, filmstrip and shot plan · Download the 30-second tour (MP4)">
  </a>
  <br>
  <sub>A Message Before the Rain Stops · Three shots in twelve seconds · <a href="docs/assets/miiqo/canvas-en.jpg">Full-size canvas</a></sub>
  <br>
  <sub>Screenshots and recordings use sample data and built-in stills.</sub>
</p>

## Direct a 12-second scene

The rain has just stopped. Lin He hears the café door chime behind her. She turns. The chair under the streetlamp is empty. A second light comes on in the window’s reflection.

Sign in and open [Drama Studio](https://miiqo.cn/drama), expand **A Message Before the Rain Stops** and choose **Use this script**. Three crops of the same still take the viewer from the street to Lin He’s face, then to the glass.

![The sample script with a wide shot of the street, a close-up of Lin He and a detail of the window](https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/docs/assets/miiqo/shots-en.jpg)

Select a script node on the canvas. Click the rabbit in the lower-right corner and use `@` to reference a node. Try giving Miiqo Agent a constraint.

> Give me three shots, four seconds each. Wait for the chime before Lin He turns. Save the second light for the final second. How can we hint at who she’s waiting for without a voice-over?

One suggestion from the demo is to frame the empty chair first. When the light comes on, reveal a scarf on the back of the chair **only in the reflection**. Add the idea to your storyboard and refine the framing, camera movement, dialogue and duration of each shot.

**Check the light across two shots.** Click a thumbnail in the **Filmstrip** to move to its node while keeping your selection. Open **Compare images**, choose the streetlamp reference and Lin He’s keyframe, then drag the divider to check the direction of the light. Use **Fit canvas** to see the whole scene again.

![Compare the streetlamp reference and Lin He’s keyframe using the draggable divider](https://cdn.jsdelivr.net/gh/AnxForever/miiqo@d7dfeb6ff9d54398c9ece7ef2b8824a85af44e23/docs/assets/miiqo/compare-en.jpg)

On narrow screens, tap **Filmstrip** to expand it. The canvas starts in light mode and remembers its theme independently of the home page.

| Workspace | What you can do |
| --- | --- |
| Canvas | Connect characters, locations and reference images. Compare takes, invite collaborators or share a read-only view. |
| Miiqo Agent | Break a script into shots or organize selected nodes. Pick the shots and review their combined cost in carrots before approving generation. Deleting nodes also requires confirmation. |
| Drama Studio | Paste text or import a `.txt`, `.md` or `.docx` file. Organize scripts, characters, locations and clips by episode. |
| Timeline | Arrange clips on multiple tracks, trim individual shots and render the cut. |

<details>
<summary><strong>Give Miiqo Agent a recurring direction</strong></summary>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/web/src/assets/auth/board.webp">
  <img align="right" src="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/web/src/assets/auth/take.webp" width="68" alt="Miiqo’s rabbit with a clapperboard">
</picture>

With creative memory enabled, try “Keep the camera still during dialogue.” Save the preference for this canvas or for all your canvases. You can review, correct or remove it later.

<br clear="right">
</details>

## Start with a single image

Drop a reference into the studio, choose **Video**, then set the aspect ratio and duration. You can start a draft before signing in and continue editing it afterwards. The carrot count beside **Generate** estimates the cost of this take.

<p align="center">
  <a href="https://miiqo.cn/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@d7dfeb6ff9d54398c9ece7ef2b8824a85af44e23/docs/assets/miiqo/studio-night-en.jpg">
      <img src="https://cdn.jsdelivr.net/gh/AnxForever/miiqo@d7dfeb6ff9d54398c9ece7ef2b8824a85af44e23/docs/assets/miiqo/studio-sky-en.jpg" width="100%" alt="A rainy street reference in the studio, ready for a five-second widescreen shot">
    </picture>
  </a>
</p>

In [Marketing Studio](https://miiqo.cn/marketing), open on light catching the rim of a cup, or follow someone carrying it around a corner. **Use opening** appends the direction to your brief and keeps the product images, model photo and settings in place.

![Two openings for the same coffee, a close-up of the cup and a shot of someone carrying it](https://cdn.jsdelivr.net/gh/AnxForever/miiqo@6129b29b3b3ae4e4f90d8d35af9cabd55b84a4cf/docs/assets/miiqo/coffee-en.jpg)

## Quick start

Install Git, Docker Compose v2 and Node.js 22.19 or later. The development container mounts the local Agent directory.

```sh
git clone https://github.com/AnxForever/miiqo.git
cd miiqo
npm ci --prefix agent
docker compose -f docker-compose.dev.yml up --build
```

Open the [local studio](http://localhost:5173). The first account registered on an empty database becomes the super administrator. You can read the built-in script immediately. To generate media, configure a provider and enable the models you need in the admin panel. Miiqo Agent requires an enabled Agent model.

[API health](http://localhost:8080/health) · [Docker development](docs/docker-development.md) · [Run from source](docs/development.md#local-development)

<details>
<summary>Hostnames and deployment</summary>

Set the hostnames in the backend environment or a local Compose `.env` file. Omit schemes, ports and paths. Configure the reverse proxy to set the `Host` header for each site.

| Variable | Example | Behavior |
| --- | --- | --- |
| `APP_SERVER_MIIQO_HOST` | `app.example.com` | Applies the Gmail-only registration setting to this host. Leave empty to skip this rule. |
| `APP_SERVER_STUDIO_HOST` | `studio.example.com` | Selects the Kule assistant for this host. Leave empty to use Miiqo Agent on all hosts. |

The production Compose file defaults to upstream images. Select images built from this repository to deploy Miiqo.

</details>

## Development and contributions

| Module | Where to start |
| --- | --- |
| [Web](web/) | React studio, infinite canvas, Drama Studio and Marketing Studio |
| [Go backend](backend/README.md) | Authentication, generation queues, billing, assets and [model plugins](backend/docs/plugin-contract.md) |
| [Agent](agent/) | TypeScript service with SQLite storage for sessions, runs and approvals · [Creative memory](agent/src/creative-memory.ts) |
| [CLI](cli/README.md) | Use `vc` to sign in, edit canvases, submit jobs and wait for results |

[Open an issue](https://github.com/AnxForever/miiqo/issues/new/choose) to report a problem. For setup, tests and pull requests, see the [development guide](docs/development.md) and [contributing guide](CONTRIBUTING.md).

## License and brand

**The code is [MIT licensed](LICENSE).** You may modify, distribute, sell or host it commercially. Keep the copyright and permission notices when distributing copies or substantial portions.

New API and other relays may embed the full canvas and charge against a user’s balance. A GitHub link is optional for local testing, API-only integrations without Miiqo branding and fully rebranded deployments.

To keep the Miiqo, 米可 or 米可兔 name, logo, mascot or brand animations in a public deployment, **obtain prior written permission and display a prominent link to [this GitHub repository](https://github.com/AnxForever/miiqo)**. Third parties running a standalone paid studio must use their own branding and artwork. See the [brand terms and rebranding guide](BRANDING.md#branded-deployments).

Miiqo builds on [Kule v0.8.6](https://github.com/zaylora/video-canvas/tree/9ff6bfc7d72c5b24589649546a5585151287ab07) by Smooth and the Kule contributors. This edition adds a studio that follows the time of day, an interactive rabbit companion, creative memory and carrot-based usage estimates.

[Upstream revision](UPSTREAM.txt) · [Original Kule license](licenses/Kule-MIT.txt) · [Drama credits](backend/internal/drama/prompts/NOTICE.md) · [Marketing credits](backend/internal/marketing/methods/NOTICE.md) · [Character models](web/public/director/LICENSE.txt)
