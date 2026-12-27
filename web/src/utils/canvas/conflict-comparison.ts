import type { CanvasGraphDto } from "@/api/canvas/type";
import { collaborationFieldValue, type CollaborationChange } from "./collaboration-graph";

/** 弹窗展示的具体变更。一笔操作可能涉及多条记录及多个字段。 */
export type CanvasComparison = {
  kind: CollaborationChange["kind"];
  id: string;
  field: string;
  action?: CollaborationChange["action"];
  origin?: unknown;
  latest: unknown;
  mine: unknown;
  missing?: boolean;
};

type GraphNode = CanvasGraphDto["nodes"][number];

/** 新增或删除时只展示能辨认记录的内容，避免把素材地址和完整节点写进弹窗。 */
function recordSummary(item?: object) {
  if (!item) return undefined;
  const record = item as Record<string, unknown>;
  if (record.source && record.target) return [record.source, record.target].join(" → ");
  const data = record.data as Record<string, unknown> | undefined;
  const params = data?.params as Record<string, unknown> | undefined;
  return (
    [data?.label, params?.prompt ?? data?.prompt ?? data?.text].filter(Boolean).join("\n") ||
    record.id
  );
}

/** 将同一个字段后续的输入合并到首个起点，和选择“应用我的草稿”时的处理顺序一致。 */
export function compareCanvasEdits(
  nodes: ReadonlyMap<string, GraphNode>,
  edges: ReadonlyMap<string, CanvasGraphDto["edges"][number]>,
  edits: readonly {
    changes: readonly CollaborationChange[];
    origins?: Record<string, Record<string, unknown>>;
  }[],
) {
  const rows = new Map<string, CanvasComparison>();
  const created = new Set<string>();
  for (const { changes, origins } of edits) {
    for (const { kind, id, action, value, fields } of changes) {
      const node = nodes.get(id);
      const key = JSON.stringify([kind, id]);
      if (action) {
        if (action === "create") created.add(id);
        const latest = recordSummary(kind === "edge" ? edges.get(id) : node);
        rows.set(key, {
          kind,
          id,
          field: "",
          action,
          latest,
          mine: action === "create" ? recordSummary(value) : undefined,
        });
        continue;
      }
      for (const [field, mine] of Object.entries(fields ?? {})) {
        const fieldKey = JSON.stringify([kind, id, field]);
        const previous = rows.get(fieldKey);
        if (previous) {
          previous.mine = mine;
          continue;
        }
        rows.set(fieldKey, {
          kind,
          id,
          field,
          mine,
          origin: origins?.[id]?.[field],
          latest: node ? collaborationFieldValue(node, field) : undefined,
          missing: !node && !created.has(id),
        });
      }
    }
  }
  return [...rows.values()];
}
