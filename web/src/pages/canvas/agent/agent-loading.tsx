import { useTranslation } from "react-i18next";
import think from "@/assets/auth/think.webp";
import fail from "@/assets/auth/fail.webp";
import { motion, useReducedMotion } from "motion/react";

import { Button } from "@/components/ui/button";
import { DURATION, EASE_OUT, SKELETON_DELAY } from "@/lib/motion";

import { ShimmerText } from "./shimmer-text";

/**
 * 打开会话时正文区的加载占位：米可兔与流光文字，在面板里居中。
 * 等 SKELETON_DELAY 才淡入：缓存命中、很快返回时不闪一下；失败时立刻显示原因和「重试」。
 * 加载完才挂载消息流并直接停在底部，所以看不到从上滚到下的过程。
 */
export function AgentLoading({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const { t } = useTranslation("agent");
  const reduce = useReducedMotion();
  return (
    <motion.div
      key={failed ? "failed" : "loading"}
      role="status"
      aria-live="polite"
      initial={failed ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: DURATION.base, ease: EASE_OUT, delay: failed ? 0 : SKELETON_DELAY }}
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2.5 px-5"
    >
      <motion.img
        src={failed ? fail : think}
        alt=""
        aria-hidden
        data-brand="miiqo"
        draggable={false}
        width={84}
        height={84}
        className="min-h-0 max-h-24 shrink object-contain select-none"
        animate={failed || reduce ? { y: 0 } : { y: [0, -4, 0] }}
        transition={{
          duration: failed || reduce ? 0 : 2.4,
          ease: "easeInOut",
          repeat: failed || reduce ? 0 : Infinity,
          delay: failed || reduce ? 0 : SKELETON_DELAY,
        }}
      />
      {failed ? (
        <>
          <p className="text-muted-foreground text-sm">{t("panel.failed")}</p>
          <Button size="sm" variant="outline" className="rounded-full" onClick={onRetry}>
            {t("panel.retry")}
          </Button>
        </>
      ) : (
        <ShimmerText className="text-sm">{t("panel.loading")}</ShimmerText>
      )}
    </motion.div>
  );
}
