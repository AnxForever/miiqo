import { expect, spyOn, test } from "bun:test";
import { installDom } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";
import { ApiError } from "@/utils/requests/request";

test("提及提醒按顺序定位节点，刷新后保留已读进度并清理失权的提醒", async () => {
  const dom = await installDom();
  const { CanvasMentionNotice } = await import("@/pages/canvas/collaboration-mentions");
  const followed: string[] = [];
  const items = [
    { id: "first", nodeId: "shot-a" },
    { id: "second", nodeId: "shot-b" },
  ];
  let authorized = true;
  const get = spyOn(service, "get").mockImplementation(async (_route, query) => {
    if (!authorized) throw new ApiError("已撤权", "HTTP_404", 404);
    return { items: query && "after" in query && query.after === "first" ? items.slice(1) : items };
  });
  const open = (id: string) => followed.push(id);
  const adapter = createCanvasCollaborationAdapters({ canvasId: "c1", getEpoch: () => 3 }).mentions;
  const mount = () =>
    dom.mount(<CanvasMentionNotice canvasId="c1" epoch={3} open={open} adapter={adapter} />);
  let view = await mount();
  try {
    await dom.flush();
    const notice = () => view.container.querySelector('button[aria-label^="查看提及提醒"]');
    expect(notice()?.textContent).toBe("2");
    await dom.click(notice());
    expect(followed).toEqual(["shot-a"]);
    expect(notice()?.textContent).toBe("1");
    await view.unmount();
    view = await mount();
    expect(get.mock.calls.at(-1)?.[1]).toEqual({ epoch: 3, after: "first" });
    expect(notice()?.textContent).toBe("1");
    authorized = false;
    await dom.act(async () => window.dispatchEvent(new window.Event("focus")));
    expect(notice()).toBeNull();
  } finally {
    await view.unmount();
    get.mockRestore();
    dom.restore();
  }
});
import { createCanvasCollaborationAdapters } from "@/hooks/use-canvas-collaboration-adapters";

test("定位失败和评论未加载期间保留提醒，读到评论后才推进；不同画布和代数的已读进度分开", async () => {
  const dom = await installDom();
  const { CanvasMentionNotice } = await import("@/pages/canvas/collaboration-mentions");
  const { useState } = await import("react");
  let exists = false;
  let opened = 0;
  let read: (() => void) | undefined;
  let denied = false;
  const adapter = {
    list: async (after?: string) => {
      if (denied) throw new ApiError("撤销", "HTTP_403", 403);
      return { items: after ? [] : [{ id: "item", nodeId: "n1" }] };
    },
  };
  function Host() {
    const [epoch, setEpoch] = useState(1);
    return (
      <>
        <button id="switch" onClick={() => setEpoch(2)}>
          切换
        </button>
        <CanvasMentionNotice
          canvasId="test"
          epoch={epoch}
          adapter={adapter}
          open={() => {
            opened++;
          }}
          locate={() => exists}
          onTarget={(target) => {
            read = target.onSeen;
          }}
        />
      </>
    );
  }
  const view = await dom.mount(<Host />);
  const button = () => view.container.querySelector('[aria-label^="查看提及提醒"]');
  try {
    await dom.click(button());
    expect(opened).toBe(0);
    expect(button()).toBeTruthy();
    exists = true;
    await dom.click(button());
    expect(opened).toBe(1);
    expect(button()).toBeTruthy();
    await dom.act(async () => read?.());
    expect(button()).toBeNull();
    await dom.click(view.container.querySelector("#switch"));
    expect(button()).toBeTruthy();
    denied = true;
    await dom.act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(button()).toBeNull();
  } finally {
    await view.unmount();
    dom.restore();
  }
});
