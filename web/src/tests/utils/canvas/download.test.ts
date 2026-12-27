import { describe, expect, test } from "bun:test";

import { downloadName } from "@/utils/canvas/download";

describe("downloadName", () => {
  test("有上传原文件名就用它", () => {
    expect(downloadName("节点", "/files/a.png", "封面.png")).toBe("封面.png");
  });

  test("没有就用节点名加地址里的扩展名，query 和 hash 不算", () => {
    expect(downloadName("山洞篝火", "/files/ab12.mp4?v=poster#t=1")).toBe("山洞篝火.mp4");
  });

  test("地址里没有扩展名就只用节点名", () => {
    expect(downloadName("街道", "/files/ab12")).toBe("街道");
  });
});

test("导出下载失败要返回给弹窗，普通素材下载仍可退到新标签页", async () => {
  const { installDom } = await import("@/tests/helpers/dom");
  const { spyOn } = await import("bun:test");
  const { downloadMedia, saveMediaFile } = await import("@/utils/canvas/download");
  const dom = await installDom();
  const open = spyOn(dom.win, "open").mockImplementation(() => null);
  const request = spyOn(globalThis, "fetch").mockImplementation(
    async () => new Response(null, { status: 503 }),
  );
  try {
    await expect(saveMediaFile("/export.mp4", "episode.mp4")).rejects.toThrow();
    expect(open).not.toHaveBeenCalled();
    await downloadMedia("/export.mp4", "episode.mp4");
    expect(open).toHaveBeenCalledTimes(1);
    request.mockResolvedValueOnce(new Response("", { status: 200 }));
    await expect(saveMediaFile("/export.mp4", "episode.mp4")).rejects.toThrow();
  } finally {
    request.mockRestore();
    open.mockRestore();
    dom.restore();
  }
});
