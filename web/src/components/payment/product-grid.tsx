import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ProductDto } from "@/api/payment/type";
import { CreditMark } from "@/components/credit-mark";
import { cn } from "@/lib/utils";
import { formatCredits, formatYuan } from "@/utils/payment/format";

interface ProductGridProps {
  /** 上架商品 */
  products: ProductDto[];
  /** 选中的商品 ID */
  selectedId: number | null;
  /** 选中变化；提交中等不可改选的阶段为 true，卡片整体禁用 */
  disabled: boolean;
  /** 点选某一档 */
  onSelect: (id: number) => void;
}

/** 商品网格：一行最多四档，每档显示到账胡萝卜数量、售价和赠送；选中的有描边，带角标的右上角显示角标 */
export function ProductGrid({ products, selectedId, disabled, onSelect }: ProductGridProps) {
  const { t } = useTranslation("payment");
  if (products.length === 0) {
    return (
      <div className="text-muted-foreground grid min-h-48 place-items-center rounded-xl border border-dashed text-sm">
        {t("empty")}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 content-start gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {products.map((p) => {
        const selected = p.id === selectedId;
        const credits = formatCredits(p.baseCredits + p.bonusCredits);
        return (
          <button
            key={p.id}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            onClick={() => onSelect(p.id)}
            className={cn(
              "group relative flex min-w-0 flex-col gap-2 rounded-2xl border p-3 text-left tabular-nums outline-none transition-colors",
              "focus-visible:ring-ring/60 focus-visible:ring-2",
              selected
                ? "border-orange-500 bg-orange-50/80 ring-1 ring-orange-500 dark:bg-orange-400/10"
                : "bg-card hover:border-orange-400/75",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <span className="flex w-full items-center justify-between gap-1">
              <b className="min-w-0 text-sm wrap-anywhere">{formatYuan(p.priceFen)}</b>
              <span
                aria-hidden
                className={cn(
                  "grid size-4 shrink-0 place-items-center rounded-full border",
                  selected && "border-orange-600 bg-orange-600 text-white",
                )}
              >
                {selected && <Check className="size-3" strokeWidth={3} />}
              </span>
            </span>
            <span aria-hidden className="flex items-center gap-1 font-semibold">
              <CreditMark className="size-5" />
              <span
                className={cn("min-w-0 wrap-anywhere", credits.length > 7 ? "text-sm" : "text-xl")}
              >
                {credits}
              </span>
            </span>
            <span className="sr-only">{t("receives", { count: credits })}</span>
            {(p.badge || p.bonusCredits > 0) && (
              <span className="flex flex-wrap items-center gap-1 text-xs wrap-anywhere">
                {p.badge && <span className="bg-accent rounded-md px-1.5 py-0.5">{p.badge}</span>}
                {p.bonusCredits > 0 && (
                  <span className="font-semibold text-orange-700 dark:text-orange-300">
                    {t("bonus", { count: formatCredits(p.bonusCredits) })}
                  </span>
                )}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
