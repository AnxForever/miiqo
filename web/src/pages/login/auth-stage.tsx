import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { LanguageSwitcher } from "@/components/language-menu";
import { SceneMenu } from "@/components/miiqo/scene-menu";
import { useScene } from "@/components/miiqo/scene";
import type { Scene } from "@/components/miiqo/art";
import { DialogClose, DialogTitle } from "@/components/ui/dialog";
import { DURATION, EASE_OUT_CSS, ms } from "@/lib/motion";

import { animateWordmark, type Pose } from "./director-motion";
import type { AuthMode } from "./auth-panel";
import "./auth-stage.css";
import { PolicyLinks } from "@/components/miiqo/policy-links";

const idle = { login: "board", register: "wave", forgot: "think" } as const;

export const authTimings = {
  "--entry-in": ms(DURATION.slow),
  "--entry-out": ms(DURATION.slowExit),
  "--entry-base": ms(DURATION.base),
  "--entry-fast": ms(DURATION.fast),
  "--entry-ease": EASE_OUT_CSS,
} as CSSProperties;

/** 三种表单共享反馈。只观察焦点和无障碍状态，密码框处于明文时始终闭眼。 */
function readPose(panel: HTMLElement, mode: AuthMode, input: HTMLInputElement | null): Pose {
  if (input?.type === "password" || panel.querySelector('.mq-auth button[aria-pressed="true"]'))
    return "sleep";
  if (panel.querySelector('form[aria-busy="true"], .mq-auth-send[aria-busy="true"]'))
    return "monitor";
  if (panel.querySelector('form [role="alert"], input[aria-invalid="true"]')) return "fail";
  if (input?.name === "code") return "monitor";
  if (input) return "look";
  return idle[mode];
}

