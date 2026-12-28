import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import { LoaderCircle, Lock, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { UserAvatar } from "@/components/user-avatar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useMeStore } from "@/store/me";
import {
  AVATAR_TYPES,
  displayName,
  nicknameChanged,
  nicknameState,
  validateAvatarFile,
} from "@/utils/profile/profile-rules";
import { getCurrentUserId } from "@/utils/storage/user-id";
import { ApiError } from "@/utils/requests/request";

import { AvatarCropDialog, type CropSource } from "./avatar-crop-dialog";

/** 业务错误码：参数错误（昵称超长或含控制字符） */
const INVALID_PARAM_CODE = 10001;

/** 卡片外框 */
const CARD = "profile-surface grid min-w-0 gap-4";

/** 离开昵称输入区时保存有效的新名字。清空需要明确提交，以免误删。 */
function NicknameCard() {
  const { t } = useTranslation("profile");
  const me = useMeStore((state) => state.me);
  const updateNickname = useMeStore((state) => state.updateNickname);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState("");
  const composing = useRef(false);
  const value = draft ?? me?.nickname ?? "";
  const changed = !!me && nicknameChanged(value, me.nickname);

  /** 输入框仍有焦点时直接刷新不会触发失焦提交。 */
  useEffect(() => {
    if (!changed && !saving) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed, saving]);

  if (!me) return <Skeleton className="h-56 rounded-xl" />;

  const state = nicknameState(value, me.username, me.id);
  const canSave = state.ok && changed && !saving;
  const hint =
    changed && state.ok && value.trim()
      ? t("nicknameUnsaved", { counter: state.message })
      : state.message;
  const message = saving ? t("saving") : serverError || hint;
  const invalid = !!serverError || !state.ok;

  const save = async () => {
    if (!canSave || composing.current) return;
    // 其他标签页可能已经换号，不能把旧页面的草稿写给新账号。
    const account = getCurrentUserId();
    if (account && account !== me.id) {
      setServerError(t("nicknameAccountChanged"));
      return;
    }
    setSaving(true);
    setServerError("");
    try {
      await updateNickname(value.trim());
      if (useMeStore.getState().me?.id !== me.id) return;
      setDraft(null);
      toast.success(t("nicknameUpdated"));
    } catch (error) {
      setServerError(
        error instanceof ApiError && error.code === INVALID_PARAM_CODE
          ? error.message
          : t("nicknameSaveFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className={cn(CARD, "content-start grid-cols-1")}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      noValidate
      aria-busy={saving}
    >
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <Label htmlFor="profile-nickname">{t("nickname")}</Label>
          <span id="profile-nickname-description" className="text-muted-foreground text-xs">
            {t("nicknameDescription")}
          </span>
        </div>
        <InputGroup
          aria-label={t("nickname")}
          className="has-disabled:bg-transparent has-disabled:opacity-100 dark:has-disabled:bg-input/30"
          onBlur={(event) => {
            if (
              event.relatedTarget instanceof Node &&
              event.currentTarget.contains(event.relatedTarget)
            )
              return;
            if (value.trim() && !serverError) void save();
          }}
        >
          <InputGroupInput
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            id="profile-nickname"
            autoComplete="nickname"
            placeholder={displayName({ id: me.id, username: me.username, nickname: "" })}
            value={value}
            readOnly={saving}
            aria-invalid={invalid}
            aria-describedby="profile-nickname-description profile-nickname-hint"
            onChange={(event) => {
              setDraft(event.target.value);
              setServerError("");
            }}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton type="submit" variant="default" disabled={!canSave}>
              {saving && <LoaderCircle className="animate-spin" />}
              {saving ? t("saving") : t("save")}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        <p
          id="profile-nickname-hint"
          aria-live="polite"
          className={cn(
            "text-xs tabular-nums",
            invalid ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {message}
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="profile-username">{t("username")}</Label>
        <Input
          id="profile-username"
          value={me.username}
          autoComplete="off"
          readOnly
          aria-describedby="profile-username-hint"
          className="select-all"
        />
        <p
          id="profile-username-hint"
          className="text-muted-foreground flex items-center gap-1.5 text-xs"
        >
          <Lock className="size-3 shrink-0" aria-hidden />
          {t("usernameHint")}
        </p>
      </div>
    </form>
  );
}

/**
 * 头像：点「上传新头像」或把图片拖进来；前端先校验类型和大小（不符合时就地报错、不打开裁剪框），
 * 再弹圆形裁剪框。已有头像时可以移除（二次确认）。
 */
function AvatarCard() {
  const { t } = useTranslation("profile");
  const me = useMeStore((state) => state.me);
  const removeAvatar = useMeStore((state) => state.removeAvatar);
  const [fileError, setFileError] = useState("");
  const [source, setSource] = useState<CropSource | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  /** 关掉裁剪框或换图时回收上一张的 object URL */
  useEffect(() => {
    if (!source) return;
    return () => URL.revokeObjectURL(source.url);
  }, [source]);

  const pick = (file: File | undefined) => {
    if (!file) return;
    const error = validateAvatarFile(file);
    setFileError(error ?? "");
    if (error) return;
    setSource({ url: URL.createObjectURL(file), gif: file.type === "image/gif" });
  };

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    noClick: true,
    noKeyboard: true,
    multiple: false,
    disabled: removing,
    accept: Object.fromEntries(AVATAR_TYPES.map((type) => [type, []])),
    /** 被 accept 拒掉的文件也拿回来，用自己的文案提示格式不对 */
    onDrop: (accepted: File[], rejected: FileRejection[]) => pick(accepted[0] ?? rejected[0]?.file),
  });

  if (!me) return <Skeleton className="h-56 rounded-xl" />;

  const confirmRemove = async () => {
    setRemoving(true);
    try {
      await removeAvatar();
      toast.success(t("avatarRemoved"));
      setConfirmOpen(false);
      setFileError("");
    } catch {
      /** 请求层已提示失败，保留确认框供重试。 */
    } finally {
      setRemoving(false);
    }
  };

  return (
    <section className={cn(CARD, "grid-cols-1 grid-rows-[auto_1fr]")}>
      <div>
        <h2 className="text-sm font-semibold">{t("avatar")}</h2>
        <p className="text-muted-foreground mt-1 text-xs leading-relaxed">{t("avatarHint")}</p>
      </div>
      <div
        {...getRootProps({
          className: cn("profile-dropzone", isDragActive && "is-dragging"),
        })}
      >
        <input {...getInputProps({ "aria-label": t("chooseAvatar") })} />
        <UserAvatar userId={me.id} name={displayName(me)} src={me.avatarUrl} size={72} />
        <div className="grid min-w-0 justify-items-center gap-2">
          <Button
            id="profile-upload"
            type="button"
            variant="outline"
            size="sm"
            disabled={removing}
            onClick={open}
          >
            <Upload />
            {t("newAvatar")}
          </Button>
          {me.avatarUrl ? (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              size="sm"
              type="button"
              disabled={removing}
              onClick={() => setConfirmOpen(true)}
            >
              <Trash2 />
              {t("removeAvatar")}
            </Button>
          ) : (
            <span className="text-muted-foreground text-center text-xs pointer-coarse:hidden">
              {t("dropAvatar")}
            </span>
          )}
        </div>
      </div>
      {fileError && (
        <p role="alert" className="text-destructive text-xs">
          {fileError}
        </p>
      )}

      <AvatarCropDialog source={source} onClose={() => setSource(null)} />

      <AlertDialog open={confirmOpen} onOpenChange={(next) => !removing && setConfirmOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirmRemove")}</AlertDialogTitle>
            <AlertDialogDescription>{t("removeHint")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={removing}
              onClick={() => void confirmRemove()}
            >
              {removing && <LoaderCircle className="animate-spin" />}
              {t("remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** 资料 tab：昵称 + 头像 */
export function ProfileTab() {
  const userId = useMeStore((state) => state.me?.id);
  const failed = useMeStore((state) => !state.me && state.status === "error");
  if (failed) return null;

  return (
    <div className="profile-settings">
      <NicknameCard key={userId} />
      <AvatarCard />
    </div>
  );
}
