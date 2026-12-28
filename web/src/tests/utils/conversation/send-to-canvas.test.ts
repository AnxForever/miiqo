import { expect, test } from "bun:test";
import type { TaskView } from "@/api/generation-task/type";
import { canvasResults } from "@/utils/conversation/send-to-canvas";

test("按记录顺序发送可用成品，保留多产出的原始下标", () => {
  const tasks = [
    { id: 3, status: "failed", outputs: [{ asset_id: 1, url: "/old", media_type: "image" }] },
    {
      id: 8,
      status: "succeeded",
      outputs: [
        { url: "/missing", media_type: "image" },
        { asset_id: 2, url: "/a", media_type: "image" },
        { asset_id: 3, url: "/b", media_type: "video" },
      ],
    },
    { id: "5", status: "succeeded", outputs: [{ asset_id: 4, url: "/c", media_type: "audio" }] },
    { id: 6, status: "running", outputs: null },
  ] as TaskView[];
  expect(canvasResults(tasks).map((item) => [item.taskId, item.outputIndex])).toEqual([
    [8, 1],
    [8, 2],
    [5, 0],
  ]);
  expect(canvasResults([])).toEqual([]);
});
