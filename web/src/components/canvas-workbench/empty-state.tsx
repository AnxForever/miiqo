import { motion, useReducedMotion } from "motion/react";
import { Upload } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Logo } from "@/components/brand/logo";
import { ADD_NODE_MENU, NODE_META } from "@/constants/canvas";
import { DURATION, EASE_OUT } from "@/lib/motion";
import type { NodeKind } from "@/types";

const QUICK_KINDS: NodeKind[] = ["image", "video", "script"];

/** 空画布正中的快捷卡片：点一张就在视口中心建节点并选中 */
export function EmptyState({
  onAdd,
  onUpload,
}: {
  onAdd: (kind: NodeKind) => void;
  onUpload: () => void;
}) {
  const { t } = useTranslation("editor");
  const reduce = useReducedMotion();
  const cards = [
    ...ADD_NODE_MENU.filter((entry) => QUICK_KINDS.includes(entry.kind)).flatMap((entry) => {
      const meta = NODE_META.get(entry.kind);
      return meta
        ? [
            {
              key: entry.kind,
              icon: <meta.icon className="size-5" />,
              title: entry.title,
              hint: entry.description,
              onClick: () => onAdd(entry.kind),
            },
          ]
        : [];
    }),
    {
      key: "upload",
      icon: <Upload className="size-5" />,
      title: t("emptyState.upload"),
      hint: t("emptyState.uploadHint"),
      onClick: onUpload,
    },
  ];

  return (
    <section
      aria-label={t("emptyState.title")}
      className="pointer-events-none absolute inset-0 z-[5] grid content-center justify-items-center gap-5 pr-4 pl-18 sm:px-18"
    >
      <motion.div
        initial={{ opacity: 0, y: reduce ? 0 : 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: DURATION.slow, ease: EASE_OUT }}
        className="grid justify-items-center gap-1.5 text-center"
      >
        <Logo size={86} className="mq-canvas-mascot" />
        <h2 className="text-xl font-semibold tracking-tight text-balance">
          {t("emptyState.title")}
        </h2>
      </motion.div>
      <div className="canvas-overlay-interactive pointer-events-auto mq-start-grid grid w-full max-w-[40rem] grid-cols-2 gap-3">
        {cards.map((card) => (
          <motion.button
            key={card.key}
            type="button"
            initial={{ opacity: 0, y: reduce ? 0 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: DURATION.base, ease: EASE_OUT }}
            whileHover={reduce ? undefined : { y: -2 }}
            whileTap={reduce ? undefined : { scale: 0.97 }}
            onClick={card.onClick}
            title={card.hint}
            className="mq-start-action bg-chrome ring-chrome-border hover:ring-node-ring/40 focus-visible:ring-node-ring grid gap-3 rounded-2xl p-4 text-left shadow-sm ring-1 transition-shadow outline-none focus-visible:ring-2"
          >
            <span className="mq-node-icon grid size-10 place-items-center rounded-xl">
              {card.icon}
            </span>
            <span className="text-sm font-semibold">{card.title}</span>
          </motion.button>
        ))}
      </div>
    </section>
  );
}