/** 首页的同一枚字标贯穿登录、注册和找回流程。 */
function Director({
  panel,
  mode,
  scene,
}: {
  panel: RefObject<HTMLDivElement | null>;
  mode: AuthMode;
  scene: Scene;
}) {
  const [pose, setPose] = useState<Pose>(mode === "login" ? "take" : idle[mode]);
  const [engaged, setEngaged] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = panel.current;
    if (!node) return;
    const update = () => {
      const active = node.ownerDocument.activeElement;
      const input = active instanceof HTMLInputElement && node.contains(active) ? active : null;
      const next = readPose(node, mode, input);
      /** 明文显示密码时保留遮眼，报错和倒计时本身不会让字标一直长出耳朵。 */
      setEngaged(!!input || next === "sleep");
      /** 配置返回后补入表单不应重播开场。换表单或接触输入框时立即接管。 */
      const keepTake = mode === "login" && !document.hidden && next === "board";
      setPose((previous) => (previous === "take" && keepTake ? previous : next));
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(node, {
      subtree: true,
      childList: true,
      attributeFilter: ["aria-pressed", "aria-busy", "aria-invalid"],
    });
    node.addEventListener("focusin", update);
    node.addEventListener("focusout", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      node.removeEventListener("focusin", update);
      node.removeEventListener("focusout", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [mode, panel]);

  const player = useRef<ReturnType<typeof animateWordmark>>(undefined);

  useLayoutEffect(() => {
    if (canvas.current && !player.current)
      player.current = animateWordmark(canvas.current, pose, scene, engaged);
    player.current?.update(pose, scene, engaged);
  }, [pose, scene, engaged]);
  useLayoutEffect(
    () => () => {
      player.current?.dispose();
      player.current = undefined;
    },
    [],
  );

  return (
    <div data-slot="auth-director" data-pose={pose} className="mq-director">
      <canvas ref={canvas} width={1000} height={488} role="img" aria-label="Miiqo">
        Miiqo
      </canvas>
    </div>
  );
}

/** 和首页共用天色。纸飞机沿云层上方飞过，地平线始终位于字标下方。 */
function Landscape() {
  return (
    <>
      <svg className="mq-entry-flight" viewBox="0 0 360 172" aria-hidden="true">
        <path
          d="M-12 140C46 85 106 152 153 95C176 64 129 53 128 86C126 129 211 112 257 68"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeDasharray="3.5 6.5"
          strokeLinecap="round"
          fill="none"
        />
        <g className="mq-entry-plane" strokeLinejoin="round">
          <path d="M245 56L309 29L279 86L270 65Z" fill="#ff8851" stroke="#ff8851" strokeWidth="3" />
          <path d="M270 65L265 80L285 57L308 30Z" fill="#c45a33" />
          <path d="M245 56L309 29L265 63Z" fill="#ffdda0" stroke="#ffdda0" strokeWidth="2.5" />
          <path d="M265 63L309 29L271 68L265 80Z" fill="#ffaf64" />
        </g>
        <path
          d="M57 93Q68 93 69 79Q70 93 81 93Q70 95 69 107Q68 95 57 93M193 40Q198 40 199 32Q200 40 206 40Q200 41 199 48Q198 41 193 40M285 133Q295 132 296 121Q297 132 307 133Q297 134 296 145Q295 134 285 133"
          fill="currentColor"
        />
      </svg>
      <svg
        className="mq-entry-horizon"
        viewBox="0 0 360 46"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          fill="var(--mist)"
          d="M-1 9Q17 -6 34 12Q46 7 57 19L115 39H-1ZM360 17Q334 1 317 21Q301 17 286 33H360Z"
        />
        <path fill="var(--ridge)" d="M-1 22Q80 27 138 36T248 31Q322 14 361 24V47H-1Z" />
        <path fill="var(--near)" d="M-1 30C62 18 112 53 211 41S300 24 361 36V47H-1Z" />
      </svg>
      <svg
        className="mq-entry-land"
        viewBox="0 0 360 184"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          fill="var(--mist)"
          d="M-1 47Q12 22 42 36C53 9 97 11 104 52Q130 47 144 69C186 68 197 82 210 100H-1ZM213 75Q229 44 261 46Q274 19 306 32C309 9 343 -4 368 4V98Z"
        />
        <path d="M-5 89Q65 39 157 88Q232 23 367 52V185H-5Z" fill="var(--ridge)" />
        <path d="M-2 61C64 66 96 77 184 117Q256 78 366 86V185H-2Z" fill="var(--slope)" />
        <path d="M-2 121Q107 77 191 110C256 133 309 133 366 108V185H-2Z" fill="var(--field)" />
        <path d="M-1 123Q45 86 140 125C208 150 247 77 364 94V185H-1Z" fill="var(--near)" />
        <path
          d="M170 118Q217 130 165 141Q119 153 207 190H263Q168 154 193 145Q232 130 176 117Z"
          fill="var(--path)"
        />
        {[
          [46, 103, 0.9],
          [72, 108, 0.6],
          [305, 99, 1],
          [325, 98, 0.7],
        ].map(([x, y, s]) => (
          <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
            <path d="M0 2V-30" stroke="var(--tree)" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M0 -10C-20 -9 -8 -59 0 -59C9 -59 18 -10 0 -10" fill="var(--tree)" />
          </g>
        ))}
        {[
          [34, 150, 1],
          [100, 136, 0.7],
          [84, 166, 1.1],
          [251, 142, 0.85],
          [326, 130, 0.8],
          [306, 161, 1.2],
        ].map(([x, y, s]) => (
          <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
            <path
              d="M0 0Q0 6 2 12M1 9L6 5"
              fill="none"
              stroke="var(--tree)"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path d="M0 -2V2M-2 0H2" stroke="#fffef4" strokeWidth="5" strokeLinecap="round" />
            <circle r="2.3" fill="#ffae42" />
          </g>
        ))}
      </svg>
    </>
  );
}

/** 登录、注册和找回共用同一弹窗。在弹窗内部切换场景时保留表单与草稿。 */
export function AuthStage({
  mode,
  busy,
  ownTitle,
  children,
}: {
  mode: AuthMode;
  busy: boolean;
  ownTitle?: boolean;
  children: ReactNode;
}) {
  const scene = useScene((state) => state.scene);
  const { t } = useTranslation("auth");
  const panel = useRef<HTMLDivElement>(null);
  return (
    <div
      data-slot="auth-stage"
      data-shell="home"
      data-mode={mode}
      data-scene={scene}
      className="mq-entry mq-dialog"
    >
      <div className="mq-entry-art">
        <div className="mq-layer" data-sky={scene} aria-hidden />
        <Landscape />
        <Director panel={panel} mode={mode} scene={scene} />
        <div className="mq-entry-controls">
          <LanguageSwitcher className="rounded-full [&_span]:hidden" />
          <SceneMenu />
        </div>
      </div>
      <div className="mq-entry-card" ref={panel}>
        <div className="mq-entry-fields">
          {!ownTitle && <DialogTitle className="mq-entry-title">{t(`card.${mode}`)}</DialogTitle>}
          {children}
          <PolicyLinks />
        </div>
      </div>
      <DialogClose className="mq-entry-close" aria-label={t("idea.close")} disabled={busy}>
        <X aria-hidden size={19} />
      </DialogClose>
    </div>
  );
}
