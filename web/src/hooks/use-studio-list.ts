import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

type Request = { page: number; pageSize: number; keyword: string };
type Page<T> = { items: T[]; total: number };

type StudioSource<T> = {
  list: (params: { page: number; pageSize: number; keyword?: string }) => Promise<Page<T>>;
  remove: (id: string) => Promise<unknown>;
  onLoaded?: (items: T[]) => void;
  onRemoved?: (id: string) => void;
};

/** 短剧和营销片按页码加载。每次请求绑定到一次搜索，失败时下次仍从未成功的那页开始。 */
export function useStudioList<T extends { id: string }>(
  source: StudioSource<T>,
  pageSize: number,
  keyword: string,
  version = 0,
) {
  const { t } = useTranslation("home");
  const [request, setRequest] = useState<Request>({ keyword, pageSize, page: 1 });
  const [result, setResult] = useState<(Page<T> & { request: Request; failed: boolean }) | null>(
    null,
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [seen, setSeen] = useState(version);
  if (request.keyword !== keyword || request.pageSize !== pageSize) {
    setRequest({ keyword, pageSize, page: 1 });
    setResult(null);
  }
  const loading = request !== result?.request;
  const failed = !loading && !!result?.failed;
  const total = result?.total ?? 0;
  const items = result?.items ?? [];
  const page = failed ? request.page - 1 : request.page;
  useEffect(() => {
    let active = true;
    void source.list({ ...request, keyword: request.keyword || undefined }).then(
      (data) => {
        if (!active) return;
        source.onLoaded?.(data.items);
        setResult((previous) => ({
          request,
          total: data.total,
          failed: false,
          items: request.page === 1 ? data.items : [...(previous?.items ?? []), ...data.items],
        }));
      },
      () => {
        if (active)
          setResult((previous) => ({
            request,
            failed: true,
            total: previous?.total ?? 0,
            items: previous?.items ?? [],
          }));
      },
    );
    return () => {
      active = false;
    };
  }, [source, request]);

  /** 实时推送后静默刷新全部已读页。翻页或切换搜索会作废仍在途的刷新。 */
  useEffect(() => {
    if (loading || page < 1 || seen === version) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const pages = await Promise.all(
          Array.from({ length: page }, (_, i) =>
            source.list({ page: i + 1, pageSize, keyword: keyword || undefined }),
          ),
        );
        if (!active) return;
        const fresh = pages.flatMap((data) => data.items);
        source.onLoaded?.(fresh);
        setResult((previous) => previous && { ...previous, items: fresh, total: pages[0].total });
      } catch {
        // 列表仍可用，下一次状态变化时再刷新。
      } finally {
        if (active) setSeen(version);
      }
    }, 400);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [source, version, seen, page, pageSize, keyword, loading]);

  async function remove(id: string) {
    setDeletingId(id);
    try {
      await source.remove(id);
      setResult((previous) => {
        if (!previous?.items.some((item) => item.id === id)) return previous;
        return {
          ...previous,
          items: previous.items.filter((item) => item.id !== id),
          total: Math.max(0, previous.total - 1),
        };
      });
      source.onRemoved?.(id);
      toast.success(t("works.deleted"));
    } catch {
      // 请求层已经提示错误，保留对应的作品。
    } finally {
      setDeletingId(null);
    }
  }
  return {
    items,
    total,
    loading,
    failed: failed && request.page === 1,
    moreFailed: failed && request.page > 1,
    deletingId,
    hasMore: items.length < total,
    reload: () => setRequest({ keyword, pageSize, page: 1 }),
    loadMore: () => {
      if (!loading && items.length < total) setRequest({ keyword, pageSize, page: page + 1 });
    },
    remove: (id: string) => void remove(id),
  };
}
