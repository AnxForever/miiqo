import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Check, Folder, FolderPlus, Home, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DialogClose, DialogFooter } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { FolderLoadError } from "./folder-load-error";
import { useAssetFolders } from "@/hooks/use-asset-folders";
import { moveChoice } from "@/lib/choice-keys";
import { cn } from "@/lib/utils";
import {
  ASSET_NAME_MAX,
  FOLDER_NAME_MAX,
  validateAssetName,
  validateFolderName,
} from "@/utils/assets/folder-name";
import {
  FolderDialog,
  LibraryNameField,
  useFolderAction,
  type FolderAction,
} from "./folder-dialog";

/** 文件夹选择器的参数 */
export type FolderPickerProps = {
  /** 是否打开 */
  open: boolean;
  /** 打开状态变化 */
  onOpenChange: (open: boolean) => void;
  /** 标题，如「加入资产库」「移动到」 */
  title: string;
  /** 确认按钮文案，默认「确定」 */
  confirmLabel?: string;
  /** 打开时默认选中的位置；null 是根目录 */
  initialFolderId?: string | null;
  /** 当前所在的文件夹：标「当前位置」，选它时不能确认（移动场景）；根目录用 null，不传表示没有当前位置 */
  currentFolderId?: string | null;
  /** 入库时提供默认文件名作为名称占位提示；未传则只选位置。 */
  assetName?: string;
  /** 创建成功时同步刷新弹窗外的文件夹列表，即使用户稍后取消移动。 */
  onFolderCreated?: () => void;
  /** 确认：拿到选中的位置（null 是根目录）；失败抛错，弹窗保持打开 */
  onConfirm: (folderId: string | null, name?: string) => Promise<unknown>;
};

/**
 * 文件夹选择器：根目录 + 各文件夹，可就地新建文件夹。
 * 资产页的「加入资产库…」「移动到…」用它，阶段二画布节点的「加入资产库」也复用同一个组件。
 * 每次打开都重新拉一遍文件夹（先显示旧数据），确认失败（请求层已弹提示）时保持打开。
 */
export function FolderPickerDialog(props: FolderPickerProps) {
  const { t } = useTranslation("editor");
  const action = useFolderAction(() => props.onOpenChange(false));
  return (
    <FolderDialog
      open={props.open}
      action={action}
      title={props.title}
      description={t("assetsUi.pickFolder")}
    >
      <PickerBody {...props} {...action} />
    </FolderDialog>
  );
}

/** 一行位置：单选，选中显示对勾 */
function LocationRow({
  icon,
  name,
  hint,
  selected,
  disabled,
  tabStop = selected,
  onSelect,
}: {
  icon: React.ReactNode;
  name: string;
  hint?: string;
  selected: boolean;
  disabled: boolean;
  tabStop?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={tabStop ? 0 : -1}
      disabled={disabled}
      title={name}
      onClick={onSelect}
      className={cn(
        "text-foreground flex h-11 w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors outline-none",
        "enabled:hover:bg-chrome-hover focus-visible:ring-ring/60 focus-visible:ring-2 motion-reduce:transition-none",
        selected && "bg-beam/10 font-medium",
      )}
    >
      <span
        aria-hidden
        className={cn("[&_svg]:size-4", selected ? "text-beam" : "text-muted-foreground")}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {hint && <span className="text-muted-foreground shrink-0 text-xs tabular-nums">{hint}</span>}
      {selected && <Check aria-hidden className="text-beam size-4 shrink-0" />}
    </button>
  );
}

