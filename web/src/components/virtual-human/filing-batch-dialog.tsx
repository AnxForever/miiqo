import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Loader2, ScanFace } from "lucide-react";
import monitor from "@/assets/auth/monitor.webp";
import jump from "@/assets/auth/jump.webp";
import look from "@/assets/auth/look.webp";
import { Logo } from "@/components/brand/logo";
import { WritingLight } from "@/components/miiqo/writing-light";
import { useDialogAction } from "@/hooks/use-dialog-action";
import { LibraryNameField } from "@/components/assets/folder-dialog";
import type { AssetDto } from "@/api/asset/type";
import { VIRTUAL_HUMAN_MAX_IMAGES, VIRTUAL_HUMAN_NAME_MAX } from "@/api/virtual-human";
import {
  previewFilingBatch,
  submitFilingBatch,
  type FilingBatch,
  type FilingBatchInput,
  type FilingBatchItem,
  type FilingBatchMode,
} from "@/api/virtual-human/filing-batch";
import type { FilingChannelOption, VirtualHumanDto } from "@/api/virtual-human/type";
import { AssetCover } from "@/components/assets/asset-card";
import { DialogSession } from "@/components/dialog-session";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/utils/requests/request";
import {
  defaultFilingName,
  filingItemReason,
  filingSubmissionItems,
} from "@/utils/virtual-human/filing-batch";
import { validateHumanName } from "@/utils/virtual-human/virtual-human";

import { currentFilingChannels, FilingChannelPicker } from "./filing-channel-picker";
import "./filing-motion.css";

type FilingBatchDialogProps = {
  assets: AssetDto[] | null;
  channels?: FilingChannelOption[];
  humans: VirtualHumanDto[];
  fixedHuman?: VirtualHumanDto;
  modelKey?: string;
  skippedLabels?: string[];
  /** 有图片入队时直接打开备案记录。 */
  openRecordsOnSubmit?: boolean;
  onClose: () => void;
  onAccepted?: (batch: FilingBatch) => void;
  onDone: (batch: FilingBatch) => void;
};

export function FilingBatchDialog(props: FilingBatchDialogProps) {
  const { assets, onClose } = props;
  const action = useDialogAction<"preview" | "submit" | "check">(onClose);
  const [shown, setShown] = useState(assets);
  if (assets && assets !== shown) setShown(assets);
  return (
    <Dialog open={assets !== null} onOpenChange={(open) => !open && action.close()}>
      <DialogContent
        variant="chrome"
        showCloseButton={!action.pending}
        className="flex max-h-[calc(100dvh-2rem)] min-w-0 flex-col gap-3 sm:max-w-xl motion-reduce:transition-none"
      >
        <DialogSession open={assets !== null}>
          {shown && <FilingBatchForm {...props} assets={shown} action={action} />}
        </DialogSession>
      </DialogContent>
    </Dialog>
  );
}

