import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useTranslation } from "react-i18next";

import { LanguageSwitcher } from "@/components/language-menu";
import { SceneMenu } from "@/components/miiqo/scene-menu";
import { useScene } from "@/components/miiqo/scene";
import { drawHero, inks, poseAt, type Scene } from "@/components/miiqo/art";
import { DialogClose, DialogTitle } from "@/components/ui/dialog";
import { DURATION, EASE_OUT_CSS, SPRING, ms } from "@/lib/motion";
import clouds from "@/assets/miiqo-sky.webp";
import board from "@/assets/auth/board.webp";
import take from "@/assets/auth/take.webp";
import wave from "@/assets/auth/wave.webp";
import think from "@/assets/auth/think.webp";
import sleep from "@/assets/auth/sleep.webp";
import look from "@/assets/auth/look.webp";
import monitor from "@/assets/auth/monitor.webp";
import fail from "@/assets/auth/fail.webp";

import type { AuthMode } from "./auth-panel";
import { AuthFilm } from "./auth-film";
import "./auth-stage.css";
import { PolicyLinks } from "@/components/miiqo/policy-links";

const poses = { board, take, wave, think, sleep, look, monitor, fail };
type Pose = keyof typeof poses;
const idle = { login: "board", register: "wave", forgot: "think" } as const;

export const authTimings = {
  "--entry-in": ms(DURATION.slow),
  "--entry-out": ms(DURATION.slowExit),
  "--entry-base": ms(DURATION.base),
  "--entry-fast": ms(DURATION.fast),
  "--entry-ease": EASE_OUT_CSS,
} as CSSProperties;

/** 三种表单共享反馈。只观察焦点和无障碍状态，密码框处于明文时始终闭眼。 */
function readPose(panel: HTMLElement, mode: AuthMode): Pose {
  const focused = panel.ownerDocument.activeElement;
  const input = focused instanceof HTMLInputElement && panel.contains(focused) ? focused : null;
  if (input?.type === "password" || panel.querySelector('.mq-auth button[aria-pressed="true"]'))
    return "sleep";
  if (panel.querySelector('form[aria-busy="true"], .mq-auth-send[aria-busy="true"]'))
    return "monitor";
  if (panel.querySelector('form [role="alert"], input[aria-invalid="true"]')) return "fail";
  if (input?.name === "code") return "monitor";
  if (input) return "look";
  return idle[mode];
}

function Director({ panel, mode }: { panel: RefObject<HTMLDivElement | null>; mode: AuthMode }) {
  const reduced = useReducedMotion();
  const [pose, setPose] = useState<Pose>(mode === "login" ? "take" : idle[mode]);
  useEffect(() => {
    const node = panel.current;
    if (!node) return;
    const update = () => {
      const next = readPose(node, mode);
      /** 公开配置到达后会插入注册选项，保留正在播放的单次开场。 */
      const keepTake = !document.hidden && next === idle[mode];
      setPose((current) => (current === "take" && keepTake ? current : next));
    };
    /** 字段切换、键盘焦点和异步报错均来自真实表单。 */
    if (node.contains(document.activeElement)) update();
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
  const active = reduced && pose === "take" ? "board" : pose;
  return (
    <div data-slot="auth-director" data-pose={active} className="mq-director" aria-hidden="true">
      <img
        src={poses[active]}
        width={640}
        height={704}
        draggable={false}
        alt=""
        onError={active === "board" ? undefined : () => setPose("board")}
      />
    </div>
  );
}

/** 登录阶段只画静态字标，保留动画焦点给米可兔。 */
function Wordmark({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) drawHero(ctx, poseAt(0, "idle"), inks[scene]);
  }, [scene]);
  return (
    <canvas
      className="mq-entry-word"
      ref={ref}
      width={500}
      height={244}
      role="img"
      aria-label="Miiqo"
    />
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
      className="mq-entry"
    >
      <div className="mq-layer" data-sky={scene} aria-hidden>
        <img className="mq-clouds" src={clouds} alt="" draggable={false} />
      </div>
      <div className="mq-entry-scroll">
        <div className="mq-entry-top">
          <Wordmark scene={scene} />
          <div className="mq-entry-controls">
            <LanguageSwitcher className="rounded-full [&_span]:hidden" />
            <SceneMenu />
          </div>
        </div>
        <div className="mq-entry-body">
          <div className="mq-entry-art">
            <AuthFilm scene={scene} />
            <div className="mq-entry-stars" aria-hidden>
              <i />
              <i />
              <i />
              <i />
              <i />
            </div>
            <Director key={mode} panel={panel} mode={mode} />
          </div>
          <motion.div
            className="mq-dialog mq-entry-card"
            ref={panel}
            layout="position"
            transition={SPRING}
          >
            <DialogClose className="mq-entry-close" aria-label={t("idea.close")} disabled={busy}>
              <X aria-hidden size={20} />
            </DialogClose>
            {!ownTitle && <DialogTitle className="mq-entry-title">{t(`card.${mode}`)}</DialogTitle>}
            {children}
            <PolicyLinks />
          </motion.div>
        </div>
      </div>
    </div>
  );
}
