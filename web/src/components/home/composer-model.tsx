import { useState } from "react";
import { motion } from "motion/react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ModelInfo } from "@/api/model/type";
import { VendorAvatar } from "@/components/admin-ui/vendor-avatar";
import { modelFamilies } from "@/components/miiqo/model-families";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { modelVendor } from "@/constants/vendors";
import { TAP } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { priceLabel } from "@/utils/pricing/quote";

const BAR_BUTTON =
  "text-foreground hover:bg-muted focus-visible:ring-ring/50 inline-flex h-8 min-w-0 max-w-48 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] outline-none focus-visible:ring-3 disabled:opacity-60";
const OPTION =
  "hover:bg-accent focus-visible:ring-ring/50 flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-[10px] px-2 py-2 text-left text-[13px] font-medium outline-none focus-visible:ring-2 disabled:opacity-60";

/** 收起时保留完整型号。浏览系列时只切换右侧候选，选中才修改草稿；单型号可直接选用。 */
export function ModelMenu({
  models,
  status,
  value,
  onChange,
  side = "bottom",
  disabled = false,
}: {
  models: ModelInfo[];
  status: "idle" | "loading" | "ready" | "error";
  value: ModelInfo | undefined;
  onChange: (key: string) => void;
  side?: "top" | "bottom";
  disabled?: boolean;
}) {
  const { t } = useTranslation("home");
  const [open, setOpen] = useState(false);
  const [browsing, setBrowsing] = useState<string>();
  if (!value) {
    const text =
      status === "ready"
        ? t("modelMenu.empty")
        : status === "error"
          ? t("modelMenu.loadFailed")
          : t("modelMenu.loading");
    return (
      <button type="button" disabled className={BAR_BUTTON}>
        <span className="truncate">{text}</span>
      </button>
    );
  }
  const vendor = modelVendor(value);
  const groups = modelFamilies(models);
  const current = groups.find((group) => group.models.some((item) => item.key === value.key));
  const active = groups.find((group) => group.id === browsing) ?? current;
  const showFamilies = groups.length > 1 && groups.some((group) => group.models.length > 1);
  const visible = showFamilies ? (active?.models ?? []) : models;
  const select = (key: string) => {
    if (disabled) return;
    onChange(key);
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setBrowsing(undefined);
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={<motion.button type="button" whileTap={TAP} />}
        data-control="model"
        title={value.label}
        aria-label={t("modelMenu.trigger", { model: value.label })}
        className={cn(BAR_BUTTON, "group/model", side === "top" && "shrink-0")}
        disabled={disabled}
      >
        <VendorAvatar
          vendor={vendor}
          data-vendor={vendor}
          name={value.label}
          seed={value.key}
          className="size-[22px] rounded-[7px] text-[10px]"
        />
        <span className={cn("truncate", side === "top" && "max-md:hidden")}>{value.label}</span>
        <ChevronDown className="size-3.5 shrink-0 transition-transform duration-120 group-data-popup-open/model:rotate-180" />
      </PopoverTrigger>
      <PopoverContent
        side={side}
        sideOffset={8}
        align="start"
        collisionAvoidance={{ side: "flip", align: "shift" }}
        aria-label={t("modelMenu.trigger", { model: value.label })}
        className={cn(
          "mq-options max-h-(--available-height) max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl p-2",
          showFamilies ? "w-[25rem]" : "w-72",
        )}
      >
        <div
          className={cn(
            "grid min-w-0",
            showFamilies && "grid-cols-[minmax(0,2fr)_minmax(0,3fr)] max-[400px]:grid-cols-1",
          )}
        >
          {showFamilies && (
            <div className="border-border min-w-0 border-r pr-2 max-[400px]:mb-2 max-[400px]:border-r-0 max-[400px]:border-b max-[400px]:pr-0 max-[400px]:pb-2">
              <div className="text-muted-foreground mb-1 px-2 pt-1 text-xs">
                {t("modelMenu.family")}
              </div>
              <div
                role="group"
                aria-label={t("modelMenu.family")}
                className="grid gap-1 max-[400px]:grid-cols-2"
              >
                {groups.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    aria-pressed={group === active}
                    disabled={disabled}
                    className={cn(OPTION, group === active && "bg-muted hover:bg-muted")}
                    onClick={() =>
                      group.models.length === 1
                        ? select(group.models[0].key)
                        : setBrowsing(group.id)
                    }
                  >
                    <VendorAvatar
                      vendor={group.vendor}
                      name={group.label}
                      seed={group.id}
                      className="size-6 rounded-lg text-[11px]"
                    />
                    <span className="min-w-0 truncate">{group.label}</span>
                    {group.models.length > 1 && (
                      <ChevronRight className="ml-auto size-3.5 shrink-0 opacity-60 max-[400px]:hidden" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className={cn("min-w-0", showFamilies && "min-[401px]:pl-2")}>
            <div className="text-muted-foreground mb-1 px-2 pt-1 text-xs">
              {t("modelMenu.version")}
            </div>
            <div role="group" aria-label={t("modelMenu.version")} className="grid gap-1">
              {visible.map((model) => (
                <button
                  type="button"
                  data-model={model.key}
                  key={model.key}
                  title={model.hint || model.label}
                  className={cn(OPTION, value.key === model.key && "bg-muted hover:bg-muted")}
                  aria-pressed={value.key === model.key}
                  disabled={disabled}
                  onClick={() => select(model.key)}
                >
                  <VendorAvatar
                    vendor={modelVendor(model)}
                    name={model.label}
                    seed={model.key}
                    className="size-7 rounded-lg text-[11px]"
                  />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="leading-snug wrap-anywhere">{model.label}</span>
                    <span className="text-muted-foreground text-xs font-normal tabular-nums">
                      {priceLabel(model.pricing)}
                    </span>
                  </span>
                  {model.key === value.key && <Check className="ml-auto size-4 shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