function FilingBatchForm({
  assets,
  humans,
  fixedHuman,
  modelKey,
  skippedLabels,
  openRecordsOnSubmit,
  channels = [],
  action,
  onClose,
  onAccepted,
  onDone,
}: Omit<FilingBatchDialogProps, "assets"> & {
  assets: AssetDto[];
  action: ReturnType<typeof useDialogAction<"preview" | "submit" | "check">>;
}) {
  const { t } = useTranslation("editor");
  const [pickedChannels, setSelectedChannels] = useState(() => channels.map(({ key }) => key));
  const selectedChannels = currentFilingChannels(channels, pickedChannels);
  const [mode, setMode] = useState<FilingBatchMode>(fixedHuman ? "existing" : "each");
  const [humanId, setHumanId] = useState(fixedHuman?.id ?? "");
  const [names, setNames] = useState(() =>
    assets.map((asset) => defaultFilingName(asset.fileName)),
  );
  const [name, setName] = useState(() => defaultFilingName(assets[0]?.fileName ?? null));
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set());
  const [checked, setPreview] = useState<{ target: string; rows: FilingBatchItem[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState<FilingBatchInput | null>(null);
  const busy = !!action.pending;
  const [result, setResult] = useState<FilingBatch | null>(null);
  const frozen = busy || !!unconfirmed;
  const target = JSON.stringify([
    modelKey,
    selectedChannels,
    assets.map((asset) => asset.id),
    mode,
    humanId,
  ]);
  const preview = checked && (unconfirmed || checked.target === target) ? checked.rows : null;
  const selectedCount = assets.filter((asset) => !excluded.has(asset.id)).length;
  const nameResult = validateHumanName(name);
  const selectedHuman = fixedHuman ?? humans.find((human) => human.id === humanId);
  const free =
    mode === "each"
      ? null
      : Math.max(
          0,
          VIRTUAL_HUMAN_MAX_IMAGES -
            (mode === "existing" ? (selectedHuman?.images.length ?? 0) : 0),
        );
  const canPreview =
    selectedCount > 0 &&
    (!channels.length || selectedChannels.length > 0) &&
    (mode === "each" || (mode === "new" ? nameResult.ok : Boolean(selectedHuman)));
  const ready = preview?.filter((item) => item.state === "ready").length ?? 0;
  const resetPreview = () => {
    setPreview(null);
    setUnconfirmed(null);
    setFailed(false);
  };

  const run = () => {
    if (!unconfirmed && (!canPreview || (preview && !ready))) return;
    void action.run(unconfirmed ? "check" : preview ? "submit" : "preview", async () => {
      setFailed(false);
      const input: FilingBatchInput = {
        mode,
        channels: selectedChannels,
        model_key: modelKey,
        human_id: mode === "existing" ? humanId : undefined,
        name: mode === "new" ? name.trim() : undefined,
        items: assets.map((asset, index) => ({
          asset_id: Number(asset.id),
          name: mode === "each" ? names[index]?.trim() : undefined,
          skip: excluded.has(asset.id),
        })),
      };
      try {
        if (!preview) {
          const rows = await previewFilingBatch(input);
          // 预检结果与提交项按序配对，响应缺行或顺序有误时不得错配图片。
          if (
            rows.length !== assets.length ||
            rows.some((row, index) => row.asset_id !== assets[index]?.id)
          ) {
            setFailed(true);
            return;
          }
          setPreview({ target, rows });
          return;
        }
        const request = unconfirmed ?? {
          ...input,
          items: filingSubmissionItems(input.items, preview),
          request_key: crypto.randomUUID(),
        };
        setUnconfirmed(request);
        const batch = await submitFilingBatch(request);
        setUnconfirmed(null);
        const accepted = batch.items.some((item) => item.image_id && item.state !== "skipped");
        if (accepted) onAccepted?.(batch);
        if (accepted && openRecordsOnSubmit) onDone(batch);
        else setResult(batch);
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500 &&
          error.status !== 408
        ) {
          resetPreview();
        }
        setFailed(true);
      }
    });
  };

  if (result) {
    const accepted = new Set(
      result.items
        .filter((row) => row.image_id && row.state !== "skipped")
        .map((row) => row.asset_id),
    ).size;
    const skipped = result.items.filter((row) => row.reason);
    return (
      <>
        <div className="flex items-center gap-3 pr-8" role="status">
          <Logo
            size={60}
            src={accepted ? jump : look}
            className="motion-safe:animate-in motion-safe:zoom-in-90 motion-safe:duration-200"
          />
          <div className="grid min-w-0 gap-1">
            <DialogTitle>
              {accepted ? t("filing.submittedImages", { count: accepted }) : t("filing.noQueued")}
            </DialogTitle>
            <DialogDescription>
              {t(accepted ? "filing.continue" : "filing.checkSkipped")}
            </DialogDescription>
          </div>
        </div>
        {skipped.length > 0 && (
          <ul className="divide-chrome-border max-h-56 divide-y overflow-auto text-sm">
            {skipped.map((item, index) => (
              <li key={index} className="py-2 wrap-anywhere">
                {assets.find((asset) => asset.id === item.asset_id)?.fileName ?? item.name} ·{" "}
                {filingItemReason(item.reason!)}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-2 [&_button]:rounded-full max-sm:[&_button]:h-11 max-sm:[&_button]:flex-1 max-sm:[&_button:nth-child(3)]:basis-full">
          {result.items.some((item) => item.state === "skipped") && (
            <Button
              variant="outline"
              onClick={() => {
                setResult(null);
                resetPreview();
              }}
            >
              {t("filing.adjust")}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {t("filing.done")}
          </Button>
          <Button onClick={() => onDone(result)}>{t("filing.view")}</Button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="flex items-center gap-3 pr-9">
        <Logo
          src={preview ? monitor : look}
          size={44}
          animated={busy}
          className="motion-reduce:animate-none"
        />
        <div className="grid gap-0.5">
          <DialogTitle>
            {t(assets.length === 1 ? "filing.fileOne" : "assetsUi.batchFiling")}
          </DialogTitle>
          <DialogDescription className="text-xs tabular-nums">
            {t("filing.selected", { count: selectedCount })}
            {free !== null && " · " + t("filing.space", { count: free })}
          </DialogDescription>
        </div>
      </div>
      <div className="grid min-h-0 gap-4 overflow-y-auto overscroll-contain p-1 [scrollbar-width:thin]">
        {!!skippedLabels?.length && (
          <ul className="text-muted-foreground space-y-1 text-xs">
            {skippedLabels.map((label, index) => (
              <li key={index}>
                {t("filing.skipped")} · {label}
              </li>
            ))}
          </ul>
        )}
        <FilingChannelPicker
          channels={channels}
          selected={unconfirmed?.channels ?? selectedChannels}
          disabled={frozen}
          onChange={(next) => {
            setSelectedChannels(next);
            resetPreview();
          }}
        />
        {fixedHuman ? (
          <p className="text-sm wrap-anywhere">{t("filing.joinName", { name: fixedHuman.name })}</p>
        ) : (
          <label className="text-muted-foreground grid min-w-0 gap-1.5 text-xs">
            {t("filing.dest")}
            <select
              className="border-input text-foreground bg-background h-11 w-full min-w-0 rounded-xl border px-3 text-base sm:text-sm"
              disabled={frozen}
              value={mode}
              onChange={(event) => {
                setMode(event.target.value as FilingBatchMode);
                resetPreview();
              }}
            >
              <option value="each">{t("filing.each")}</option>
              <option value="new">{t("filing.sameNew")}</option>
              <option value="existing" disabled={!humans.length}>
                {t("filing.sameExisting")}
              </option>
            </select>
          </label>
        )}
        {!fixedHuman && mode === "existing" && (
          <select
            aria-label={t("filing.existingPerson")}
            className="border-input bg-background h-11 w-full min-w-0 rounded-xl border px-3 text-base sm:text-sm"
            disabled={frozen}
            value={humanId}
            onChange={(event) => {
              setHumanId(event.target.value);
              resetPreview();
            }}
          >
            <option value="">{t("filing.personPick")}</option>
            {humans.map((human) => (
              <option key={human.id} value={human.id}>
                {human.name} ·{" "}
                {t("filing.space", {
                  count: Math.max(0, VIRTUAL_HUMAN_MAX_IMAGES - human.images.length),
                })}
              </option>
            ))}
          </select>
        )}
        {mode === "new" && (
          <LibraryNameField
            label={t("filing.person")}
            value={name}
            limit={VIRTUAL_HUMAN_NAME_MAX}
            disabled={frozen}
            error={nameResult.ok ? undefined : nameResult.message}
            onChange={(next) => {
              setName(next);
              resetPreview();
            }}
          />
        )}
        <ul className="divide-chrome-border min-w-0 divide-y">
          {assets.map((asset, index) => {
            const item = preview?.[index];
            const filename = asset.fileName || t("filing.image", { id: index + 1 });
            const value = names[index] ?? "";
            const selected = !excluded.has(asset.id);
            const duplicate =
              mode === "each" &&
              item?.state === "ready" &&
              (names.some(
                (other, position) =>
                  position !== index &&
                  other.trim() === value.trim() &&
                  !excluded.has(assets[position]!.id),
              ) ||
                humans.some((human) => human.name === value.trim()));
            return (
              <li key={asset.id} className="flex min-w-0 items-center gap-3 py-3 text-sm">
                <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2">
                  <input
                    className="accent-foreground size-4"
                    type="checkbox"
                    disabled={frozen}
                    aria-label={t("filing.include", { name: filename })}
                    checked={selected}
                    onChange={(event) => {
                      const next = new Set(excluded);
                      if (event.target.checked) next.delete(asset.id);
                      else next.add(asset.id);
                      setExcluded(next);
                      resetPreview();
                    }}
                  />
                  <span
                    data-scanning={(busy && selected) || undefined}
                    className="mq-filing-photo bg-chrome-hover relative block size-14 overflow-hidden rounded-xl"
                  >
                    <AssetCover asset={asset} />
                  </span>
                </label>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <p className="min-w-24 flex-1 truncate text-xs" title={filename}>
                      {filename}
                    </p>
                    {mode === "each" && (
                      <div className="relative min-w-32 flex-1">
                        <Input
                          aria-label={t("filing.imageName", { index: index + 1 })}
                          className="h-10 rounded-xl max-sm:text-base"
                          value={value}
                          disabled={frozen || !selected}
                          onChange={(event) => {
                            const next = event.target.value;
                            setNames((current) =>
                              current.map((entry, pos) => (pos === index ? next : entry)),
                            );
                            resetPreview();
                          }}
                        />
                        <WritingLight />
                      </div>
                    )}
                  </div>
                  {item && (
                    <p className="text-muted-foreground flex items-center gap-1 text-xs motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
                      {item.state === "ready" && (
                        <Check aria-hidden className="size-3.5 text-emerald-500" />
                      )}
                      {item.reason
                        ? filingItemReason(item.reason)
                        : t(item.state === "ready" ? "filing.ready" : "filing.skipped")}
                    </p>
                  )}
                  {duplicate && (
                    <p className="text-muted-foreground text-xs">{t("filing.duplicate")}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {unconfirmed && !busy ? (
        <p role="status" className="text-muted-foreground text-sm">
          {t("filing.unclear")}
        </p>
      ) : (
        failed && (
          <p role="alert" className="text-destructive text-sm">
            {t("filing.checkFailed")}
          </p>
        )
      )}
      <div className="border-chrome-border flex flex-wrap items-center justify-end gap-2 border-t pt-3 [&_button]:rounded-full max-sm:[&_button]:h-11">
        {preview && (
          <span
            aria-live="polite"
            className="text-muted-foreground mr-auto text-sm tabular-nums max-sm:w-full"
          >
            {t("filing.summary", { ready, skipped: assets.length - ready })}
          </span>
        )}
        <Button variant="outline" onClick={action.close} disabled={busy}>
          {t("assetsUi.cancel")}
        </Button>
        <Button
          onClick={run}
          aria-busy={busy}
          disabled={busy || (!unconfirmed && (!canPreview || (!!preview && ready === 0)))}
        >
          {busy ? (
            <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
          ) : (
            <ScanFace aria-hidden />
          )}
          {busy
            ? t(
                action.pending === "check"
                  ? "filing.confirming"
                  : action.pending === "preview"
                    ? "filing.checking"
                    : "filing.submitPending",
              )
            : unconfirmed
              ? t("filing.confirm")
              : preview
                ? t("filing.submit", { count: ready })
                : t("filing.check")}
        </Button>
      </div>
    </>
  );
}
