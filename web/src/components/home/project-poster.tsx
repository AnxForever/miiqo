import { useState, type ReactNode } from "react";
import { Film, ShoppingBag } from "lucide-react";
import { DramaPoster } from "@/components/drama/poster";
import { cn } from "@/lib/utils";

/** 短剧、营销片通用的缩略图。封面失效时保留标题对应的配色与类型。 */
export function ProjectPoster({
  kind,
  title,
  coverUrl,
  className,
  children,
}: {
  kind: "drama" | "marketing";
  title: string;
  coverUrl?: string | null;
  className?: string;
  children?: ReactNode;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const Icon = kind === "drama" ? Film : ShoppingBag;
  return (
    <DramaPoster seed={title} className={cn("isolate", className)}>
      {coverUrl && coverUrl !== broken ? (
        <img
          src={coverUrl}
          loading="lazy"
          draggable={false}
          onError={() => setBroken(coverUrl)}
          alt=""
          className="absolute inset-0 size-full object-cover transition-transform duration-150 motion-safe:group-hover/card:scale-[1.03]"
        />
      ) : (
        <div
          data-slot="poster-placeholder"
          className="text-foreground/45 absolute inset-0 grid place-items-center overflow-hidden"
          aria-hidden
        >
          <span className="border-current/15 absolute h-[175%] w-[125%] -rotate-12 rounded-[50%] border" />
          <Icon strokeWidth={1.35} className="size-10 -rotate-6" />
        </div>
      )}
      {children}
    </DramaPoster>
  );
}
