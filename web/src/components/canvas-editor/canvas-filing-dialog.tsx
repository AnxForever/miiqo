import i18n from "i18next";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { getAsset } from "@/api/asset";
import type { AssetDto } from "@/api/asset/type";
import { FILING_BATCH_LIMIT, type FilingBatch } from "@/api/virtual-human/filing-batch";
import { FilingBatchDialog } from "@/components/virtual-human/filing-batch-dialog";
import type { useVirtualHumans } from "@/hooks/use-virtual-humans";

export type CanvasFilingRequest = {
  ids: string[];
  channel?: string;
  modelKey?: string;
  skipped?: string[];
  /** 提交后留在结果页，查看进度由用户主动触发。 */
  keepResultOpen?: boolean;
  onAccepted?: (batch: FilingBatch) => void;
};

/** 打开画布选图后复用真人库的预检、提交和备案记录。 */
export function CanvasFilingDialog({
  request,
  onClose,
  onAccepted,
  onDone,
  humans,
}: {
  request: CanvasFilingRequest | null;
  onClose: () => void;
  /** 有图片真正入队 */
  onAccepted: (batch: FilingBatch) => void;
  /** 结果页点「查看备案进度」，批次里可能没有任何图片入队 */
  onDone: (batch: FilingBatch) => void;
  humans: ReturnType<typeof useVirtualHumans>;
}) {
  const [loaded, setLoaded] = useState<{
    request: NonNullable<typeof request>;
    assets: AssetDto[];
    skipped: string[];
  }>();

  useEffect(() => {
    if (!request) return;
    let active = true;
    const ids = [...new Set(request.ids)];
    if (ids.length > FILING_BATCH_LIMIT) {
      toast.info(i18n.t("editor:filing.tooMany", { count: FILING_BATCH_LIMIT }));
      onClose();
      return;
    }
    void Promise.allSettled(ids.map(getAsset)).then((items) => {
      if (!active) return;
      const assets = items.flatMap((item) =>
        item.status === "fulfilled" && item.value.kind === "image" ? [item.value] : [],
      );
      if (assets.length === 0) {
        toast.info(i18n.t("editor:filing.noImagesToSubmit"));
        onClose();
        return;
      }
      const skipped = [
        ...(request.skipped ?? []),
        ...ids
          .filter((id) => !assets.some((asset) => asset.id === id))
          .map((id) => i18n.t("editor:filing.readFailed", { id })),
      ];
      setLoaded({ request, assets, skipped });
    });
    return () => {
      active = false;
    };
  }, [onClose, request]);

  const channels = request?.channel
    ? humans.filingChannels.filter((channel) => channel.key === request.channel)
    : humans.filingChannels;
  const show = request && loaded?.request === request && !humans.loading && !humans.error;
  useEffect(() => {
    if (request && !humans.loading && (humans.error || channels.length === 0)) {
      toast.info(i18n.t("editor:filing.channelMissing"));
      onClose();
    }
  }, [request, humans.loading, humans.error, channels.length, onClose]);

  return (
    <FilingBatchDialog
      assets={show && channels.length > 0 ? loaded.assets : null}
      channels={channels}
      humans={humans.humans ?? []}
      modelKey={request?.modelKey}
      skippedLabels={show ? loaded.skipped : undefined}
      onClose={onClose}
      onAccepted={onAccepted}
      onDone={onDone}
    />
  );
}
