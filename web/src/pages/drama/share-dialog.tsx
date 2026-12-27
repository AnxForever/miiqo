import { useEffect, useId, useRef, useState } from "react";
import { moveChoice } from "@/lib/choice-keys";
import { useMediaQuery } from "@/hooks/use-media-query";
import { validateEmail } from "@/utils/auth/register-rules";
import { avatarColor } from "@/utils/profile/profile-rules";
import wave from "@/assets/auth/wave.webp";
import think from "@/assets/auth/think.webp";
import board from "@/assets/auth/board.webp";
import { useTranslation } from "react-i18next";
import {
  ArrowRightLeft,
  Check,
  Mail,
  Loader2,
  UsersRound,
  RotateCcw,
  Copy,
  Ellipsis,
  Eye,
  FolderPlus,
  Pencil,
  UserRoundMinus,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { dramaSharing, type SharingMode, type Viewer } from "@/api/drama/share";
import type { CanvasSharingAdapter } from "@/components/canvas-workbench/canvas-session";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/admin-ui/dialog";
import { cn } from "@/lib/utils";
import type { DialogControl } from "@/store/dialog";

const canvasDetails = {
  view: "shareDialog.viewCanvas",
  editor: "shareDialog.editorCanvas",
  copy: "shareDialog.copyCanvas",
  transfer: "shareDialog.transferCanvas",
};

const modes = [
  {
    mode: "view",
    label: "shareDialog.viewLabel",
    Icon: Eye,
    detail: "shareDialog.viewDrama",
    action: "shareDialog.viewAction",
  },
  {
    mode: "copy",
    label: "shareDialog.copyLabel",
    Icon: Copy,
    detail: "shareDialog.copyDrama",
    action: "shareDialog.copyLabel",
  },
  {
    mode: "transfer",
    label: "shareDialog.transferLabel",
    Icon: ArrowRightLeft,
    detail: "shareDialog.transferDrama",
    action: "shareDialog.transferAction",
  },
] as const;

const collaborationModes = [
  modes[0],
  {
    mode: "editor",
    label: "shareDialog.editorLabel",
    Icon: Pencil,
    detail: "",
    action: "shareDialog.editorAction",
  },
  modes[1],
  modes[2],
] as const;

/**
 * 短剧共享弹窗：仅可查看 / 发送副本 / 转移所有权，右侧列出可查看的人。
 * 用 openDialog 打开（store/dialog），关闭时播完退出动画再移除。
 */
export function DramaShareDialog({
  id,
  title,
  canvasAdapter,
  transferred,
  open,
  onClose,
  onExited,
}: {
  id: string;
  title: string;
  canvasAdapter?: CanvasSharingAdapter;
  transferred: () => void;
} & DialogControl) {
  const { t } = useTranslation("collab");
  const canvas = !!canvasAdapter;
  const collaborative = canvasAdapter?.collaborative ?? false;
  const memberAdapter = canvasAdapter?.members;
  const api = memberAdapter ?? dramaSharing;
  const options = collaborative ? collaborationModes : modes;
  const [mode, setMode] = useState<SharingMode | "editor">("view");
  const [email, setEmail] = useState("");
  const [transfer, setTransfer] =
    useState<Awaited<ReturnType<CanvasSharingAdapter["prepareTransfer"]>>>();
  const confirm = !!transfer;
  const [pending, setPending] = useState<string | null>(null);
  const busy = pending !== null;
  const inFlight = useRef(false);
  const [emailError, setEmailError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [failedMember, setFailedMember] = useState<string | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const wide = useMediaQuery("(min-width: 640px)");
  const listOnly = !wide && showMembers && !confirm;
  const emailInput = useRef<HTMLInputElement>(null);
  const review = useRef<HTMLDivElement>(null);
  const key = useId();
  useEffect(() => {
    if (confirm) review.current?.focus();
  }, [confirm]);
  const [members, setMembers] = useState<Viewer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    void api.members(id).then(
      (items) => {
        if (active) {
          setMembers(items);
          setFailed(false);
        }
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [api, id, reload]);
  const submit = async () => {
    if (inFlight.current || listOnly) return;
    const address = email.trim();
    const invalid = validateEmail(address);
    if (invalid) {
      setEmailError(invalid);
      emailInput.current?.focus();
      return;
    }
    inFlight.current = true;
    setPending("submit");
    setSubmitError("");
    try {
      const invite = mode === "view" || mode === "editor";
      if (mode === "transfer") {
        if (!transfer) {
          setTransfer(
            canvasAdapter
              ? await canvasAdapter.prepareTransfer(address)
              : { confirm: () => dramaSharing.submit(id, "transfer", address) },
          );
          return;
        }
        await transfer.confirm();
      } else if (canvasAdapter) {
        await canvasAdapter.submit(mode, address);
      } else if (mode !== "editor") {
        await dramaSharing.submit(id, mode, address);
      } else {
        return;
      }
      toast.success(
        mode === "editor"
          ? t("shareDialog.editorGranted")
          : mode === "view"
            ? t("shareDialog.viewerGranted")
            : mode === "copy"
              ? t("shareDialog.copySent")
              : t("shareDialog.ownershipTransferred"),
        canvas && !invite ? { description: t("shareDialog.personalCanvas") } : undefined,
      );
      if (mode === "transfer") transferred();
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof Error && error.message ? error.message : t("shareDialog.failed"),
      );
      setTransfer(undefined);
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  };
  /** 成员更新统一防重复，只有写入成功才更新本地权限。失败提示留在对应的成员行。 */
  const updateMember = async (
    item: Viewer,
    save: () => Promise<unknown>,
    patch: Partial<Viewer> | null,
    message: string,
  ) => {
    if (inFlight.current || confirm) return;
    inFlight.current = true;
    setPending("member:" + item.id);
    setFailedMember(null);
    try {
      await save();
      setMembers(
        (items) =>
          items &&
          (patch
            ? items.map((member) => (member.id === item.id ? { ...member, ...patch } : member))
            : items.filter((member) => member.id !== item.id)),
      );
      toast.success(message);
    } catch {
      setFailedMember(item.id);
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  };
  const changeMemberRole = (item: Viewer) => {
    if (!memberAdapter) return;
    const role = item.role === "editor" ? "viewer" : "editor";
    return updateMember(
      item,
      () => memberAdapter.setRole(id, item.email, role),
      { role, canGenerate: false, canCopyToLibrary: false },
      t(role === "editor" ? "shareDialog.editorGranted" : "shareDialog.viewOnlySet"),
    );
  };
  const changeGeneration = (item: Viewer) => {
    if (!memberAdapter) return;
    const canGenerate = !item.canGenerate;
    return updateMember(
      item,
      () => memberAdapter.setGeneration(id, item.id, canGenerate),
      { canGenerate },
      t(canGenerate ? "shareDialog.generationGranted" : "shareDialog.generationRevoked"),
    );
  };
  const changeLibraryPermission = (item: Viewer) => {
    if (!memberAdapter) return;
    const canCopyToLibrary = !item.canCopyToLibrary;
    return updateMember(
      item,
      () => memberAdapter.setLibrary(id, item.id, canCopyToLibrary),
      { canCopyToLibrary },
      t(canCopyToLibrary ? "shareDialog.libraryGranted" : "shareDialog.libraryRevoked"),
    );
  };
  const remove = (item: Viewer) =>
    updateMember(
      item,
      () => api.remove(id, item.id),
      null,
      t(collaborative ? "shareDialog.accessRevoked" : "shareDialog.viewRevoked"),
    );
  const selectedOption = options.find((item) => item.mode === mode);
  const art = confirm || mode === "transfer" ? think : mode === "copy" ? board : wave;
  const memberTitle = t(
    collaborative
      ? "shareDialog.collaborators"
      : canvas
        ? "shareDialog.canvasViewers"
        : "shareDialog.dramaViewers",
  );
  const transferImpact = members
    ? t(collaborative ? "shareDialog.memberImpact" : "shareDialog.viewerImpact", {
        count: members.length,
      })
    : t(collaborative ? "shareDialog.allMemberImpact" : "shareDialog.allViewerImpact");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !inFlight.current) onClose();
      }}
      onOpenChangeComplete={(next) => !next && onExited()}
    >
      <DialogContent
        surface="glass"
        className="flex max-h-[min(92dvh,670px)] max-sm:h-[min(92dvh,640px)] flex-col gap-0 overflow-hidden rounded-[26px] p-0 [corner-shape:squircle] sm:max-w-4xl"
      >
        <DialogHeader className="relative shrink-0 gap-1 bg-linear-to-r from-orange-300/15 to-transparent py-4 pr-11 pl-19 sm:py-5 sm:pl-23">
          <img
            key={art}
            src={art}
            alt=""
            draggable={false}
            width={62}
            height={62}
            className="absolute top-1/2 left-3 size-14 -translate-y-1/2 object-contain motion-safe:animate-in motion-safe:zoom-in-90 sm:left-4 sm:size-16"
          />
          <DialogTitle
            className="truncate text-base font-semibold tracking-tight sm:text-xl"
            title={title}
          >
            {confirm ? t("shareDialog.transferConfirmTitle") : t("shareDialog.title", { title })}
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed sm:text-sm">
            {confirm
              ? t("shareDialog.confirmHint")
              : t(canvas ? "shareDialog.canvasDescription" : "shareDialog.dramaDescription")}
          </DialogDescription>
        </DialogHeader>
        {!wide && !confirm && (
          <div
            className="mx-4 my-2 flex shrink-0 gap-1 rounded-full bg-chrome-hover p-1"
            role="tablist"
            aria-label={t("shareDialog.shareMode")}
            onKeyDown={moveChoice}
          >
            {[false, true].map((list) => (
              <button
                key={String(list)}
                type="button"
                role="tab"
                id={key + (list ? "-people" : "-invite")}
                aria-selected={showMembers === list}
                aria-controls={key + (list ? "-list" : "-form")}
                tabIndex={showMembers === list ? 0 : -1}
                className={cn(
                  "inline-flex min-h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  showMembers === list
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground",
                )}
                disabled={busy}
                onClick={() => setShowMembers(list)}
              >
                {list ? <UsersRound className="size-4" /> : <Mail className="size-4" />}
                {list ? t("shareDialog.people") : t("shareDialog.invite")}
                {list && members && <span className="tabular-nums">{members.length}</span>}
              </button>
            ))}
          </div>
        )}
        <form
          className="flex min-h-0 flex-1 flex-col"
          noValidate
          aria-busy={busy}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              (event.repeat || event.nativeEvent.isComposing || event.keyCode === 229)
            )
              event.preventDefault();
          }}
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="border-chrome-border grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] overflow-x-hidden overflow-y-auto overscroll-contain border-y [scrollbar-width:thin] sm:grid-cols-[minmax(0,1fr)_minmax(0,35%)]">
            <div
              id={key + "-form"}
              role={!wide && !confirm ? "tabpanel" : undefined}
              aria-labelledby={!wide && !confirm ? key + "-invite" : undefined}
              hidden={listOnly}
              className="min-w-0 p-4 sm:p-6"
            >
              {confirm ? (
                <div
                  ref={review}
                  tabIndex={-1}
                  className="bg-destructive/5 ring-destructive/20 flex items-start gap-3 rounded-2xl p-4 ring-1 outline-none [corner-shape:squircle]"
                >
                  <ArrowRightLeft className="text-destructive size-5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-muted-foreground text-xs">{t("shareDialog.recipient")}</p>
                    <p dir="ltr" className="my-1 text-base font-semibold wrap-anywhere">
                      {email.trim()}
                    </p>
                    <p className="mb-2 text-sm leading-relaxed wrap-anywhere">
                      {t(
                        canvas
                          ? "shareDialog.canvasTransferDescription"
                          : "shareDialog.dramaTransferDescription",
                        { title, impact: transferImpact },
                      )}
                    </p>
                    {transfer?.revision !== undefined && (
                      <p className="text-muted-foreground text-xs">
                        {t("shareDialog.syncedRevision", { revision: transfer.revision })}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <fieldset disabled={busy} className="grid min-w-0 gap-4">
                  <label className="grid gap-2">
                    <span className="text-muted-foreground text-xs">
                      {t("shareDialog.recipientEmail")}
                    </span>
                    <Input
                      type="email"
                      ref={emailInput}
                      name="recipient"
                      autoComplete="email"
                      spellCheck={false}
                      aria-invalid={!!emailError}
                      aria-describedby={emailError ? key + "-error" : undefined}
                      required
                      maxLength={128}
                      placeholder="name@example.com"
                      value={email}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        setEmailError("");
                        setSubmitError("");
                      }}
                      className="bg-chrome-hover border-chrome-border h-11 rounded-xl px-4 max-sm:text-base"
                    />
                    {emailError && (
                      <span className="text-destructive text-xs" role="alert" id={key + "-error"}>
                        {emailError}
                      </span>
                    )}
                  </label>
                  <fieldset
                    className={cn(
                      "grid min-w-0 gap-2",
                      collaborative
                        ? "grid-cols-2 max-[349px]:grid-cols-1 sm:max-md:grid-cols-1"
                        : "grid-cols-1",
                    )}
                  >
                    <legend className="text-muted-foreground mb-2 text-xs">
                      {t("shareDialog.shareMode")}
                    </legend>
                    {options.map(({ mode: value, label, detail, Icon }) => (
                      <label
                        key={value}
                        className={cn(
                          "has-focus-visible:ring-ring relative flex min-h-12 min-w-0 cursor-pointer gap-2 rounded-2xl px-3 py-3 ring-1 transition-colors [corner-shape:squircle] has-focus-visible:ring-2 max-sm:items-center sm:items-start",
                          mode === value
                            ? value === "transfer"
                              ? "bg-destructive/6 ring-destructive/55"
                              : "bg-orange-400/10 ring-orange-500/65"
                            : "ring-chrome-border hover:bg-chrome-hover",
                          collaborative &&
                            "max-sm:flex-col max-sm:justify-center max-sm:text-center",
                        )}
                      >
                        <input
                          type="radio"
                          name="mode"
                          className="sr-only"
                          checked={mode === value}
                          value={value}
                          onChange={() => {
                            setMode(value);
                            setSubmitError("");
                          }}
                        />
                        <Icon
                          className={cn(
                            "mt-0.5 size-4 shrink-0",
                            mode === value
                              ? value === "transfer"
                                ? "text-destructive"
                                : "text-orange-700 dark:text-orange-300"
                              : "text-muted-foreground",
                          )}
                          aria-hidden="true"
                        />
                        {mode === value && (
                          <Check
                            aria-hidden
                            className={cn(
                              "absolute top-3 right-2.5 size-4",
                              value === "transfer"
                                ? "text-destructive"
                                : "text-orange-700 dark:text-orange-300",
                            )}
                          />
                        )}
                        <span className="grid min-w-0 gap-1">
                          <span
                            className={cn("text-sm font-medium sm:pr-4", !collaborative && "pr-4")}
                          >
                            {t(label)}
                          </span>
                          <span className="text-muted-foreground text-xs leading-5 max-sm:sr-only">
                            {canvas ? t(canvasDetails[value]) : t(detail)}
                          </span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  {selectedOption && (
                    <p
                      aria-hidden
                      className={cn(
                        "text-[13px] leading-relaxed sm:hidden",
                        mode === "transfer" ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {canvas ? t(canvasDetails[mode]) : t(selectedOption.detail)}
                    </p>
                  )}
                </fieldset>
              )}
            </div>
            <section
              id={key + "-list"}
              role={!wide && !confirm ? "tabpanel" : undefined}
              aria-labelledby={!wide && !confirm ? key + "-people" : undefined}
              hidden={!wide && !showMembers && !confirm}
              className="border-chrome-border min-w-0 border-t p-4 sm:border-t-0 sm:border-l sm:bg-chrome-hover/30 sm:p-5"
            >
              <h3
                className={cn(
                  "mb-2 flex items-center gap-2 text-sm font-medium",
                  listOnly && "sr-only",
                )}
              >
                <UsersRound className="size-4 shrink-0" />
                {memberTitle}
                {members && (
                  <span className="bg-chrome-hover text-muted-foreground rounded-full px-2 py-0.5 text-xs tabular-nums">
                    {members.length}
                  </span>
                )}
              </h3>
              {failed ? (
                <div className="flex flex-col items-start gap-1 text-sm">
                  <p role="alert" className="text-destructive">
                    {t("shareDialog.membersFailed")}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    className="self-start rounded-full"
                    onClick={() => {
                      setFailed(false);
                      setReload((value) => value + 1);
                    }}
                  >
                    <RotateCcw />
                    {t("shareDialog.reloadMembers")}
                  </Button>
                </div>
              ) : !members ? (
                <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm">
                  <Loader2 className="size-4 motion-safe:animate-spin" />
                  {t("shareDialog.loading")}
                </p>
              ) : members.length === 0 ? (
                <p className="text-muted-foreground grid justify-items-center gap-2 py-5 text-center text-sm">
                  <img
                    src={wave}
                    alt=""
                    width={68}
                    height={68}
                    className="size-17 object-contain"
                  />
                  {collaborative ? t("shareDialog.noMembers") : t("shareDialog.noViewers")}
                </p>
              ) : (
                members.map((item) => {
                  const name = canvas
                    ? item.username?.trim() || t("shareDialog.accountUnavailable")
                    : item.email;
                  return (
                    <div
                      key={item.id}
                      className="border-chrome-border flex min-h-12 items-center gap-2.5 border-b py-2.5 last:border-b-0"
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${avatarColor(item.id)} 20%, transparent)`,
                        }}
                        className="ring-chrome-border grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold uppercase ring-1"
                      >
                        {pending === "member:" + item.id ? (
                          <Loader2 className="size-4 motion-safe:animate-spin" />
                        ) : (
                          Array.from(name)[0]
                        )}
                      </span>
                      <div className="min-w-0 flex-1 text-sm">
                        <div className="font-medium wrap-anywhere">{name}</div>
                        {failedMember === item.id && (
                          <p className="text-destructive mt-1 text-xs" role="alert">
                            {t("shareDialog.updateFailed")}
                          </p>
                        )}
                        {collaborative && (
                          <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                            {item.role === "editor"
                              ? t("shareDialog.canEdit")
                              : t("shareDialog.viewLabel")}
                            {item.role === "editor" && item.canGenerate && (
                              <span>{t("shareDialog.canGenerate")}</span>
                            )}
                            {item.role === "editor" && item.canCopyToLibrary && (
                              <span>{t("shareDialog.canSaveAssets")}</span>
                            )}
                          </div>
                        )}
                      </div>
                      {collaborative ? (
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger
                            aria-label={t("shareDialog.manageAccess", { name })}
                            disabled={busy || confirm}
                            render={
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="text-muted-foreground rounded-full"
                              />
                            }
                          >
                            <Ellipsis />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="bg-chrome ring-chrome-border w-[min(238px,calc(100vw-26px))] backdrop-blur-xl backdrop-saturate-150"
                          >
                            <DropdownMenuItem onClick={() => void changeMemberRole(item)}>
                              {item.role === "editor" ? <Eye /> : <Pencil />}
                              {item.role === "editor"
                                ? t("shareDialog.makeViewOnly")
                                : t("shareDialog.allowEdit")}
                            </DropdownMenuItem>
                            {item.role === "editor" && (
                              <>
                                <DropdownMenuItem onClick={() => void changeGeneration(item)}>
                                  <Zap />
                                  {item.canGenerate
                                    ? t("shareDialog.revokeGeneration")
                                    : t("shareDialog.allowGeneration")}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => void changeLibraryPermission(item)}
                                >
                                  <FolderPlus />
                                  {item.canCopyToLibrary
                                    ? t("shareDialog.revokeAssetSaving")
                                    : t("shareDialog.allowAssetSaving")}
                                </DropdownMenuItem>
                              </>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => void remove(item)}
                            >
                              <UserRoundMinus />
                              {t("shareDialog.removeMember")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy || confirm}
                          className="text-muted-foreground rounded-full"
                          onClick={() => void remove(item)}
                        >
                          {t("shareDialog.remove")}
                        </Button>
                      )}
                    </div>
                  );
                })
              )}
            </section>
          </div>
          {submitError && !listOnly && (
            <p
              role="alert"
              className="text-destructive max-h-18 shrink-0 overflow-y-auto px-5 pt-3 text-sm wrap-anywhere"
            >
              {submitError}
            </p>
          )}
          <div className="flex shrink-0 flex-wrap justify-end gap-2 px-4 py-3 sm:px-6 sm:py-4">
            <Button
              type="button"
              variant="ghost"
              className="h-10 rounded-full px-5 max-sm:px-3"
              disabled={busy}
              onClick={() => {
                if (!confirm) {
                  onClose();
                  return;
                }
                setTransfer(undefined);
                setShowMembers(false);
                requestAnimationFrame(() => emailInput.current?.focus());
              }}
            >
              {confirm
                ? t("shareDialog.backToReview")
                : t(listOnly ? "shareDialog.done" : "shareDialog.cancel")}
            </Button>
            {!listOnly && (
              <Button
                type="submit"
                onClick={(event) => {
                  // 快速连点核对按钮时，第二击不应落在同一位置的新确认按钮上。
                  if (confirm && event.detail > 1) event.preventDefault();
                }}
                variant={confirm ? "destructive" : "default"}
                className="h-10 rounded-full px-5 max-sm:px-3"
                disabled={busy}
              >
                {pending === "submit" && <Loader2 className="motion-safe:animate-spin" />}
                {pending === "submit"
                  ? t("shareDialog.processing")
                  : confirm
                    ? t("shareDialog.confirmTransfer")
                    : selectedOption && t(selectedOption.action)}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
