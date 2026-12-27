import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Clock3, Layers, Scan } from "lucide-react";
import type { ModelInfo, ParamOption } from "@/api/model/type";
import { ParamRow } from "@/components/canvas/video-param-panel";
import { ParamsPopover } from "@/components/home/composer-params";
import { RatioIcon } from "@/components/ratio-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ComposerRef } from "@/utils/conversation/submission";
import {
  effectiveValue,
  openParams,
  paramDisplayValue,
  type ParamEntry,
} from "@/utils/tasks/capabilities";
import { getParamChoices, imageSizes } from "./options";

/** 数量与时长保留配置的数值类型。 */
function Choice({
  model,
  field,
  params,
  onChange,
  disabled,
}: Omit<QuickProps, "refs"> & { field: ParamEntry }) {
  const { t } = useTranslation("home");
  const [open, setOpen] = useState(false);
  const options = getParamChoices(field);
  const value = effectiveValue(field, params, field.name);
  const duration = field.name === "duration";
  const label = duration ? t("miiqo.duration") : t("generation:parameterPanel.labels.count");
  const display = (v: unknown) => {
    if (v === null || v === undefined) return label;
    if (duration) return t("miiqo.seconds", { n: String(v) });
    return model.kind === "image"
      ? t("miiqo.imageCount", { count: Number(v) })
      : paramDisplayValue(field, v);
  };
  const Icon = duration ? Clock3 : Layers;
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        type="button"
        disabled={disabled}
        className="mq-param"
        data-control={duration ? "duration" : "count"}
        title={label}
        aria-label={label + " " + display(value)}
      >
        <Icon />
        {display(value)}
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        collisionAvoidance={{ side: "flip", align: "shift" }}
        align="center"
        sideOffset={8}
        className="mq-options w-60 max-h-[min(300px,var(--available-height))] overflow-y-auto rounded-2xl p-2"
      >
        <div className="text-muted-foreground px-1 pb-2 text-xs">{label}</div>
        <DropdownMenuRadioGroup
          className="grid grid-cols-[repeat(auto-fit,minmax(64px,1fr))] gap-1"
          value={String(value)}
          onValueChange={(next) => {
            const choice = options.find((v) => String(v) === next);
            if (choice !== undefined) onChange(field.name, choice);
            setOpen(false);
          }}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem
              key={option}
              value={String(option)}
              className="data-checked:bg-primary data-checked:text-primary-foreground data-checked:focus:bg-primary data-checked:focus:text-primary-foreground focus-visible:ring-ring min-h-10 min-w-16 justify-center rounded-lg p-2 text-[13px] tabular-nums focus-visible:ring-2 [&>span]:hidden"
            >
              {display(option)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type QuickProps = {
  model: ModelInfo;
  params: Record<string, unknown>;
  refs: ComposerRef[];
  onChange: (name: string, value: unknown) => void;
  disabled: boolean;
};

/** 选比例时优先沿用同档分辨率，只有一种尺寸时显示该档和实际像素。 */
function PixelChoices({
  sizes,
  selected,
  pick,
}: {
  sizes: ReturnType<typeof imageSizes>;
  selected: ReturnType<typeof imageSizes>[number] | undefined;
  pick: (value: ParamOption) => void;
}) {
  const { t } = useTranslation("home");
  const ratios = [...new Set(sizes.map((size) => size.ratio))];
  const matching = sizes.filter((size) => size.ratio === selected?.ratio);
  const resolution = t("generation:parameterPanel.labels.resolution");
  return (
    <>
      <div className="text-muted-foreground text-xs">{t("miiqo.format")}</div>
      <div
        role="group"
        aria-label={t("miiqo.format")}
        className="grid grid-cols-[repeat(auto-fit,minmax(48px,1fr))] gap-1"
      >
        {ratios.map((ratio) => {
          const candidates = sizes.filter((size) => size.ratio === ratio);
          const next =
            candidates.find((size) => size.resolution === selected?.resolution) ?? candidates[0];
          return (
            <button
              type="button"
              key={ratio}
              aria-pressed={selected?.ratio === ratio}
              title={next.pixels}
              className="mq-option flex-col"
              onClick={() => pick(next.value)}
            >
              <RatioIcon ratio={ratio} />
              {ratio}
            </button>
          );
        })}
      </div>
      {selected && (
        <>
          <div className="text-muted-foreground mt-1 flex justify-between text-xs">
            <span>{resolution}</span>
            <span className="tabular-nums" aria-live="polite">
              {selected.pixels}
            </span>
          </div>
          <div role="group" aria-label={resolution} className="flex flex-wrap gap-1">
            {matching.map((size) => (
              <button
                type="button"
                key={size.value}
                title={size.pixels}
                className="mq-option flex-1"
                aria-pressed={size.value === selected.value}
                onClick={() => pick(size.value)}
              >
                {size.resolution}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** 独立的比例、清晰度可直接复用参数面板。像素枚举须原样回传给服务端。 */
function Format({
  fields,
  params,
  onChange,
  disabled,
}: Pick<QuickProps, "params" | "onChange" | "disabled"> & { fields: ParamEntry[] }) {
  const { t } = useTranslation("home");
  const size = fields.find((field) => field.name === "size");
  const sizes = size ? imageSizes(getParamChoices(size)) : [];
  const selected = size
    ? sizes.find((item) => item.value === effectiveValue(size, params, size.name))
    : undefined;
  const aspect = fields.find((field) => field.name === "aspect_ratio" || field.name === "ratio");
  const ratio =
    selected?.ratio ?? (aspect ? String(effectiveValue(aspect, params, aspect.name) ?? "") : "");
  const values = fields
    .map((field) => {
      if (field === size && selected) return selected.ratio + " · " + selected.resolution;
      return paramDisplayValue(field, effectiveValue(field, params, field.name));
    })
    .filter(Boolean);
  const title = t("miiqo.formatSettings");
  const summary = values.join(" · ") || title;
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        disabled={disabled}
        className="mq-param"
        data-control="format"
        title={selected?.pixels ?? title}
        aria-label={title + " " + summary}
      >
        {ratio ? <RatioIcon ratio={ratio} /> : <Scan />}
        <span className="truncate">{summary}</span>
        <ChevronDown />
      </PopoverTrigger>
      <PopoverContent
        aria-label={title}
        collisionAvoidance={{ side: "flip", align: "shift" }}
        align="center"
        sideOffset={8}
        className="mq-options max-h-(--available-height) w-80 gap-2 overflow-auto p-3.5"
      >
        {sizes.length > 0 && (
          <PixelChoices
            sizes={sizes}
            selected={selected}
            pick={(value) => onChange("size", value)}
          />
        )}
        {fields.map((field) =>
          field === size && sizes.length > 0 ? null : (
            <ParamRow
              key={field.name}
              field={field === aspect ? { ...field, label: t("miiqo.format") } : field}
              params={params}
              disabled={disabled}
              onChange={onChange}
            />
          ),
        )}
      </PopoverContent>
    </Popover>
  );
}

export function QuickParams(props: QuickProps) {
  const { model, params, refs, onChange, disabled } = props;
  const caps = model.capabilities;
  const fields = openParams(caps);
  const count = fields.find((field) => field.fanout && getParamChoices(field).length > 0);
  const duration = fields.find(
    (field) => field.name === "duration" && getParamChoices(field).length > 0,
  );
  const formats = fields.filter(
    (field) =>
      ["aspect_ratio", "ratio", "resolution", "size"].includes(field.name) && field !== count,
  );
  const remaining = fields.filter(
    (field) => field !== count && field !== duration && !formats.includes(field),
  );
  const more = {
    ...model,
    capabilities: {
      ...caps,
      params: Object.fromEntries(remaining.map((field) => [field.name, field])),
    },
  };
  return (
    <div className="mq-params empty:hidden">
      {count && <Choice {...props} field={count} />}
      {duration && <Choice {...props} field={duration} />}
      {formats.length > 0 && (
        <Format fields={formats} params={params} disabled={disabled} onChange={onChange} />
      )}
      <ParamsPopover
        compact
        model={more}
        params={params}
        refs={refs}
        disabled={disabled}
        onChange={onChange}
      />
    </div>
  );
}
