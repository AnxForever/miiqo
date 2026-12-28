import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Input } from "@/components/ui/input";
import {
  effectiveValue,
  paramDisplayLabel,
  paramDisplayValue,
  type ParamEntry,
} from "@/utils/tasks/capabilities";
import { ParamChoices } from "./param-choices";

const RATIO_RE = /^(\d+):(\d+)$/;
const isRatioParam = (field: ParamEntry) =>
  field.type === "enum" &&
  (field.options ?? []).every(
    (option) => RATIO_RE.test(String(option)) || /^auto$/i.test(String(option)),
  );

/** 数字参数（如时长）：滑块 + 数字输入框 + 单位，滑块下标注最短 / 最长 */
function NumberControl({
  field,
  value,
  disabled,
  errorId,
  onChange,
}: {
  field: ParamEntry;
  value: unknown;
  disabled?: boolean;
  errorId?: string;
  onChange: (value: unknown) => void;
}) {
  const { t } = useTranslation("generation");
  /** 清空输入时先留出下一位数字的位置，失焦才在输入框里显示默认值。 */
  const [editingEmpty, setEditingEmpty] = useState(false);
  const min = field.min ?? 0;
  const max = field.max ?? min;
  const n = typeof value === "number" ? value : Number(value);
  const current = Number.isFinite(n) ? n : min;
  const sliderValue = Math.min(Math.max(current, min), max);
  const unit = field.unit === "秒" ? t("parameterPanel.secondUnit") : field.unit;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <input
          type="range"
          aria-invalid={!!errorId}
          aria-describedby={errorId}
          aria-valuetext={paramDisplayValue(field, sliderValue)}
          aria-label={paramDisplayLabel(field)}
          min={min}
          max={max}
          step={field.step ?? 1}
          value={sliderValue}
          disabled={disabled}
          className="nodrag accent-foreground focus-visible:outline-node-ring h-8 min-w-0 flex-1 cursor-pointer rounded-lg focus-visible:outline-2 disabled:opacity-50"
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <Input
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={field.step ?? 1}
          disabled={disabled}
          aria-invalid={!!errorId}
          aria-describedby={errorId}
          aria-label={t("parameterPanel.numericValue", { label: paramDisplayLabel(field) })}
          className="h-9 w-[4.75rem] rounded-xl px-2 text-center text-base tabular-nums sm:text-sm"
          value={editingEmpty || value === undefined || value === null ? "" : String(value)}
          onBlur={() => setEditingEmpty(false)}
          onChange={(event) => {
            const raw = event.target.value;
            setEditingEmpty(raw === "");
            onChange(raw === "" ? undefined : Number(raw));
          }}
        />
        {unit && <span className="text-muted-foreground text-xs">{unit}</span>}
      </div>
      <div className="text-muted-foreground flex justify-between text-[10px]">
        <span>{t("parameterPanel.min", { value: paramDisplayValue(field, min) })}</span>
        <span>{t("parameterPanel.max", { value: paramDisplayValue(field, max) })}</span>
      </div>
    </div>
  );
}

/** 一个生成参数的标题和控件；开拍设置的资产图片参数也用它，和画布节点的参数面板长得一样 */
export function ParamRow({
  field,
  params,
  error,
  disabled,
  onChange,
}: {
  field: ParamEntry;
  params: Record<string, unknown>;
  error?: string;
  disabled?: boolean;
  onChange: (name: string, value: unknown) => void;
}) {
  const { t } = useTranslation("generation");
  const label = paramDisplayLabel(field);
  const value = effectiveValue(field, params, field.name);
  const id = useId();
  const errorId = error ? id : undefined;
  const set = (next: unknown) => onChange(field.name, next);
  let control;
  if (field.type === "number") {
    control = (
      <NumberControl
        field={field}
        value={value}
        disabled={disabled}
        errorId={errorId}
        onChange={set}
      />
    );
  } else if (field.type === "boolean") {
    control = (
      <ParamChoices
        label={label}
        options={[
          { value: true, text: t("parameterPanel.on") },
          { value: false, text: t("parameterPanel.off") },
        ]}
        value={value === true}
        errorId={errorId}
        disabled={disabled}
        onChange={set}
      />
    );
  } else {
    const ratios = isRatioParam(field);
    control = (
      <ParamChoices
        label={label}
        options={(field.options ?? []).map((option) => ({
          value: option,
          text: paramDisplayValue(field, option),
          ratio: ratios ? String(option) : undefined,
        }))}
        value={value}
        disabled={disabled}
        errorId={errorId}
        onChange={set}
      />
    );
  }
  return (
    <div
      className="flex min-w-0 flex-col gap-1.5"
      data-slot="generation-param"
      data-param={field.name}
    >
      <span className="text-foreground/80 text-xs font-medium wrap-anywhere">{label}</span>
      {control}
      {error && (
        <p id={errorId} role="alert" className="text-destructive text-xs wrap-anywhere">
          {error}
        </p>
      )}
    </div>
  );
}
