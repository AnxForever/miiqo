import { expect, spyOn, test } from "bun:test";
import { StrictMode, useState } from "react";
import { installDom } from "@/tests/helpers/dom";
import * as api from "@/api/canvas";
import type { CanvasDetailDto } from "@/api/canvas/type";
import { draftStore } from "@/utils/canvas/draft-idb";
import { useCanvasOpening } from "@/hooks/use-canvas-opening";
import type { CanvasLockStatus } from "@/hooks/use-canvas-lock";

function Page({ initial }: { initial: CanvasLockStatus }) {
  const [status, setStatus] = useState(initial);
  const [id, setId] = useState("A");
  const { opened, error, retry, readOnly } = useCanvasOpening(id, status);
  return (
    <>
      <output>
        {error ? "failed" : (opened?.canvas.title ?? "pending")} {readOnly ? "view" : "edit"}
      </output>
      {error && (
        <button id="retry" onClick={retry}>
          重试
        </button>
      )}
      <button id="edit" onClick={() => setStatus("held")}>
        编辑
      </button>
      <button id="view" onClick={() => setStatus("waiting")}>
        只读
      </button>
      <button id="switch" onClick={() => setId("B")}>
        换画布
      </button>
    </>
  );
}
const canvas = (title: string) =>
  ({ id: title[0], title, version: 1, graph: { nodes: [], edges: [] } }) as CanvasDetailDto;

test("只读失败可重试，取得编辑权前不读草稿，编辑版到达前保持只读，失去锁保留画面", async () => {
  const dom = await installDom();
  localStorage.setItem("video_design_token", "h." + btoa(JSON.stringify({ user_id: 7 })) + ".s");
  const edit = Promise.withResolvers<CanvasDetailDto>();
  const get = spyOn(api, "getCanvas")
    .mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(canvas("A1"))
    .mockReturnValueOnce(edit.promise)
    .mockResolvedValueOnce(canvas("A3"));
  const load = spyOn(draftStore, "load").mockResolvedValue(null);
  const page = await dom.mount(<Page initial="waiting" />);
  const output = () => page.container.querySelector("output")?.textContent;
  const click = (id: string) => dom.click(page.container.querySelector("#" + id));
  try {
    expect(output()).toBe("failed view");
    await click("retry");
    expect(output()).toBe("failed view");
    await click("retry");
    expect(output()).toBe("A1 view");
    expect(load).not.toHaveBeenCalled();
    await click("edit");
    expect(output()).toBe("A1 view");
    await dom.act(async () => edit.resolve(canvas("A2")));
    expect(output()).toBe("A2 edit");
    expect(load).toHaveBeenCalledWith("7", "A");
    await click("view");
    expect(output()).toBe("A2 view");
    expect(get).toHaveBeenCalledTimes(4);
    await click("edit");
    expect(output()).toBe("A3 edit");
  } finally {
    await page.unmount();
    load.mockRestore();
    get.mockRestore();
    dom.restore();
  }
});

test("旧画布的慢响应不会覆盖新的画布，也不会清理旧草稿", async () => {
  const dom = await installDom();
  localStorage.setItem("video_design_token", "h." + btoa(JSON.stringify({ user_id: 7 })) + ".s");
  const first = Promise.withResolvers<CanvasDetailDto>();
  const get = spyOn(api, "getCanvas").mockImplementation(async (id) =>
    id === "A" ? first.promise : canvas("B"),
  );
  const load = spyOn(draftStore, "load").mockResolvedValue(null);
  const page = await dom.mount(
    <StrictMode>
      <Page initial="held" />
    </StrictMode>,
  );
  try {
    await dom.click(page.container.querySelector("#switch"));
    expect(page.container.querySelector("output")?.textContent).toBe("B edit");
    await dom.act(async () => first.resolve(canvas("A")));
    expect(page.container.querySelector("output")?.textContent).toBe("B edit");
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith("7", "B");
  } finally {
    await page.unmount();
    get.mockRestore();
    load.mockRestore();
    dom.restore();
  }
});

test("锁未确认时等待，加载中转为只读时应打开云端预览", async () => {
  const dom = await installDom();
  const edit = Promise.withResolvers<CanvasDetailDto>();
  const get = spyOn(api, "getCanvas")
    .mockReturnValueOnce(edit.promise)
    .mockResolvedValueOnce(canvas("A1"));
  const page = await dom.mount(<Page initial="checking" />);
  try {
    expect(get).not.toHaveBeenCalled();
    await dom.click(page.container.querySelector("#edit"));
    await dom.click(page.container.querySelector("#view"));
    await dom.act(async () => edit.reject(new Error("stale")));
    expect(page.container.querySelector("output")?.textContent).toBe("A1 view");
  } finally {
    await page.unmount();
    get.mockRestore();
    dom.restore();
  }
});
