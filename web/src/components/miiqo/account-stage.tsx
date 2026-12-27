import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useScene } from "./scene";
import clouds from "@/assets/miiqo-sky.webp";
import monitor from "@/assets/auth/monitor.webp";
import wave from "@/assets/auth/wave.webp";
import fail from "@/assets/auth/fail.webp";
import wallet from "@/assets/miiqo-wallet.webp";
import "./studio.css";

const poses = { monitor, wave, fail, wallet };

/** 确认和回执页保留一条片场天空。账号、费用和操作都在实色正文区域。 */
export function AccountStage({
  children,
  pose,
  title,
  subtitle,
}: {
  children: ReactNode;
  pose: keyof typeof poses;
  title: string;
  subtitle?: string;
}) {
  const scene = useScene((s) => s.scene);
  const { t } = useTranslation("common");
  return (
    <main className="bg-background text-foreground relative isolate grid min-h-svh place-items-center overflow-x-clip px-3 py-6 sm:p-8">
      <div
        className="mq-layer fixed! -z-10 opacity-30 dark:opacity-40"
        data-sky={scene}
        aria-hidden
      >
        <img className="mq-clouds" src={clouds} alt="" draggable={false} />
      </div>
      <section className="bg-card ring-chrome-border w-full max-w-[29rem] min-w-0 rounded-[1.75rem] shadow-xl ring-1">
        <header className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-8 sm:pt-6">
          <div className="min-w-0">
            <p className="text-muted-foreground text-sm font-semibold">{t("brand.name")}</p>
            <h1
              className="mt-1 text-[1.45rem] leading-tight font-semibold tracking-tight text-balance wrap-anywhere"
              aria-live="polite"
            >
              {title}
            </h1>
          </div>
          <img
            className="h-20 w-20 shrink-0 object-contain motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200"
            width={80}
            height={80}
            alt=""
            key={pose}
            src={poses[pose]}
            draggable={false}
          />
        </header>
        <div className="flex min-w-0 flex-col gap-4 px-5 pt-3 pb-6 sm:px-8 sm:pb-8">
          {subtitle && (
            <p className="text-muted-foreground text-sm leading-relaxed text-pretty">{subtitle}</p>
          )}
          {children}
        </div>
      </section>
    </main>
  );
}
