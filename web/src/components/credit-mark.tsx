import type { LucideProps } from "lucide-react";
import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

type CarrotStyle = { monochrome?: boolean };

/** 星星胡萝卜。窄按钮使用跟随文字的镂空版，独立图标可传无障碍名称。 */
export const CreditMark = forwardRef<SVGSVGElement, LucideProps & CarrotStyle>(function CreditMark(
  { className, size = 16, monochrome = false, ...props },
  ref,
) {
  const named = props["aria-label"] || props["aria-labelledby"] || props.role;
  return (
    <svg
      ref={ref}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={named ? undefined : true}
      data-slot="credit-mark"
      data-variant={monochrome ? "mono" : "color"}
      className={cn("lucide lucide-carrot pointer-events-none shrink-0", className)}
      {...props}
    >
      {monochrome ? (
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M30 14 C28 7 29 2 34 2.6 C38 2.5 40 6 40.8 10 C45 3.5 52.2 1.1 55.2 5.1 C59.7 10.2 54.8 16 50.9 18.1 C58.7 18 63.2 22.5 61.1 27.4 C60.1 30.5 55.9 31.8 50.8 30.9 C49.3 22.4 40.8 13.6 30 14 Z M4.7 59.7 C1 55.4 7.9 42.2 13.1 32.3 L18.8 35 Q21.7 36.3 22.3 34.1 Q22.8 32.5 21 31.8 L15.1 29 C16.9 25 19.3 21.8 22.1 19.9 C28.6 14.6 37.3 16.7 43.2 23.4 C49.8 30.7 49.2 39.1 42.1 44.9 Q39.6 47.1 34.1 49.8 L26.5 46.1 Q24.5 45.3 23.8 47 Q23.1 48.8 25.1 49.7 L29.6 51.8 C19.2 57 7.5 62.7 4.7 59.7 Z M33.3 23.3 C34.72 23.3 34.4 28.6 40.3 31.2 Q42.5 32.5 40.2 33.2 C35.4 34.1 33.1 36.3 31.6 40.3 Q30.7 42.2 29.9 40.2 C29.0 35.6 26.8 33.5 23 31.9 Q20.9 30.7 23.2 30 C28.2 29.3 30.1 27.7 32 24.5 Q32.6 23.2 33.3 23.3 Z"
        />
      ) : (
        <>
          <path
            d="M31 21 C27 12 28 4 33 4 C37 3 40 7 40 13 C44 5 51 2 54 6 C58 10 54 16 48 20 C56 18 62 22 60 27 C58 32 49 31 43 29 Z"
            fill="#67D863"
            stroke="#168449"
            strokeWidth="2.65"
          />
          <path
            d="M5.2 58.8 C1.4 54.7 13.6 27 22.3 20 C29 14.4 37.9 16.2 43.7 22.4 C50.1 29.2 49.5 38.4 42.1 44.7 C33.8 51.7 9.2 62.4 5.2 58.8 Z"
            fill="#FF892B"
            stroke="#DF5616"
            strokeWidth="2.65"
          />
          <path
            d="M14.6 31.75 L19.55 33.85 M25.2 45.7 L32.6 49.36"
            fill="none"
            stroke="#DF5616"
            strokeWidth="3.15"
          />
          <path
            d="M33.3 23.3 C34.72 23.3 34.4 28.6 40.3 31.2 Q42.5 32.5 40.2 33.2 C35.4 34.1 33.1 36.3 31.6 40.3 Q30.7 42.2 29.9 40.2 C29.0 35.6 26.8 33.5 23 31.9 Q20.9 30.7 23.2 30 C28.2 29.3 30.1 27.7 32 24.5 Q32.6 23.2 33.3 23.3 Z"
            fill="#FFF3A4"
          />
        </>
      )}
    </svg>
  );
});

/** 紧凑的胡萝卜数额。保留调用方的预估上限、冻结提示和本地化数字。 */
export function CreditAmount({
  children,
  className,
  monochrome,
  ...props
}: ComponentPropsWithoutRef<"span"> & CarrotStyle) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center gap-0.5 tabular-nums", className)}
      {...props}
    >
      <CreditMark monochrome={monochrome} className="size-3.5" />
      {children}
    </span>
  );
}
