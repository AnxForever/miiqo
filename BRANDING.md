# Miiqo brand guidelines · 米可品牌使用说明

[简体中文](#米可品牌) · [MIT License](LICENSE) · [miiqo.cn](https://miiqo.cn/)

## Software and brand

The [MIT License](LICENSE) covers Miiqo’s source code and documentation text, including our changes to Kule. You can use, modify, distribute, sell or host the software, including commercially. Keep the copyright and permission notices with copies or substantial portions. Third-party materials retain their own licenses.

The **Miiqo** name in any capitalization, **米可**, **米可兔**, the wordmark, logo, mascot, character artwork and distinctive brand animations are reserved to their respective rights holders. The MIT grant covers the code that draws or animates them. The brand artwork and visual identity it depicts are separate.

- **Running the project.** You may view these materials in the repository, keep them in source forks for development, run the project locally for testing and contribute changes here.
- **Attribution.** You may truthfully describe a project as “based on Miiqo” or “compatible with Miiqo” and link to [miiqo.cn](https://miiqo.cn/). Use your own identity and avoid implying official status, sponsorship or endorsement.
- **Releasing your own product.** Use your own name, logo, character and promotional graphics for public deployments, apps, domains, hosted services and redistributed builds, whether free or paid. Adopting Miiqo branding, extracting its artwork for reuse, or using a confusingly similar version as your identity requires prior written permission from the relevant rights holder.

These guidelines apply to the brand only. They preserve rights granted by the MIT License and uses permitted by law.

## 米可品牌

米可的源代码和文档正文（含基于 Kule 的修改）采用 [MIT 许可](LICENSE)。你可以使用、修改、分发、销售代码，也可以用它经营收费服务。分发软件副本或实质性部分时，请保留版权和许可声明。第三方内容适用各自的许可。

**Miiqo（含 miiqo 等大小写形式）、米可、米可兔**的名称、字标、图标、吉祥物、角色美术和品牌动效由相应权利人保留权利。绘制和驱动动效的代码适用 MIT，画面中的品牌形象另行授权。

- **本地开发**可以查看仓库里的素材，在开发用的源码分支中保留它们，运行项目进行本地测试，并向本项目贡献改动。
- **注明来源**可以如实写明「基于 Miiqo 开发」或「兼容 Miiqo」，并链接到 [miiqo.cn](https://miiqo.cn/)。请避免暗示官方身份、合作关系或背书。
- **对外发布**应用、网站、域名、托管服务或安装包时，无论免费还是收费，请使用自己的名称、标志、角色和宣传图。使用米可品牌、提取品牌素材另作他用，或将容易造成混淆的变体用作自己的标识，须事先取得相应权利人的书面授权。

本说明仅涉及品牌。MIT 已授予的代码使用权和法律允许的使用方式继续有效。

## Rebranding guide · 换标位置

| Surface / 位置 | Files / 文件 |
| --- | --- |
| Display names and page titles / 产品名与页面标题 | [HTML](web/index.html) · [中文](web/src/locales/zh-CN/common.json) · [English](web/src/locales/en-US/common.json) · [Page titles](web/src/utils/page-title.ts) |
| App icon and notifications / 站点图标与通知 | [miiqo.png](web/public/miiqo.png) · [favicon.svg](web/public/favicon.svg) · [Notifications](web/src/utils/agent/watch.ts) |
| Wordmark and 3D mascot / 字标与三维角色 | [Canvas drawing](web/src/components/miiqo/art.ts) · [Brand components](web/src/components/brand/) · [Rabbit scene](web/src/components/brand/rabbit-scene.ts) |
| Character art and animations / 角色插画与动作 | [Sign-in illustrations](web/src/assets/auth/) · [Canvas companion](web/public/pets/miiqo/) · [Wallet](web/src/assets/miiqo-wallet.webp) · [Carrot](web/src/assets/miiqo-carrot.webp) · [Sky](web/src/assets/miiqo-sky.webp) |
| Assistant identity and CLI copy / 助手身份与命令行文案 | [Prompts](backend/internal/agent/prompts/) · [Agent](agent/src/) · [CLI](cli/src/) |
| Branded screenshots, banners and recordings / 品牌截图、横幅与录屏 | [README media](docs/assets/miiqo/) |

Search for the visible names across both locales and the assistant prompts. Keep internal identifiers stable for existing data, including storage keys, migration filenames and API fields.

请同时检查中英文界面和助手提示词中的对外名称。存储键、迁移文件名和 API 字段等内部标识可以保留，以兼容已有数据。
