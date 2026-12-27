import i18n from "i18next";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  createShowcaseItem,
  deleteShowcaseItem,
  getShowcaseAdmin,
  reorderShowcase,
  updateShowcaseItem,
  updateShowcaseSettings,
} from "@/api/admin/showcase";
import type {
  ShowcaseAdminItem,
  ShowcaseLibraryItem,
  ShowcaseAdminView,
  ShowcaseSettings,
} from "@/api/admin/showcase/type";
import type { ShowcaseItemDto } from "@/api/showcase/type";

import { useAliveRef, type LoadStatus } from "../../use-admin";

/**
 * 后台作品转成登录页播放器吃的结构：预览和登录页用同一个播放器，所以字段要对齐
 * @param item 后台作品
 */
export const toPlayerItem = (item: ShowcaseAdminItem): ShowcaseItemDto => ({
  id: String(item.id),
  videoUrl: item.video_url,
  posterUrl: item.poster_url || null,
  prompt: item.prompt,
  modelLabel: item.model_label,
  startSec: item.start_sec,
  width: item.width > 0 ? item.width : null,
  height: item.height > 0 ? item.height : null,
  byteSize: item.byte_size > 0 ? item.byte_size : null,
});

/** 排序和时长都允许连续调整。前一次写入结束后只提交最新值，失败回到最后一次成功的值。 */
function useLatestSave<T>(write: (value: T) => Promise<T>, apply: (value: T) => void) {
  const aliveRef = useAliveRef();
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const active = useRef(false);
  const latest = useRef<T | null>(null);
  const save = async (next: T, previous: T) => {
    latest.current = next;
    apply(next);
    if (active.current) return;
    active.current = true;
    setState("saving");
    let saved = previous;
    try {
      while (latest.current !== null && aliveRef.current) {
        const value = latest.current;
        latest.current = null;
        try {
          saved = await write(value);
        } catch {
          if (latest.current !== null) continue;
          if (aliveRef.current) {
            apply(saved);
            setState("error");
          }
          return;
        }
      }
      if (aliveRef.current) {
        apply(saved);
        setState("saved");
      }
    } finally {
      active.current = false;
    }
  };
  return { save, state };
}

