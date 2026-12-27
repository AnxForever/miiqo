import { useEffect, useRef, useState } from "react";
import {
  actOnFilingBatch,
  exportFilingBatch,
  getFilingBatch,
  listFilingBatches,
  type FilingBatch,
  type FilingBatchAction,
  type FilingBatchPage,
} from "@/api/virtual-human/filing-batch";
import { filingBatchMatches, type FilingBatchFilter } from "@/utils/virtual-human/filing-batch";

type Operation = FilingBatchAction | "export" | "sync" | "detail" | "more";
type Failure =
  | { kind: "list" | "more" | "sync" | "action" | "export" }
  | { kind: "detail"; id: string };

async function readBatch(id: string) {
  const batch = await getFilingBatch(id, true);
  if (!batch || batch.id !== id || !Array.isArray(batch.items))
    throw new Error("Invalid filing batch");
  return batch;
}

function needsPolling(batch: FilingBatch) {
  return batch.items.some((item) => {
    if (
      item.can_refresh ||
      ["active", "failed", "skipped", "removed", "paused"].includes(item.state)
    )
      return false;
    return !batch.paused || !["queued", "retrying"].includes(item.state);
  });
}

/** 详情关闭后保留已翻过的页。读取、后台刷新与手动操作共享版本号，迟到的结果不能回滚新状态。 */
export function useFilingRecords(open: boolean, seed?: FilingBatch | null) {
  const [batch, setBatch] = useState(seed ?? null);
  const [page, setPage] = useState<FilingBatchPage | null>(null);
  const [filter, setFilter] = useState<FilingBatchFilter>("all");
  const [pending, setPending] = useState<Operation | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [refresh, setRefresh] = useState(0);
  const version = useRef(0);
  const locked = useRef(false);
  const initial = useRef(seed?.id);
  const needList = !batch && !page;

  useEffect(() => {
    if (!open || !needList) return;
    let active = true;
    listFilingBatches(filter)
      .then((next) => {
        if (active) setPage(next);
      })
      .catch(() => {
        if (active) setFailure({ kind: "list" });
      });
    return () => {
      active = false;
    };
  }, [filter, open, needList, refresh]);

  useEffect(() => {
    if (!open || !batch || pending) return;
    let active = true;
    const read = async () => {
      if (locked.current || !active) return;
      if (document.hidden) {
        document.addEventListener("visibilitychange", read, { once: true });
        return;
      }
      const request = ++version.current;
      try {
        const next = await readBatch(batch.id);
        if (active && request === version.current) {
          initial.current = undefined;
          setBatch(next);
          setFailure((previous) => (previous?.kind === "sync" ? null : previous));
        }
      } catch {
        if (active && request === version.current) {
          initial.current = undefined;
          setFailure({ kind: "sync" });
          setRefresh((value) => value + 1);
        }
      }
    };
    let timer: number | undefined;
    if (initial.current && initial.current === batch.id) {
      void read();
    } else if (needsPolling(batch)) timer = window.setTimeout(read, 5000);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [batch, open, pending, refresh]);

  const run = async (kind: Operation, operation: () => Promise<void>, error: Failure) => {
    if (locked.current) return;
    locked.current = true;
    initial.current = undefined;
    version.current++;
    setPending(kind);
    setFailure(null);
    try {
      await operation();
    } catch {
      setFailure(error);
    } finally {
      locked.current = false;
      setPending(null);
    }
  };

  const openBatch = (id: string) =>
    run(
      "detail",
      async () => {
        setBatch(await readBatch(id));
      },
      { kind: "detail", id },
    );

  const loadMore = () => {
    if (!page?.before) return;
    return run(
      "more",
      async () => {
        const next = await listFilingBatches(filter, page.before);
        const rows = new Map(page.items.map((row) => [row.id, row]));
        for (const row of next.items) rows.set(row.id, row);
        setPage({
          items: [...rows.values()],
          before: next.before === page.before ? undefined : next.before,
        });
      },
      { kind: "more" },
    );
  };

  const sync = () => {
    if (batch)
      return run("sync", async () => setBatch(await readBatch(batch.id)), {
        kind: "sync",
      });
    if (failure?.kind === "detail") return openBatch(failure.id);
    if (failure?.kind === "more") return loadMore();
    setFailure(null);
    setRefresh((value) => value + 1);
  };

  const action = (value: FilingBatchAction) => {
    if (!batch) return;
    return run(
      value,
      async () => {
        try {
          setBatch(await actOnFilingBatch(batch.id, value));
        } catch (error) {
          // 操作可能已在服务端部分完成。恢复时先读取现有状态，避免再次写入。
          const current = await readBatch(batch.id).catch(() => null);
          if (current) setBatch(current);
          throw error;
        }
      },
      { kind: "action" },
    );
  };

  const download = (save: (text: string) => void) => {
    if (!batch) return;
    return run("export", async () => save(await exportFilingBatch(batch.id)), { kind: "export" });
  };

  const select = (value: FilingBatchFilter) => {
    if (locked.current || value === filter) return;
    setPage(null);
    setFailure(null);
    setFilter(value);
  };

  const back = () => {
    if (locked.current || !batch) return;
    if (page) {
      const items = page.items.flatMap((row) => {
        if (row.id !== batch.id) return [row];
        return filingBatchMatches(batch.items, filter) ? [batch] : [];
      });
      setPage({ ...page, items });
    }
    setFailure(null);
    setBatch(null);
  };
  return {
    batch,
    page,
    filter,
    pending,
    failure,
    openBatch,
    loadMore,
    sync,
    action,
    download,
    select,
    back,
  };
}
