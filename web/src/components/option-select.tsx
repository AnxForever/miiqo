import type { ReactNode } from "react";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type SelectOption = {
  value: string;
  label: ReactNode;
  /** 保留纯文字标签供键盘定位和悬停提示，图标在选项和选中值中共用。 */
  icon?: ReactNode;
  disabled?: boolean;
  group?: string;
};

type OptionSelectProps = {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  size?: "sm" | "default";
  side?: "top" | "bottom";
  id?: string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  contentClassName?: string;
  title?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
};

/** Base UI 将空串视作未填写，给每个值加相同的前缀，允许“全部”和任意业务 ID 共存。 */
const PREFIX = "option:";

function renderOptions(options: readonly SelectOption[]) {
  const result: ReactNode[] = [];
  let group: ReactNode[] = [];
  for (const [index, option] of options.entries()) {
    const item = (
      <SelectItem
        key={option.value}
        value={PREFIX + option.value}
        disabled={option.disabled}
        label={typeof option.label === "string" ? option.label : undefined}
      >
        {option.icon}
        <span className="min-w-0 truncate">{option.label}</span>
      </SelectItem>
    );
    if (!option.group) {
      result.push(item);
      continue;
    }
    group.push(item);
    if (option.group !== options[index + 1]?.group) {
      result.push(
        <SelectGroup key={`group-${index}`}>
          <SelectLabel>{option.group}</SelectLabel>
          {group}
        </SelectGroup>,
      );
      group = [];
    }
  }
  return result;
}

/** 前后台共用的单选控件。触发器负责布局，选项在 Portal 里渲染，避开节点缩放和滚动裁切。 */
export function OptionSelect({
  value,
  onValueChange,
  options,
  placeholder,
  size,
  side,
  id,
  disabled,
  invalid,
  className,
  contentClassName,
  title,
  "aria-label": ariaLabel,
  "aria-describedby": description,
}: OptionSelectProps) {
  const selected = options.find((item) => item.value === value);
  return (
    <Select
      value={selected ? PREFIX + value : null}
      disabled={disabled}
      onValueChange={(next) => {
        if (typeof next === "string") onValueChange(next.slice(PREFIX.length));
      }}
    >
      <SelectTrigger
        data-slot="option-select"
        id={id}
        size={size}
        title={title ?? (typeof selected?.label === "string" ? selected.label : undefined)}
        aria-label={ariaLabel}
        aria-describedby={description}
        aria-invalid={invalid || undefined}
        className={cn(
          "bg-chrome-hover border-chrome-border hover:bg-chrome focus-visible:ring-node-ring/50 w-full min-w-0 rounded-full",
          className,
        )}
      >
        {selected?.icon}
        <SelectValue placeholder={placeholder}>
          <span className="min-w-0 truncate">{selected?.label ?? placeholder}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        side={side}
        align="start"
        alignItemWithTrigger={false}
        sideOffset={6}
        collisionAvoidance={{ side: "flip", align: "shift" }}
        className={cn(
          "bg-chrome ring-chrome-border max-h-[min(20rem,var(--available-height))] max-w-[min(32rem,calc(100vw-1.5rem))] rounded-2xl p-1 shadow-xl backdrop-blur-xl",
          contentClassName,
        )}
      >
        {renderOptions(options)}
      </SelectContent>
    </Select>
  );
}
