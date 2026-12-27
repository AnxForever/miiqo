import { useId } from "react";
import { useTranslation } from "react-i18next";
import { motion, useReducedMotion } from "motion/react";

import { OptionSelect } from "@/components/option-select";
import { RatioIcon } from "@/components/ratio-icon";
import { moveChoice } from "@/lib/choice-keys";
import { DURATION, SPRING, TAP } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** 选项文字只负责展示。像素尺寸、数值和布尔值以模型原有的类型提交。 */
type Choice<T> = {
  /** 提交给模型的原始值。 */
  value: T;
  /** 当前语言下的文字。 */
  text: string;
  /** 有画幅时绘制真实比例的取景框。 */
  ratio?: string;
  /** 像素枚举保留原始尺寸提示。 */
  title?: string;
};

/** 首页、画布与开拍设置共用的单选组。旧值不在选项内时留一个键盘入口，等待主动选择。 */
export function ParamChoices<T extends string | number | boolean>({
  label,
  options,
  value,
  disabled,
  errorId,
  onChange,
}: {
  label: string;
  options: Choice<T>[];
  value: unknown;
  disabled?: boolean;
  errorId?: string;
  onChange: (value: T) => void;
}) {
  const { t } = useTranslation("generation");
  const id = useId();
  const reduce = useReducedMotion();
  const ratios = !!options[0]?.ratio;
  const selected = options.findIndex((item) => String(item.value) === String(value));
  if (!ratios && options.length > 6) {
    return (
      <OptionSelect
        aria-label={label}
        aria-describedby={errorId}
        invalid={!!errorId}
        className="rounded-xl text-xs"
        contentClassName="[&_.truncate]:wrap-anywhere [&_.truncate]:whitespace-normal"
        disabled={disabled}
        value={selected < 0 ? "" : String(value)}
        placeholder={t("parameterPanel.select")}
        options={options.map((item) => ({ value: String(item.value), label: item.text }))}
        onValueChange={(next) => {
          const option = options.find((item) => String(item.value) === next);
          if (option) onChange(option.value);
        }}
      />
    );
  }
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-invalid={!!errorId}
      aria-describedby={errorId}
      onKeyDown={moveChoice}
      className={cn(
        "relative isolate min-w-0 rounded-xl",
        ratios
          ? "grid grid-cols-[repeat(auto-fit,minmax(min(3.625rem,100%),1fr))] gap-1"
          : "bg-muted/70 flex flex-wrap gap-1 p-1",
        errorId && "ring-destructive/50 ring-1",
      )}
    >
      {options.map((option, index) => {
        const active = index === selected;
        return (
          <motion.button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={index === Math.max(0, selected) ? 0 : -1}
            disabled={disabled}
            title={option.title}
            whileTap={reduce || disabled ? undefined : TAP}
            onClick={() => onChange(option.value)}
            className={cn(
              "focus-visible:outline-node-ring relative flex min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg text-xs leading-4 font-medium tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-offset-1 disabled:cursor-not-allowed disabled:opacity-50",
              ratios ? "min-h-13 px-1 py-1.5" : "min-h-8 grow basis-auto px-2 py-1",
              active
                ? ratios
                  ? "text-background"
                  : "text-foreground font-semibold"
                : "text-muted-foreground hover:text-foreground hover:bg-foreground/5",
              ratios && !active && "bg-muted/70",
            )}
          >
            {active && (
              <motion.span
                aria-hidden
                layoutId={reduce ? undefined : id}
                transition={reduce ? { duration: DURATION.fast } : SPRING}
                className={cn(
                  "pointer-events-none absolute inset-0 rounded-lg shadow-sm",
                  ratios ? "bg-foreground" : "bg-background ring-foreground/15 ring-1",
                )}
              />
            )}
            {option.ratio && <RatioIcon className="relative" ratio={option.ratio} />}
            <span className="relative max-w-full wrap-anywhere whitespace-normal">
              {option.text}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}
