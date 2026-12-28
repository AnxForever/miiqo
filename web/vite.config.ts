import path from "path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 开发时把 /api、/files 转给后端；后端不在本机 8080 时用 VITE_PROXY_TARGET 覆盖
const proxyTarget = process.env.VITE_PROXY_TARGET ?? "http://localhost:8080";

/** 公开联系邮箱从发布环境注入，独立部署不沿用米可运营者的地址。 */
function publicSupportLink() {
  const email = process.env.VITE_MIIQO_SUPPORT_EMAIL?.trim();
  if (!email) return "请联系站点管理员";
  if (!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))
    throw new Error("Invalid public support email");
  return `<a href="mailto:${email}">${email}</a>`;
}

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VITE_PUBLIC_PATH ?? "/",
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "miiqo-entry-preloads",
      apply: "build",
      transformIndexHtml: {
        order: "post",
        handler(html, { path: page, bundle }) {
          if (page !== "/index.html" || !bundle) return;
          const files = Object.keys(bundle);
          const base = process.env.VITE_PUBLIC_PATH ?? "/";
          const locale = files.find((file) => /\/zh-CN-.*\.js$/.test(file));
          /** 按瀑布流的列首取图，目录重排时一并核对两列、三列和四列的首行。 */
          const images: Record<string, string> = {};
          for (const name of [
            "miiqo-sky",
            "lighthouse",
            "harbin",
            "watchmaker",
            "cyanotype",
            "vinyl",
            "fitting",
          ]) {
            const asset = files.find(
              (file) => file.startsWith("assets/" + name + "-") && file.endsWith(".webp"),
            );
            if (asset) images[name] = base + asset;
          }
          /** 在样式表之前发现首屏资源。没有入口提示的页面仍由原组件按需加载。 */
          const data = JSON.stringify({
            images,
            base,
            api: process.env.VITE_API_BASE_URL,
          }).replaceAll("<", "\\u003c");
          return {
            html: html.replace(
              'id="miiqo-home-preload"',
              () =>
                'id="miiqo-home-preload" data-assets=\'' + data.replaceAll("'", "\\u0027") + "'",
            ),
            /** 每种界面语言都使用中文作为回退。 */
            tags: locale
              ? [
                  {
                    tag: "link",
                    attrs: { rel: "modulepreload", crossorigin: true, href: base + locale },
                    injectTo: "head" as const,
                  },
                ]
              : [],
          };
        },
      },
    },
    {
      name: "miiqo-public-contact",
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          return html.replace("<!--public-support-->", publicSupportLink());
        },
      },
    },
  ],
  build: {
    rolldownOptions: {
      input: ["index.html", "privacy.html", "terms.html"],
      output: {
        codeSplitting: {
          groups: [
            /** 启动会读完整语言包，同一种语言的命名空间合并请求。 */
            { name: "zh-CN", test: /[\\/]locales[\\/]zh-CN[\\/]/ },
            { name: "en-US", test: /[\\/]locales[\\/]en-US[\\/]/ },
            /** 只归并静态入口已有的依赖，避免把画布、编辑器和后台拉回首屏。 */
            {
              name: "react",
              tags: ["$initial"],
              test: /[\\/]node_modules[\\/](?:react|react-dom|react-router)[\\/]/,
            },
            { name: "controls", tags: ["$initial"], test: /[\\/]node_modules[\\/]@base-ui[\\/]/ },
            { name: "vendor", tags: ["$initial"], test: /[\\/]node_modules[\\/]/ },
            /** 只合并应用源码，隐私政策和服务条款仍是独立静态页。 */
            { name: "app", tags: ["$initial"], test: /[\\/]src[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    proxy: {
      // 开发时 VITE_API_BASE_URL 用相对地址 /api/v1，请求与 WebSocket 都走这条代理，
      // 浏览器视角下始终同源：不用后端放开 CORS 头（比如 Idempotency-Key），WebSocket 的 Origin 校验也天然通过。
      // 注意不要开 changeOrigin：后端 CheckOrigin 比较的是 Origin 与 Host，改写 Host 会让同源判断失败。
      "/api": { target: proxyTarget, ws: true },
      // 本地存储的素材 / 产物 URL 是相对路径 /files/...，需要转给后端
      "/files": { target: proxyTarget, changeOrigin: true },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
