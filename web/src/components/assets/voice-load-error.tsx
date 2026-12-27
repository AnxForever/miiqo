import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyMark } from "@/components/home/empty-mark";

/** 刷新中断时可以继续使用已经加载的音色，首次读取失败则给出就地重试。 */
export function VoiceLoadError({ cached, retry }: { cached: boolean; retry: () => void }) {
  const { t } = useTranslation("editor");
  const action = (
    <Button variant="outline" size="sm" className="rounded-full" onClick={retry}>
      <RefreshCw aria-hidden />
      {t("assetsUi.retry")}
    </Button>
  );
  if (cached)
    return (
      <div
        role="alert"
        className="bg-chrome-hover mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm"
      >
        {t("assetsUi.voiceRefreshFailed")}
        {action}
      </div>
    );
  return (
    <div role="alert">
      <EmptyMark error className="min-h-56" title={t("assetsUi.voiceLoadFailed")} hint={action} />
    </div>
  );
}
