import { expect, mock, spyOn, test } from "bun:test";

import i18n from "i18next";
import { installDom } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

test("版本活动显示作者与变更类型，定位当前仍存在的节点", async () => {
  const dom = await installDom();
  const { CanvasVersionHistory } = await import("@/pages/canvas/collaboration-history");
  const createdAt = "2026-11-26T18:00:00Z";
  const get = spyOn(service, "get").mockResolvedValue({
    entries: [
      {
        revision: 12,
        authorId: "abcd",
        authorUsername: "小林",
        createdAt,
        targets: [{ id: "n1", kind: "node", action: "update" }],
      },
      { revision: 11, createdAt, targets: [{ id: "n2", kind: "node", action: "delete" }] },
      {
        revision: 10,
        authorId: "deleted-cafe",
        createdAt: "2026-11-24T18:00:00Z",
        targets: [],
      },
    ],
  });
  const locate = mock(() => true);
  const adapter = createCanvasCollaborationAdapters({ canvasId: "c1", getEpoch: () => 3 }).history;
  const view = await dom.mount(
    <CanvasVersionHistory canvasId="c1" epoch={3} locate={locate} adapter={adapter} />,
  );
  try {
    expect(view.container.textContent).toContain("版本 12");
    expect(view.container.textContent).toContain("小林");
    expect(view.container.textContent).toContain("账号不可用");
    expect(view.container.textContent).not.toMatch(/abcd|cafe/);
    expect(view.container.textContent).toContain("系统写入");
    expect(view.container.textContent).not.toContain("预览版本");
    expect(view.container.querySelectorAll("h3")).toHaveLength(2);
    const summary = view.container.querySelector("summary");
    expect(summary?.textContent).toContain("修改了 1 个节点");
    expect(summary?.querySelector("time")?.dateTime).toBe(createdAt);
    await dom.click(summary);
    await dom.click(view.container.querySelector('[aria-label="定位节点 n1"]'));
    expect(locate).toHaveBeenCalledWith("n1");
    expect(view.container.querySelector('[aria-label="定位节点 n2"]')).toBeNull();
  } finally {
    await view.unmount();
    get.mockRestore();
    dom.restore();
  }
});

test("所有者可预览历史并确认另存，重试使用同一操作标识", async () => {
  const dom = await installDom();
  const { CanvasVersionHistory } = await import("@/pages/canvas/collaboration-history");
  const get = spyOn(service, "get")
    .mockResolvedValueOnce({
      entries: [{ revision: 12, createdAt: "2026-11-26T18:00:00Z", targets: [] }],
    })
    .mockResolvedValueOnce({
      id: "c1",
      title: "历史画布",
      revision: 12,
      payload_json: {
        nodes: [{ id: "n1", type: "text", position: { x: 0, y: 0 }, data: {} }],
        edges: [],
      },
    });
  const post = spyOn(service, "post")
    .mockRejectedValueOnce(new Error("连接中断"))
    .mockResolvedValueOnce({ id: "copy1" });
  const openCopy = mock();
  const adapter = createCanvasCollaborationAdapters({ canvasId: "c1", getEpoch: () => 3 }).history;
  const view = await dom.mount(
    <CanvasVersionHistory
      canvasId="c1"
      epoch={3}
      locate={() => true}
      openCopy={openCopy}
      adapter={adapter}
    />,
  );
  const button = (name: string) =>
    [...view.container.querySelectorAll("button")].find((item) => item.textContent === name);
  try {
    await dom.click(button("预览版本"));
    expect(get.mock.calls[1]?.[0]).toBe("/canvas/c1/collaboration/history/12");
    expect(view.container.textContent).toContain("版本 12 · 只读预览");
    await dom.act(async () => {
      await i18n.changeLanguage("en-US");
    });
    try {
      expect(view.container.textContent).toContain("1 node · 0 connections");
    } finally {
      await dom.act(async () => {
        await i18n.changeLanguage("zh-CN");
      });
    }
    await dom.click(button("另存到我的作品"));
    expect(view.container.textContent).toContain("当前协作画布及成员权限保持不变");
    expect(post).not.toHaveBeenCalled();
    await dom.click(button("确认另存"));
    expect(view.container.textContent).toContain("另存失败");
    await dom.click(button("重新另存"));
    const first = post.mock.calls[0];
    expect(first?.[0]).toBe("/canvas/c1/collaboration/history/12/copy");
    expect(first?.[1]).toMatchObject({ epoch: 3, opId: expect.any(String) });
    expect(post.mock.calls[1]?.[1]).toEqual(first?.[1]);
    await dom.click(button("打开个人副本"));
    expect(openCopy).toHaveBeenCalledWith("copy1");
  } finally {
    await view.unmount();
    get.mockRestore();
    post.mockRestore();
    dom.restore();
  }
});
import { createCanvasCollaborationAdapters } from "@/hooks/use-canvas-collaboration-adapters";

