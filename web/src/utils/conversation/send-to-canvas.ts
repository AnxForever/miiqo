import type { TaskOutput, TaskView } from "@/api/generation-task/type";

export interface CanvasResult {
  taskId: number;
  outputIndex: number;
  output: TaskOutput;
}

/** 保留后端产物数组的原始下标，用户看到哪一格就发送哪一格。 */
export function canvasResults(tasks: TaskView[]): CanvasResult[] {
  return tasks.flatMap((task) => {
    const taskId = Number(task.id);
    if (task.status !== "succeeded" || !Number.isSafeInteger(taskId) || taskId <= 0) return [];
    return (task.outputs ?? []).flatMap((output, outputIndex) => {
      const kind = output.media_type || task.kind;
      if (!output.url || !Number(output.asset_id) || !["image", "video", "audio"].includes(kind))
        return [];
      return [{ taskId, outputIndex, output }];
    });
  });
}
