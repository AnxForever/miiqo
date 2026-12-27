import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/use-locale";
import { motion, useReducedMotion } from "motion/react";
import { Folder, Pencil, Trash2 } from "lucide-react";

import type { FolderDto } from "@/api/asset-library/type";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { TAP_CARD } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { formatAssetDay } from "@/utils/assets/format";

import { CardMenu } from "./card-menu";

/**
 * 个人资产库根目录里的文件夹卡：点击进入；⋯ 菜单里有「重命名」与「删除」。
 * 尺寸和素材卡（正方形）一致，网格里排得整齐。
 * @param folder 文件夹
 * @param onOpen 进入文件夹
 * @param onRename 菜单里的「重命名」；和 onDelete 都不给就没有 ⋯ 菜单（画布资产库弹框里只能进入）
 * @param onDelete 菜单里的「删除」，由调用方弹确认框
 * @param wide 资产页单独一排的文件夹用 16:10；默认正方形，和画布资产库弹框里的素材卡排齐
 */
export function FolderCard({
  folder,
  onOpen,
  onRename,
  onDelete,
  wide,
}: {
  wide?: boolean;
  folder: FolderDto;
  onOpen: () => void;
  onRename?: () => void;
  onDelete?: () => void;
}) {
  const { t } = useTranslation("editor");
  const { locale } = useLocale();
  const reduced = useReducedMotion();
  return (
    <motion.div
      data-slot="folder-card"
      whileTap={reduced ? undefined : TAP_CARD}
      className={cn(
        "group/card bg-chrome-hover ring-chrome-border hover:bg-muted relative min-w-0 ring-1 transition-colors duration-150",
        wide ? "aspect-[16/10] rounded-2xl" : "aspect-square rounded-2xl",
      )}
    >
      <button
        type="button"
        aria-label={t("assetsUi.openFolder", { name: folder.name })}
        onClick={onOpen}
        className="focus-visible:ring-ring/60 absolute inset-0 flex flex-col items-center justify-center gap-2.5 rounded-[inherit] px-3 text-center outline-none focus-visible:ring-3"
      >
        <Folder className="text-muted-foreground size-1/4 min-w-8 stroke-[1.5]" />
        <span className="block w-full">
          <span className="block truncate text-sm font-medium">{folder.name}</span>
          <span className="text-muted-foreground block truncate text-xs tabular-nums">
            {t("assetsUi.items", { count: folder.itemCount })} ·{" "}
            {formatAssetDay(folder.createdAt, undefined, locale)}
          </span>
        </span>
      </button>
      {onRename && onDelete && (
        <CardMenu>
          <DropdownMenuItem onClick={onRename}>
            <Pencil />
            {t("assetsUi.rename")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={onDelete}>
            <Trash2 />
            {t("assetsUi.delete")}
          </DropdownMenuItem>
        </CardMenu>
      )}
    </motion.div>
  );
}
