import { useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { DialogSession } from "@/components/dialog-session";
import { WritingLight } from "@/components/miiqo/writing-light";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Action = "create" | "save";

export type FolderAction = ReturnType<typeof useFolderAction>;

/** 文件夹弹窗共用一个同步锁，防止同一帧内重复提交、切换目标或按 Esc 关闭。 */
export function useFolderAction(onClose: () => void) {
  const locked = useRef(false);
  const [pending, setPending] = useState<Action | null>(null);
  const close = () => {
    if (!locked.current) onClose();
  };
  const run = async (action: Action, submit: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setPending(action);
    try {
      await submit();
    } finally {
      locked.current = false;
      setPending(null);
    }
  };

  return { pending, run, close };
}

/** 统一处理弹窗的退出、关闭按钮和忙碌反馈。 */
export function FolderDialog({
  open,
  action,
  title,
  description,
  children,
}: {
  open: boolean;
  action: FolderAction;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const { t } = useTranslation("editor");
  const { close, pending } = action;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent
        variant="chrome"
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-sm motion-reduce:animate-none"
      >
        <DialogHeader className="flex-row items-center gap-3">
          <Logo size={38} animated={pending !== null} className="motion-reduce:animate-none" />
          <div className="min-w-0 flex-1">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="sr-only">{description}</DialogDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="rounded-full"
            aria-label={t("assetsUi.close")}
            disabled={!!pending}
            onClick={close}
          >
            <X aria-hidden />
          </Button>
        </DialogHeader>
        <DialogSession open={open}>{children}</DialogSession>
      </DialogContent>
    </Dialog>
  );
}

/** 与后端同样按去除首尾空白后的 Unicode 码点计数，保留超长输入供修改。 */
export function LibraryNameField({
  label,
  value,
  placeholder,
  limit,
  error,
  disabled,
  autoFocus,
  onEnter,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  limit: number;
  error?: string;
  disabled: boolean;
  autoFocus?: boolean;
  onEnter?: () => void;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const count = Array.from(value.trim()).length;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
        <label htmlFor={id}>{label}</label>
        <span
          id={id + "-count"}
          className={cn("shrink-0 tabular-nums", count > limit && "text-destructive")}
        >
          {count} / {limit}
        </span>
      </div>
      <div className="relative">
        <Input
          id={id}
          aria-label={label}
          aria-invalid={!!error}
          aria-describedby={id + (error ? "-error" : "-count")}
          className="h-11 rounded-xl max-sm:text-base motion-reduce:transition-none"
          autoComplete="off"
          autoFocus={autoFocus}
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          onFocus={autoFocus ? (event) => event.currentTarget.select() : undefined}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.nativeEvent.isComposing &&
              (event.key === "Enter" || event.key === "Escape")
            ) {
              event.stopPropagation();
              return;
            }
            if (event.key === "Enter" && onEnter) {
              event.preventDefault();
              onEnter();
            }
          }}
        />
        <WritingLight />
      </div>
      {error && (
        <span role="alert" id={id + "-error"} className="text-destructive text-xs">
          {error}
        </span>
      )}
    </div>
  );
}
