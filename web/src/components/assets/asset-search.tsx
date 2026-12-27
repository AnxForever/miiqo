import { Search, X } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

/**
 * 资产页工具条里的搜索框（胶囊）：Esc 清空。
 * @param value 输入框的值
 * @param onChange 输入变化
 * @param placeholder 占位提示，同时作为读屏名字
 */
export function AssetSearch({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  const { t } = useTranslation("home");
  const field = useRef<HTMLInputElement>(null);
  return (
    <div
      data-slot="asset-search"
      className="bg-chrome-hover ring-chrome-border text-muted-foreground focus-within:ring-ring flex h-9 w-36 min-w-0 items-center gap-1.5 rounded-full pl-3.5 pr-1.5 ring-1 transition-shadow md:w-56"
    >
      <Search className="size-4 shrink-0" />
      <input
        ref={field}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing || !value) return;
          event.preventDefault();
          event.stopPropagation();
          onChange("");
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="text-foreground min-w-0 flex-1 bg-transparent outline-none max-sm:text-base"
      />
      {value && (
        <button
          type="button"
          aria-label={t("works.clearSearch")}
          className="grid size-7 shrink-0 place-items-center rounded-full hover:bg-chrome-hover hover:text-foreground focus-visible:ring-ring/60 focus-visible:ring-2 outline-none"
          onClick={() => {
            onChange("");
            field.current?.focus();
          }}
        >
          <X size={15} aria-hidden />
        </button>
      )}
    </div>
  );
}
