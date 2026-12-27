import { useTranslation } from "react-i18next";
import { Eye, UsersRound } from "lucide-react";
import { ProjectPoster } from "@/components/home/project-poster";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyMark } from "@/components/home/empty-mark";
import service from "@/utils/requests/service";
import { CanvasCover } from "@/components/home/canvas-cover";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { canvasSharing, dramaSharing, type SharedDrama } from "@/api/drama/share";
import { Button } from "@/components/ui/button";

function SharedCover({ item }: { item: SharedDrama }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let objectURL: string | undefined;
    const controller = new AbortController();
    if (item.cover_asset)
      void service
        .get<Blob>(`/canvas/${item.id}/reader/media/${item.cover_asset}`, undefined, {
          responseType: "blob",
          signal: controller.signal,
          silent: true,
        })
        .then(
          (blob) => {
            if (active) {
              objectURL = URL.createObjectURL(blob);
              setUrl(objectURL);
            }
          },
          () => {},
        );
    return () => {
      active = false;
      controller.abort();
      if (objectURL) URL.revokeObjectURL(objectURL);
    };
  }, [item.id, item.cover_asset]);
  return (
    <div className="aspect-16/10 overflow-hidden rounded-[18px]">
      <CanvasCover id={item.id} coverUrl={url} />
    </div>
  );
}
export function SharedDramaList({
  keyword,
  canvas = false,
  clearSearch,
}: {
  keyword: string;
  canvas?: boolean;
  clearSearch?: () => void;
}) {
  const { t } = useTranslation("home");
  const [request, setRequest] = useState({ page: 1 });
  const [result, setResult] = useState<{
    request: typeof request;
    items: SharedDrama[];
    hasMore: boolean;
    error: boolean;
  }>();
  const items = result?.items ?? [];
  const busy = result?.request !== request;
  useEffect(() => {
    if (!canvas) return;
    const refresh = () => setRequest({ page: 1 });
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [canvas]);
  useEffect(() => {
    let active = true;
    void (canvas ? canvasSharing : dramaSharing).list(keyword, request.page).then(
      (data) => {
        if (!active) return;
        const next = data.list ?? [];
        setResult((previous) => ({
          request,
          items:
            request.page === 1
              ? next
              : [
                  ...new Map(
                    [...(previous?.items ?? []), ...next].map((item) => [item.id, item]),
                  ).values(),
                ],
          hasMore: next.length > 0 && data.page * data.page_size < data.total,
          error: false,
        }));
      },
      () => {
        if (!active) return;
        setResult((previous) => ({
          request,
          items: previous?.items ?? [],
          hasMore: false,
          error: true,
        }));
      },
    );
    return () => {
      active = false;
    };
  }, [canvas, keyword, request]);
  return (
    <>
      {items.map((item) => (
        <Link
          key={item.id}
          to={`/${canvas ? "canvas" : "drama"}/${item.id}/${canvas && item.role === "editor" ? "collaboration" : "reader"}`}
          className="group/card focus-visible:ring-ring/60 grid min-w-0 content-start gap-2 rounded-[18px] outline-none focus-visible:ring-3"
        >
          {canvas ? (
            <SharedCover key={item.cover_asset} item={item} />
          ) : (
            <ProjectPoster
              kind="drama"
              title={item.title}
              className="aspect-16/10 rounded-[18px]"
            />
          )}
          <strong className="truncate px-1 text-[15px] font-medium">{item.title}</strong>
          <span className="text-muted-foreground flex items-center gap-1.5 px-1 text-[13px]">
            {canvas && item.role === "editor" ? (
              <>
                <UsersRound size={14} aria-hidden />
                {t("works.editor")}
              </>
            ) : (
              <>
                <Eye size={14} aria-hidden />
                {t("works.viewer")}
              </>
            )}
          </span>
        </Link>
      ))}
      {busy &&
        !items.length &&
        Array.from({ length: 4 }, (_, i) => (
          <Skeleton className="aspect-16/10 rounded-[18px] motion-reduce:animate-none" key={i} />
        ))}
      <div
        className="col-span-full flex justify-center text-sm text-muted-foreground"
        role="status"
      >
        {busy ? (
          items.length > 0 ? (
            t("works.loading")
          ) : null
        ) : result?.error ? (
          <Button
            variant="outline"
            className="h-11 rounded-full"
            onClick={() => setRequest({ page: request.page })}
          >
            {t("sample.reload")}
          </Button>
        ) : items.length === 0 ? (
          <EmptyMark
            title={
              keyword
                ? t("works.noResults", { query: keyword })
                : t(canvas ? "works.noSharedCanvas" : "works.noSharedDrama")
            }
            className="min-h-[32vh] max-w-full wrap-anywhere"
            hint={
              keyword && clearSearch ? (
                <Button variant="outline" className="mt-2 rounded-full" onClick={clearSearch}>
                  {t("works.clearSearch")}
                </Button>
              ) : undefined
            }
          />
        ) : result?.hasMore ? (
          <Button
            variant="outline"
            className="h-11 rounded-full"
            onClick={() => setRequest({ page: request.page + 1 })}
          >
            {t("works.more")}
          </Button>
        ) : null}
      </div>
    </>
  );
}
