import { useState } from "react";
import { Link } from "react-router";
import { Loader2, RotateCw } from "lucide-react";
import { EmptyMark } from "@/components/home/empty-mark";
import { Button } from "@/components/ui/button";

/** 打开作品失败后仍能回到来源列表。可以重新读取时，复用当前页面的请求和权限判断。 */
export function ProjectLoadError({
  title,
  back,
  retry,
}: {
  title: string;
  back: { to: string; label: string };
  retry?: { label: string; run: () => unknown };
}) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!retry || busy) return;
    setBusy(true);
    try {
      await retry.run();
    } finally {
      setBusy(false);
    }
  };
  return (
    <main
      className="bg-background text-foreground grid min-h-svh place-items-center px-5 text-center"
      aria-live="polite"
    >
      <EmptyMark
        error
        title={title}
        hint={
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {retry && (
              <Button
                type="button"
                disabled={busy}
                onClick={() => void run()}
                className="h-11 rounded-full px-5"
              >
                {busy ? (
                  <Loader2 aria-hidden className="motion-safe:animate-spin" />
                ) : (
                  <RotateCw aria-hidden />
                )}
                {retry.label}
              </Button>
            )}
            <Button
              variant={retry ? "outline" : "default"}
              nativeButton={false}
              render={<Link to={back.to} />}
              className="h-11 rounded-full px-5"
            >
              {back.label}
            </Button>
          </div>
        }
      />
    </main>
  );
}
