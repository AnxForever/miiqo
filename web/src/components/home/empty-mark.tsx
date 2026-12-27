import type { ReactNode } from "react";

import failed from "@/assets/auth/fail.webp";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

/**
 * 空状态：米可兔、标题和下一步操作。
 * 资产页没有内容、对话还没有记录时共用。
 */
export function EmptyMark({
  title,
  hint,
  error = false,
  className,
}: {
  title: string;
  error?: boolean;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="empty-mark"
      className={cn(
        "text-muted-foreground flex min-h-[46vh] flex-col items-center justify-center gap-2 text-center text-sm",
        className,
      )}
    >
      <Logo size={96} src={error ? failed : undefined} className="mb-1 drop-shadow-sm" />
      <strong className="text-foreground text-lg font-semibold">{title}</strong>
      {hint && <div className="max-w-sm text-pretty leading-relaxed">{hint}</div>}
    </div>
  );
}