function PickerBody({
  onOpenChange,
  confirmLabel,
  initialFolderId = null,
  currentFolderId,
  assetName,
  onConfirm,
  onFolderCreated,
  pending,
  run,
}: FolderPickerProps & FolderAction) {
  const { t } = useTranslation("editor");
  const { folders, loading, error, reload, create } = useAssetFolders();
  const [selected, setSelected] = useState<string | null>(initialFolderId);
  const [name, setName] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [failed, setFailed] = useState(false);
  const [focusNew, setFocusNew] = useState(false);
  const locations = useRef<HTMLDivElement>(null);
  const focusCreated = useRef(false);
  const enteredName = name.trim();
  const nameResult = enteredName ? validateAssetName(enteredName) : null;
  const draftResult = draft === null ? null : validateFolderName(draft);
  const missing =
    selected !== null && folders !== null && !folders.some((folder) => folder.id === selected);
  const picking = draft === null && !pending && !!folders;
  const moving = currentFolderId !== undefined;
  const canConfirm =
    picking && !missing && selected !== currentFolderId && nameResult?.ok !== false;

  // 列表可能先于创建请求的 finally 更新。等按钮可用后再将焦点交给新增项。
  useLayoutEffect(() => {
    if (!picking || !focusCreated.current) return;
    locations.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    focusCreated.current = false;
  }, [picking]);

  const select = (id: string | null) => {
    setSelected(id);
    setFailed(false);
  };

  const cancelDraft = () => {
    if (pending) return;
    setDraft(null);
    setFailed(false);
    setFocusNew(true);
  };

  const handleCreate = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!draftResult?.ok) return;
    run("create", async () => {
      setFailed(false);
      try {
        const folder = await create(draftResult.name);
        focusCreated.current = true;
        select(folder.id);
        setDraft(null);
        onFolderCreated?.();
      } catch {
        setFailed(true);
      }
    });
  };

  const handleConfirm = () => {
    if (!canConfirm) return;
    run("save", async () => {
      setFailed(false);
      try {
        await onConfirm(selected, enteredName || undefined);
        onOpenChange(false);
      } catch {
        setFailed(true);
      }
    });
  };

  return (
    <>
      {assetName !== undefined && (
        <LibraryNameField
          value={name}
          label={t("assetsUi.optionalName")}
          onEnter={handleConfirm}
          limit={ASSET_NAME_MAX}
          placeholder={assetName || t("assetsUi.defaultName")}
          disabled={!!pending}
          error={nameResult?.ok === false ? nameResult.message : undefined}
          onChange={(value) => {
            setName(value);
            if (draft === null) setFailed(false);
          }}
        />
      )}

      {loading && (
        <div aria-busy aria-label={t("assetsUi.loading")} className="grid gap-1 py-1">
          <Skeleton className="h-10 rounded-lg" />
          <Skeleton className="h-10 rounded-lg" />
        </div>
      )}
      {error && <FolderLoadError retry={reload} />}
      {missing && (
        <div role="alert" className="text-destructive text-sm">
          {t("assetsUi.folderMissing")}
        </div>
      )}
      {folders && (
        <div
          ref={locations}
          role="radiogroup"
          aria-label={t("assetsUi.destination")}
          onKeyDown={moveChoice}
          className="-mx-1 grid max-h-[min(35dvh,18rem)] grid-cols-[minmax(0,1fr)] gap-1 overflow-y-auto overscroll-contain p-1"
        >
          <LocationRow
            icon={<Home />}
            name={t("assetsUi.root")}
            hint={currentFolderId === null ? t("assetsUi.location") : undefined}
            selected={selected === null}
            tabStop={missing || selected === null}
            disabled={!picking}
            onSelect={() => select(null)}
          />
          {folders.map((folder) => (
            <LocationRow
              key={folder.id}
              icon={<Folder />}
              name={folder.name}
              hint={
                folder.id === currentFolderId
                  ? t("assetsUi.location")
                  : t("assetsUi.items", { count: folder.itemCount })
              }
              selected={selected === folder.id}
              disabled={!picking}
              onSelect={() => select(folder.id)}
            />
          ))}
        </div>
      )}

      {draft === null ? (
        <Button
          type="button"
          variant="ghost"
          className="text-muted-foreground justify-start rounded-xl max-sm:h-11"
          autoFocus={focusNew}
          disabled={!picking}
          onClick={() => {
            setFailed(false);
            setTouched(false);
            setFocusNew(false);
            setDraft("");
          }}
        >
          <FolderPlus aria-hidden />
          {t("assetsUi.newFolder")}
        </Button>
      ) : (
        <form
          onSubmit={handleCreate}
          className="grid min-w-0 gap-2"
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            cancelDraft();
          }}
        >
          <LibraryNameField
            autoFocus
            disabled={!!pending}
            value={draft}
            label={t("assetsUi.newFolderName")}
            placeholder={t("assetsUi.exampleFolder")}
            limit={FOLDER_NAME_MAX}
            error={
              draftResult?.ok === false && (touched || draft.trim())
                ? draftResult.message
                : undefined
            }
            onChange={(value) => {
              setFailed(false);
              setDraft(value);
            }}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={!!pending}
              aria-label={t("assetsUi.discardFolder")}
              onClick={cancelDraft}
            >
              <X aria-hidden />
            </Button>
            <Button
              type="submit"
              variant="outline"
              disabled={!!pending}
              aria-busy={pending === "create"}
            >
              {pending === "create" && (
                <Loader2 aria-hidden className="animate-spin motion-reduce:animate-none" />
              )}
              {t(pending === "create" ? "assetsUi.creating" : "assetsUi.create")}
            </Button>
          </div>
        </form>
      )}
      {failed && (
        <div role="alert" className="text-destructive text-sm">
          {t(
            draft !== null
              ? "assetsUi.createFailed"
              : moving
                ? "assetsUi.moveFailed"
                : "assetsUi.addFailed",
          )}
        </div>
      )}
      <DialogFooter className="flex-row items-center justify-end bg-transparent *:rounded-full max-sm:*:h-11 max-sm:*:flex-1">
        <DialogClose render={<Button type="button" variant="outline" disabled={!!pending} />}>
          {t("assetsUi.cancel")}
        </DialogClose>
        <Button
          type="button"
          onClick={handleConfirm}
          disabled={!canConfirm}
          aria-busy={pending === "save"}
        >
          {pending === "save" && (
            <Loader2 aria-hidden className="animate-spin motion-reduce:animate-none" />
          )}
          {pending === "save"
            ? t(moving ? "assetsUi.moving" : "assetsUi.adding")
            : (confirmLabel ?? t("assetsUi.ok"))}
        </Button>
      </DialogFooter>
    </>
  );
}
