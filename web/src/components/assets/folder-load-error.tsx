import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

/** 目录与素材分开请求。目录读取失败时单独重试，已显示的素材仍可使用。 */
export function FolderLoadError({ retry }: { retry: () => void }) {
  const { t } = useTranslation("editor");
  return (
    <div
      role="alert"
      className="bg-chrome-hover flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm"
    >
      {t("assetsUi.folderFailed")}
      <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={retry}>
        {t("assetsUi.retry")}
      </Button>
    </div>
  );
}
