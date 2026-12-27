import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogFooter } from "@/components/ui/dialog";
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

type NameProps = {
  open: boolean;
  mode: "create" | "rename";
  initial?: string;
  target?: "folder" | "asset";
  onClose: () => void;
  onSubmit: (name: string) => Promise<unknown>;
};

/**
 * 文件夹和素材共用的命名弹窗。保存失败时保留用户输入。
 * @param open 是否打开
 * @param mode create 新建，rename 重命名
 * @param target 名称对应的资源，默认是文件夹
 * @param initial 重命名时的当前名称，新建传空串；打开时作为初始值
 * @param onClose 关闭
 * @param onSubmit 提交名称，失败时抛错
 */
export function FolderNameDialog(props: NameProps) {
  const { t } = useTranslation("editor");
  const action = useFolderAction(props.onClose);
  const asset = props.target === "asset";
  const title = asset
    ? t("assetsUi.renameAsset")
    : props.mode === "create"
      ? t("assetsUi.newFolder")
      : t("assetsUi.renameFolder");
  return (
    <FolderDialog
      open={props.open}
      action={action}
      title={title}
      description={t(asset ? "assetsUi.assetHint" : "assetsUi.folderHint")}
    >
      <FolderNameForm {...props} {...action} />
    </FolderDialog>
  );
}

function FolderNameForm({
  mode,
  target,
  initial = "",
  onClose,
  onSubmit,
  pending,
  run,
}: NameProps & FolderAction) {
  const { t } = useTranslation("editor");
  const [value, setValue] = useState(initial);
  const [touched, setTouched] = useState(false);
  const [failed, setFailed] = useState(false);
  const asset = target === "asset";
  const creating = mode === "create";
  const result = asset ? validateAssetName(value) : validateFolderName(value);
  const limit = asset ? ASSET_NAME_MAX : FOLDER_NAME_MAX;
  const showError = touched || !!value.trim();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!result.ok) return;
    run(creating ? "create" : "save", async () => {
      setFailed(false);
      try {
        await onSubmit(result.name);
        onClose();
      } catch {
        setFailed(true);
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="grid min-w-0 gap-5">
      <LibraryNameField
        autoFocus
        disabled={!!pending}
        value={value}
        label={t(asset ? "assetsUi.assetName" : "assetsUi.folderName")}
        limit={limit}
        placeholder={asset ? undefined : t("assetsUi.exampleFolder")}
        error={showError && !result.ok ? result.message : undefined}
        onChange={(next) => {
          setFailed(false);
          setValue(next);
        }}
      />
      {failed && (
        <span role="alert" className="text-destructive text-sm">
          {t(creating ? "assetsUi.createFailed" : "assetsUi.saveFailed")}
        </span>
      )}
      <DialogFooter className="flex-row items-center justify-end bg-transparent *:rounded-full max-sm:*:h-11 max-sm:*:flex-1">
        <DialogClose render={<Button type="button" variant="outline" disabled={!!pending} />}>
          {t("assetsUi.cancel")}
        </DialogClose>
        <Button type="submit" aria-busy={!!pending} disabled={!!pending}>
          {pending && <Loader2 aria-hidden className="animate-spin motion-reduce:animate-none" />}
          {pending
            ? t(creating ? "assetsUi.creating" : "assetsUi.saving")
            : t(creating ? "assetsUi.create" : "assetsUi.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
