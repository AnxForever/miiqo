import { useEffect, useEffectEvent, useRef } from "react";
import { useTranslation } from "react-i18next";

import { loginWithGoogle, type LoginResponse } from "@/api/auth";
import { useScene } from "@/components/miiqo/scene";

/** 仅使用官方按钮，用户选择账号后通过回调提交。 */
type GoogleIdentity = {
  /** 按当前客户端初始化，禁用自动选择。 */
  initialize(options: {
    client_id: string;
    nonce: string;
    auto_select: false;
    callback: (result: { credential: string }) => void;
  }): void;
  /** 按可用宽度和语言渲染登录按钮。 */
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
};

function googleIdentity() {
  return (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts
    ?.id;
}

/** 配置存在且用户打开登录页时才加载 Google。加载失败仍可使用其他登录方式。 */
export function GoogleSignIn({
  clientId,
  onSubmit,
  busy,
}: {
  clientId: string;
  onSubmit: (request: () => Promise<LoginResponse>) => void | Promise<void>;
  busy: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const { i18n } = useTranslation("auth");
  const dark = useScene((s) => s.scene === "night");
  const locale = i18n.language === "zh-CN" ? "zh_CN" : "en";
  const submit = useEffectEvent((credential: string, nonce: string) => {
    if (!busy) return onSubmit(() => loginWithGoogle(credential, nonce));
  });
  useEffect(() => {
    const el = host.current;
    if (!el || !crypto.randomUUID) return;
    let active = true;
    let script: HTMLScriptElement | undefined;
    let observer: ResizeObserver | undefined;
    function mount() {
      const id = googleIdentity();
      if (!id || !active || !el) return;
      const target = el;
      const nonce = crypto.randomUUID();
      let received = false;
      // 空容器也需要参与布局，否则首次测量会拿到 0，官方按钮会锁在默认宽度。
      let renderedWidth = 0;
      function draw() {
        if (!active || !id) return;
        const width = Math.min(400, target.clientWidth || 300);
        if (width === renderedWidth) return;
        renderedWidth = width;
        target.replaceChildren();
        id.renderButton(target, {
          type: "standard",
          theme: dark ? "outline_dark" : "outline",
          text: "signin_with",
          size: "large",
          shape: "pill",
          logo_alignment: "center",
          locale,
          width,
        });
      }
      id.initialize({
        client_id: clientId,
        nonce,
        auto_select: false,
        callback: ({ credential }) => {
          if (
            !active ||
            received ||
            !credential ||
            !target.isConnected ||
            target.closest("[data-closed], [inert]")
          )
            return;
          received = true;
          void submit(credential, nonce);
        },
      });
      draw();
      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(draw);
        observer.observe(target);
      }
    }
    if (!busy) {
      if (googleIdentity()) mount();
      else {
        script = document.createElement("script");
        script.async = true;
        script.src = "https://accounts.google.com/gsi/client";
        script.onload = mount;
        document.head.appendChild(script);
      }
    }
    return () => {
      active = false;
      observer?.disconnect();
      script?.remove();
      el.replaceChildren();
    };
  }, [clientId, dark, locale, busy]);
  return (
    <div
      ref={host}
      data-slot="google-login"
      className="mt-3 flex w-full min-w-0 justify-center empty:mt-0"
    />
  );
}
