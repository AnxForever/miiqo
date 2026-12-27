<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="web/src/assets/auth/board.webp">
    <img src="web/src/assets/auth/take.webp" width="94" alt="The Miiqo rabbit raising a clapperboard">
  </picture>
</p>

<h1 align="center">Miiqo 米可</h1>

<p align="center">
  <strong>Turn ideas into shots.</strong><br>
  An AI video studio for planning shots with Miiqo Agent and arranging scripts, stills and clips on a shared canvas.
</p>

<p align="center">
  <a href="README.zh-CN.md">简体中文</a> · English · <a href="docs/assets/miiqo/tour-en.mp4?raw=1">▶ 30-second tour</a> · <a href="#run-locally">Run locally</a> · <a href="#brand-and-licensing">Brand and licensing</a>
</p>

<p align="center">
  <a href="docs/assets/miiqo/tour-en.mp4?raw=1">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/miiqo/studio-night-en.jpg">
      <img src="docs/assets/miiqo/studio-sky-en.jpg" width="100%" alt="The Miiqo studio with a rainy street reference, a 16:9 frame and a five-second video draft. Open the video tour">
    </picture>
  </a>
</p>

Miiqo builds on [Kule v0.8.6](https://github.com/zaylora/video-canvas/tree/9ff6bfc7d72c5b24589649546a5585151287ab07). Start with one reference image to try a shot, or import a novel and work through it episode by episode.

For a first take, drop a reference image into the studio, choose **Video**, and describe how the camera should move. Your draft carries over when you sign in. The carrot count beside **Generate** estimates the cost so you can adjust the frame, duration and model before submitting.

*The screenshots and recordings show a local build with sample projects, balances and conversations. The images come from the built-in examples.*

## Tell a story in three shots

> As the rain eases, Lin He hears a café door chime. She turns. The chair under the streetlamp is empty. A second light comes on in the window’s reflection.

Open **A Message Before the Rain Stops** in **Drama Studio**. The same still gives you three framings. A wide shot establishes the street. A close-up catches Lin He turning. A detail draws the eye to the glass. Choose **Use this script** to rewrite the scene, paste your own text, or upload a `.txt`, `.md` or `.docx` file.

![Drama Studio shows three framings of the café scene alongside the sample script](docs/assets/miiqo/shots-en.jpg)

## Direct the scene on the canvas

On the infinite canvas, connect the script to a streetlight study and a reference for shooting through glass. Click the rabbit in the lower-right corner, use `@` to reference a node, and give Miiqo Agent a constraint.

> Plan three shots outside the café. We have 12 seconds. Save the second light for the very last second.

![The canvas connects a script and two visual references to a keyframe. Miiqo Agent outlines the 12-second scene in the side panel](docs/assets/miiqo/canvas-en.jpg)

How could we hint at who Lin He is waiting for without a voice-over? The agent suggests framing the empty chair in the window. When the second light comes on, a scarf appears over the back of the chair.

- **Review costs** by selecting which shots to generate and checking the combined estimate before approval. The agent also asks before deleting nodes.
- **Save creative preferences** such as “Keep the camera still during dialogue.” When creative memory is enabled, choose whether a preference applies to this canvas or all your canvases.
- **Assemble the cut** on a multitrack timeline in a canvas editing node. For a series, Drama Studio also organizes scripts, characters, locations and clips by episode.

## Try two openings for a product video

In **Marketing Studio**, start tight on the light catching the rim of a cup, or follow the person carrying it around a corner. **Use opening** appends the camera direction to your brief and keeps your product, model image and settings in place.

![Marketing Studio offers two openings for the same coffee, a detail of the cup and a shot of someone carrying it](docs/assets/miiqo/coffee-en.jpg)

## Run locally

Install Docker Compose v2 and Node.js 22.19 or later. The development container mounts the local Agent directory, so install its dependencies first. Run both commands from this repository’s root.

```sh
npm ci --prefix agent
docker compose -f docker-compose.dev.yml up --build
```

1. Check [API health](http://localhost:8080/health), then open the [local studio](http://localhost:5173).
2. Register the first account on a fresh database. It becomes the super administrator.
3. Configure providers and enable models in the admin panel. Enable an Agent model to use Miiqo Agent. You can read the built-in script in Drama Studio right away.

<details>
<summary>Hostnames and deployment</summary>

Set the hostnames in the backend environment or a local Compose `.env` file. Omit schemes, ports and paths. Configure the reverse proxy to set the `Host` header for each site.

| Variable | Example | Behavior |
| --- | --- | --- |
| `APP_SERVER_MIIQO_HOST` | `app.example.com` | Applies the Gmail-only registration setting to this host. Leave empty to skip this rule. |
| `APP_SERVER_STUDIO_HOST` | `studio.example.com` | Selects the Kule assistant for this host. Leave empty to use Miiqo Agent on all hosts. |

The production Compose file defaults to upstream images. Select images built from this repository to deploy Miiqo.

</details>

### Code and documentation

| Module | Responsibility |
| --- | --- |
| [Web](web/) | React studio, infinite canvas, Drama Studio and Marketing Studio |
| [Go backend](backend/README.md) | Authentication, providers, generation queues, billing and asset storage |
| [Agent](agent/) | TypeScript service with SQLite persistence for sessions, runs and approvals |
| [CLI](cli/README.md) | Sign in with a device code, edit a canvas, submit jobs and wait for results with `vc` |

[Development](docs/development.md) · [Docker development](docs/docker-development.md) · [Model plugin contract](backend/docs/plugin-contract.md) · [Upstream revision](UPSTREAM.txt)

## Brand and licensing

**Third parties need prior written permission from the relevant rights holder to use Miiqo (in any letter case), 米可, 米可兔, the wordmark, logo or mascot as commercial branding.** This includes apps, websites, domains, hosted services, paid APIs, resold versions and advertising. Lawful attribution and accurate compatibility statements must avoid implying endorsement or affiliation.

The respective rights holders reserve all rights in original Miiqo code, documentation and artwork. See the [full terms](LICENSE).

Thanks to the creators and contributors of Kule. The original Kule code, including upstream portions of modified files, is covered by the [MIT License](licenses/Kule-MIT.txt), Copyright (c) 2026 Smooth. Third-party materials carry their own terms. See the notices for [drama](backend/internal/drama/prompts/NOTICE.md), [marketing](backend/internal/marketing/methods/NOTICE.md) and [character models](web/public/director/LICENSE.txt).