/** 只按 ID 重新排列，保留请求期间改过的文案、开关、增删结果。 */
function inOrder(items: ShowcaseAdminItem[], ids: number[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const sorted: ShowcaseAdminItem[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (item) {
      sorted.push(item);
      byId.delete(id);
    }
  }
  return [...sorted, ...byId.values()];
}

export function useShowcaseAdmin() {
  const aliveRef = useAliveRef();
  const [view, setView] = useState<ShowcaseAdminView | null>(null);
  const current = useRef<ShowcaseAdminView | null>(null);
  const version = useRef(0);
  const [status, setStatus] = useState<LoadStatus>("loading");
  const rows = useRef(new Set<number>());
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());
  const adding = useRef(false);

  function commit(next: ShowcaseAdminView) {
    if (!aliveRef.current) return;
    version.current++;
    current.current = next;
    setView(next);
  }
  const settings = useLatestSave(updateShowcaseSettings, (next) => {
    if (current.current) commit({ ...current.current, settings: next });
  });
  const order = useLatestSave<number[]>(
    async (ids) => {
      const sorted = inOrder(current.current?.items ?? [], ids).map((item) => item.id);
      await reorderShowcase(sorted);
      return sorted;
    },
    (ids) => {
      const data = current.current;
      if (data) commit({ ...data, items: inOrder(data.items, ids) });
    },
  );
  const reload = useCallback(() => {
    const ticket = ++version.current;
    return getShowcaseAdmin().then(
      (value) => {
        if (!aliveRef.current || ticket !== version.current) return;
        current.current = value;
        setView(value);
        setStatus("ready");
      },
      () => {
        if (aliveRef.current && ticket === version.current)
          setStatus((prev) => (prev === "ready" ? prev : "error"));
      },
    );
  }, [aliveRef]);
  useEffect(() => {
    void reload();
  }, [reload]);

  function upsert(item: ShowcaseAdminItem) {
    const data = current.current;
    if (!data) return;
    const index = data.items.findIndex((row) => row.id === item.id);
    const items = data.items.slice();
    if (index < 0) items.push(item);
    else items[index] = item;
    commit({ ...data, items });
  }
  async function withRow(id: number, run: () => Promise<void>) {
    if (rows.current.has(id) || !current.current?.items.some((item) => item.id === id)) return;
    rows.current.add(id);
    version.current++;
    setBusyIds(new Set(rows.current));
    try {
      await run();
    } catch {
      // 请求拦截器显示错误，只有接口成功时才改动该行。
    } finally {
      rows.current.delete(id);
      if (aliveRef.current) setBusyIds(new Set(rows.current));
    }
  }
  function toggleEnabled(item: ShowcaseAdminItem) {
    return withRow(item.id, async () => {
      const saved = await updateShowcaseItem(item.id, { enabled: !item.enabled });
      if (current.current?.items.some((entry) => entry.id === saved.id)) upsert(saved);
    });
  }
  function reorder(items: ShowcaseAdminItem[]) {
    const data = current.current;
    if (!data) return;
    const ids = items.map((item) => item.id);
    return order.save(
      ids,
      data.items.map((item) => item.id),
    );
  }
  async function restore(item: ShowcaseAdminItem, index: number) {
    if (!aliveRef.current) return;
    const created = await createShowcaseItem({
      asset_id: item.asset_id,
      poster_asset_id: item.poster_asset_id,
      prompt: item.prompt,
      model_label: item.model_label,
      start_sec: item.start_sec,
      enabled: item.enabled,
    });
    if (!aliveRef.current || !current.current) return;
    const items = current.current.items.slice();
    items.splice(index, 0, created);
    upsert(created);
    await reorder(items);
    if (aliveRef.current) toast.success(i18n.t("admin:showcase.removalUndone"));
  }
  function remove(item: ShowcaseAdminItem) {
    return withRow(item.id, async () => {
      await deleteShowcaseItem(item.id);
      const data = current.current;
      if (!aliveRef.current || !data) return;
      const index = data.items.findIndex((entry) => entry.id === item.id);
      if (index < 0) return;
      const removed = data.items[index];
      commit({ ...data, items: data.items.filter((entry) => entry.id !== item.id) });
      let restored = false;
      toast(i18n.t("admin:showcase.removed"), {
        action: {
          label: i18n.t("admin:showcase.undo"),
          onClick: () => {
            if (restored) return;
            restored = true;
            void restore(removed, index).catch(() => {
              restored = false;
            });
          },
        },
      });
    });
  }
  async function addFromLibrary(entries: ShowcaseLibraryItem[]) {
    if (adding.current) return;
    adding.current = true;
    let added = 0;
    try {
      for (const entry of entries) {
        if (!aliveRef.current) return;
        if (entry.added || current.current?.items.some((item) => item.asset_id === entry.asset_id))
          continue;
        const item = await createShowcaseItem({
          asset_id: entry.asset_id,
          prompt: entry.prompt,
          model_label: entry.model_label,
        });
        upsert(item);
        added++;
      }
    } finally {
      adding.current = false;
      if (aliveRef.current && added > 0)
        toast.success(i18n.t("admin:showcase.addedToast", { count: added }));
    }
  }
  function saveSettings(next: ShowcaseSettings) {
    if (current.current) return settings.save(next, current.current.settings);
  }
  const items = view?.items;
  const playerItems = useMemo(
    () => (items ?? []).filter((item) => item.enabled).map(toPlayerItem),
    [items],
  );
  return {
    view,
    status,
    busyIds,
    reload,
    upsert,
    toggleEnabled,
    remove,
    addFromLibrary,
    reorder,
    saveSettings,
    playerItems,
    orderStatus: order.state,
    settingsStatus: settings.state,
  };
}
