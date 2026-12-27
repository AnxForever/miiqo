import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Clock3, ChevronDown, Check } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ParamOption } from "@/api/model/type";
import type { GenerateKind } from "@/api/conversation/type";
import { parseRatio, type DraftSettings } from "./options";

function Shape({ value }: { value: string }) {
  const ratio = parseRatio(value);
  if (!ratio) return null;
  return (
    <i
      aria-hidden
      className="mq-shape"
      style={{ width: Math.min(20, 20 * ratio), height: Math.min(20, 20 / ratio) }}
    />
  );
}

function Choice({
  kind,
  value,
  options,
  onChange,
  disabled,
}: {
  kind: "duration" | "ratio";
  value: unknown;
  options: ParamOption[];
  onChange: (v: ParamOption) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation("home");
  const [open, setOpen] = useState(false);
  if (!options.length) return null;
  const duration = kind === "duration";
  const current = String(value ?? options[0]);
  const label = (v: string) => (duration ? t("miiqo.seconds", { n: v }) : v);
  const title = duration ? t("miiqo.duration") : t("miiqo.format");
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        type="button"
        disabled={disabled}
        className="mq-param"
        title={title}
        aria-label={title + " " + label(current)}
      >
        {duration ? <Clock3 /> : <Shape value={current} />}
        {label(current)}
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="center"
        sideOffset={7}
        className="max-h-[min(292px,var(--available-height))] w-fit overflow-y-auto rounded-2xl p-1.5"
      >
        <DropdownMenuRadioGroup
          value={current}
          className={
            options.some((v) => String(v).length > 7)
              ? "grid grid-cols-2 gap-1"
              : "grid grid-cols-3 gap-1"
          }
          onValueChange={(v) => {
            const choice = options.find((option) => String(option) === v);
            if (choice !== undefined) onChange(choice);
            setOpen(false);
          }}
        >
          {options.map((v) => (
            <DropdownMenuRadioItem
              key={v}
              value={String(v)}
              className="relative flex min-h-11 min-w-17 flex-col items-center justify-center gap-1 rounded-xl p-2 text-sm data-checked:bg-primary data-checked:text-primary-foreground [&>span]:hidden"
            >
              {duration ? null : (
                <div className="grid h-6 place-items-center">
                  <Shape value={String(v)} />
                </div>
              )}
              {label(String(v))}
              {String(v) === current && <Check className="absolute top-1 right-1 size-2.5" />}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** 登录前只选画幅和时长，登录后由模型自己的参数面板接管。 */
export function QuickParams({
  mode,
  settings,
  disabled,
  change,
}: {
  mode: GenerateKind;
  settings: DraftSettings;
  disabled: boolean;
  change: (name: "aspect_ratio" | "duration", value: ParamOption) => void;
}) {
  if (mode === "audio") return null;
  return (
    <>
      <Choice
        disabled={disabled}
        kind="ratio"
        options={["16:9", "9:16", "1:1"]}
        value={settings.ratio}
        onChange={(v) => change("aspect_ratio", v)}
      />
      {mode === "video" && (
        <Choice
          disabled={disabled}
          kind="duration"
          options={[5, 8, 10]}
          value={settings.duration}
          onChange={(v) => change("duration", v)}
        />
      )}
    </>
  );
}
