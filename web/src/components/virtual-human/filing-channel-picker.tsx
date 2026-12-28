import i18n from "i18next";
import { useTranslation } from "react-i18next";
import type { FilingChannelOption } from "@/api/virtual-human/type";

/** 以服务端站点标识显示渠道，保留自定义渠道键以区分同站点账号。 */
export function filingChannelLabel(site: string, key: string) {
  const name =
    site === "cn-beijing"
      ? i18n.t("editor:filing.ark")
      : site === "ap-southeast-1"
        ? "BytePlus"
        : "";
  return name ? `${name} · ${key}` : key;
}

/** 后台切换渠道后剔除失效的选择，单渠道沿用页面上展示的目标。 */
export function currentFilingChannels(channels: FilingChannelOption[], picked: string[]) {
  const available = channels.map((channel) => channel.key);
  return available.length === 1 ? available : picked.filter((key) => available.includes(key));
}

/** 在选图和批量预检中使用同一组渠道选项。 */
export function FilingChannelPicker({
  channels,
  selected,
  disabled,
  onChange,
}: {
  channels: FilingChannelOption[];
  selected: string[];
  disabled: boolean;
  onChange: (channels: string[]) => void;
}) {
  const { t } = useTranslation("editor");
  if (channels.length === 0) return null;
  if (channels.length === 1)
    return (
      <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
        {t("filing.channel")}
        <span className="bg-chrome-hover text-foreground rounded-lg px-2 py-1.5 wrap-anywhere">
          {filingChannelLabel(channels[0]!.site, channels[0]!.key)}
        </span>
      </p>
    );
  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-wrap gap-2 text-sm">
      <legend className="text-muted-foreground mb-2 text-xs">{t("filing.channel")}</legend>
      {channels.map(({ key, site }) => (
        <label
          key={key}
          className="ring-chrome-border has-checked:bg-beam/10 has-checked:ring-beam/50 flex min-h-10 min-w-0 cursor-pointer items-center gap-2 rounded-xl px-3 ring-1 has-disabled:cursor-default has-disabled:opacity-70"
        >
          <input
            type="checkbox"
            className="accent-foreground size-4 shrink-0"
            checked={selected.includes(key)}
            onChange={(event) =>
              onChange(
                event.target.checked ? [...selected, key] : selected.filter((id) => id !== key),
              )
            }
          />
          <span className="wrap-anywhere">{filingChannelLabel(site, key)}</span>
        </label>
      ))}
      {!selected.length && (
        <p role="alert" className="text-destructive w-full text-xs">
          {t("filing.noChannels")}
        </p>
      )}
    </fieldset>
  );
}