test("从预览返回时保留展开行、滚动位置和焦点，刷新失败保留上次列表", async () => {
  const dom = await installDom();
  const { CanvasVersionHistory } = await import("@/pages/canvas/collaboration-history");
  const row = {
    revision: 7,
    createdAt: "2026-12-01T00:00:00Z",
    targets: [{ id: "main", kind: "node", action: "update" }],
  };
  const get = spyOn(service, "get")
    .mockResolvedValueOnce({ entries: [row] })
    .mockResolvedValueOnce({
      id: "c1",
      title: "回家的列车",
      revision: 7,
      payload_json: { nodes: [], edges: [] },
    })
    .mockRejectedValueOnce(new Error("offline"));
  const adapter = createCanvasCollaborationAdapters({ canvasId: "c1", getEpoch: () => 1 }).history;
  const view = await dom.mount(
    <CanvasVersionHistory
      canvasId="c1"
      epoch={1}
      locate={() => true}
      openCopy={() => {}}
      adapter={adapter}
      nodeLabels={new Map([["main", "最后一班车"]])}
    />,
  );
  const find = (label: string) =>
    [...view.container.querySelectorAll("button")].find((item) => item.textContent === label);
  try {
    await dom.click(view.container.querySelector("summary"));
    const list = () => view.container.querySelector<HTMLElement>('[aria-label="版本活动列表"]')!;
    list().scrollTop = 184;
    await dom.click(find("预览版本"));
    expect(view.container.textContent).toContain("回家的列车");
    await dom.click(find("返回版本列表"));
    await dom.flush(24);
    expect(view.container.querySelector("details")?.open).toBeTrue();
    expect(list().scrollTop).toBe(184);
    expect(document.activeElement === find("预览版本")).toBeTrue();
    expect(view.container.textContent).toContain("最后一班车");
    await dom.click(find("刷新"));
    expect(view.container.textContent).toContain("版本 7");
    expect(view.container.querySelector("[role=alert]")).toBeTruthy();
  } finally {
    get.mockRestore();
    await view.unmount();
    dom.restore();
  }
});

test("历史翻页合并重叠版本，权限丢失清掉历史和预览", async () => {
  const dom = await installDom();
  const { ApiError } = await import("@/utils/requests/request");
  const { CanvasVersionHistory } = await import("@/pages/canvas/collaboration-history");
  const row = (revision: number) => ({ revision, createdAt: "", targets: [] });
  const get = spyOn(service, "get")
    .mockResolvedValueOnce({ entries: [row(6), row(5)], before: 5 })
    .mockResolvedValueOnce({ entries: [row(5), row(4)] })
    .mockRejectedValueOnce(new ApiError("无权访问", 30018, 403));
  const adapter = createCanvasCollaborationAdapters({ canvasId: "c1", getEpoch: () => 1 }).history;
  const view = await dom.mount(
    <CanvasVersionHistory canvasId="c1" epoch={1} locate={() => false} adapter={adapter} />,
  );
  const find = (label: string) =>
    [...view.container.querySelectorAll("button")].find((item) => item.textContent === label);
  try {
    await dom.click(find("加载更早的版本"));
    expect(view.container.querySelectorAll("details")).toHaveLength(3);
    await dom.click(find("刷新"));
    expect(view.container.querySelectorAll("details")).toHaveLength(0);
    expect(view.container.textContent).toContain("已无法访问");
  } finally {
    get.mockRestore();
    await view.unmount();
    dom.restore();
  }
});
