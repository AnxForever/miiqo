import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Label } from "@/components/ui/label";

/** 手机使用 16px 字号，避免软键盘弹起时视口放大。 */
export const AUTH_INPUT = "mq-auth-input h-11 rounded-full border-0 pl-11 text-base md:text-sm";
export const AUTH_SUBMIT =
  "mq-auth-submit mt-1 h-12 w-full justify-center rounded-full text-[15px]";

/** 三种认证表单共用的字段布局。图标与输入框对齐，错误提示和发码按钮可换行。 */
export function AuthField({
  id,
  label,
  icon: Icon,
  error,
  action,
  labelAction,
  children,
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  error?: ReactNode;
  action?: ReactNode;
  labelAction?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mq-auth-field min-w-0 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="sr-only in-[.mq-auth]:not-sr-only">
          {label}
        </Label>
        {labelAction}
      </div>
      <div className={action ? "mq-auth-code flex flex-wrap gap-2" : undefined}>
        <div className="relative min-w-0">
          <Icon
            aria-hidden
            className="mq-auth-icon text-muted-foreground pointer-events-none absolute top-1/2 left-4 z-10 size-4 -translate-y-1/2"
          />
          {children}
        </div>
        {action}
      </div>
      {error && (
        <p
          id={id + "-error"}
          role="alert"
          className="text-destructive px-3 text-xs leading-5 wrap-anywhere"
        >
          {error}
        </p>
      )}
    </div>
  );
}
