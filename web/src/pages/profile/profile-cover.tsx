import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ImageIcon, Images, Film, Pause, Play, RotateCcw, Sun } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { toast } from "sonner";

import { getAsset } from "@/api/asset";
import type { AssetDto } from "@/api/asset/type";
import board from "@/assets/auth/board.webp";
import take from "@/assets/auth/take.webp";
import wave from "@/assets/auth/wave.webp";
import clouds from "@/assets/miiqo-sky.webp";
import { AssetPickerDialog } from "@/components/assets/asset-picker-dialog";
import { useScene } from "@/components/miiqo/scene";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Cover = { status: "loading" | "failed"; id: string } | { status: "ready"; asset: AssetDto };

function restoreCover(key: string): Cover | null {
  try {
    const id = window.localStorage.getItem(key);
    return id && /^[\w-]+$/.test(id) ? { status: "loading", id } : null;
  } catch {
    return null;
  }
}

/** 自选视频只静音播放一遍。离开可视区暂停，用户可主动重播。 */
function CoverVideo({ asset, onError }: { asset: AssetDto; onError: () => void }) {
  const { t } = useTranslation("profile");
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const reduced = useReducedMotion();
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    const pauseWhenHidden = () => {
      if (document.hidden) player.pause();
    };
    const visibility =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting) player.pause();
          });
    visibility?.observe(player);
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => {
      visibility?.disconnect();
      document.removeEventListener("visibilitychange", pauseWhenHidden);
    };
  }, []);
  const toggle = () => {
    const player = video.current;
    if (!player) return;
    if (player.paused) void player.play().catch(() => setPlaying(false));
    else player.pause();
  };
  return (
    <>
      <video
        ref={video}
        className="profile-cover-media"
        muted
        playsInline
        autoPlay={!reduced}
        preload="metadata"
        poster={asset.thumbnailUrl || undefined}
        src={asset.url}
        aria-hidden
        onError={onError}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="profile-cover-control profile-cover-play"
        onClick={toggle}
        aria-label={t(playing ? "coverMedia.pause" : "coverMedia.play")}
      >
        {playing ? <Pause /> : <Play />}
      </Button>
    </>
  );
}

/** 只在当前浏览器保存用户自己的素材 ID。重进页面重新解析地址，切换账号或重选时丢弃旧结果。 */
export function ProfileCover({ userId, welcome }: { userId?: string; welcome: boolean }) {
  const { t } = useTranslation("profile");
  const scene = useScene((s) => s.scene);
  const storageKey = "miiqo-profile-cover:" + userId;
  const [cover, setCover] = useState<Cover | null>(() =>
    userId ? restoreCover(storageKey) : null,
  );
  const [picker, setPicker] = useState<"image" | "video" | null>(null);
  const pending = cover?.status === "loading" ? cover.id : null;
  const asset = cover?.status === "ready" ? cover.asset : null;
  const unavailable = cover?.status === "failed";

  useEffect(() => {
    if (!pending) return;
    let current = true;
    getAsset(pending)
      .then((result) => {
        if (!current) return;
        if (
          result.id === pending &&
          result.url &&
          (result.kind === "image" || result.kind === "video")
        ) {
          setCover({ status: "ready", asset: result });
        } else setCover({ status: "failed", id: pending });
      })
      .catch(() => {
        if (current) setCover({ status: "failed", id: pending });
      });
    return () => {
      current = false;
    };
  }, [pending]);

  function choose(next: AssetDto | null) {
    if (next && (!next.url || next.kind === "audio")) {
      toast.error(t("coverMedia.unavailable"));
      return;
    }
    setCover(next ? { status: "ready", asset: next } : null);
    try {
      if (next) window.localStorage.setItem(storageKey, next.id);
      else window.localStorage.removeItem(storageKey);
    } catch {
      toast.error(t("coverMedia.unsaved"));
    }
  }
  function mediaFailed() {
    if (asset) setCover({ status: "failed", id: asset.id });
  }

  return (
    <div className="profile-cover" data-custom={!!asset || undefined}>
      <div className="mq-layer" data-sky={scene} aria-hidden>
        <span className="profile-sun" />
        <img className="mq-clouds" src={clouds} alt="" draggable={false} />
        {!asset && (
          <>
            <span className="profile-arc" />
            <picture className="profile-director">
              <source media="(prefers-reduced-motion: reduce)" srcSet={welcome ? wave : board} />
              <img src={welcome ? wave : take} alt="" draggable={false} />
            </picture>
          </>
        )}
      </div>
      {asset?.kind === "image" && (
        <img className="profile-cover-media" src={asset.url} alt="" onError={mediaFailed} />
      )}
      {asset?.kind === "video" && <CoverVideo key={asset.id} asset={asset} onError={mediaFailed} />}
      {welcome && <p className="profile-welcome">{t("welcome")}</p>}
      {userId && (
        <>
          <div className="profile-cover-actions">
            {unavailable && <span role="status">{t("coverMedia.unavailable")}</span>}
            <DropdownMenu>
              <DropdownMenuTrigger
                className="profile-cover-control"
                aria-label={t("coverMedia.change")}
                title={t("coverMedia.change")}
              >
                <Images size={17} aria-hidden />
                <span>{t("coverMedia.change")}</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} className="min-w-48">
                <p className="text-muted-foreground px-2 py-1.5 text-xs">{t("coverMedia.local")}</p>
                <DropdownMenuItem onClick={() => setPicker("image")}>
                  <ImageIcon />
                  {t("coverMedia.image")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setPicker("video")}>
                  <Film />
                  {t("coverMedia.video")}
                </DropdownMenuItem>
                {cover?.status === "failed" && (
                  <DropdownMenuItem onClick={() => setCover({ status: "loading", id: cover.id })}>
                    <RotateCcw />
                    {t("coverMedia.retry")}
                  </DropdownMenuItem>
                )}
                {cover && (
                  <DropdownMenuItem onClick={() => choose(null)}>
                    <Sun />
                    {t("coverMedia.restore")}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <AssetPickerDialog
            open={picker !== null}
            onOpenChange={(open) => {
              if (!open) setPicker(null);
            }}
            kind={picker ?? "image"}
            limit={1}
            title={t("coverMedia.change")}
            confirmLabel={t("coverMedia.apply")}
            onConfirm={(items) => {
              if (items[0]) choose(items[0]);
            }}
          />
        </>
      )}
    </div>
  );
}
