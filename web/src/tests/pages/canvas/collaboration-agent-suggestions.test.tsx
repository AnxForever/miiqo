import { expect, mock, spyOn, test } from "bun:test";
import i18n from "i18next";
import { useState } from "react";

import type { CanvasAgentSuggestion } from "@/api/canvas/collaboration";
import { installDom } from "@/tests/helpers/dom";
import { ApiError } from "@/utils/requests/request";
import service from "@/utils/requests/service";

test("Miiqo Agent 建议冲突后重新比较，以新版本提交同一条建议", async () => {
  const dom = await installDom();
  const { CollaborationAgentSuggestions } =
    await import("@/pages/canvas/collaboration-agent-suggestions");
  const item: CanvasAgentSuggestion = {
    id: "suggestion",
    revision: 8,
    available: true,
    fields: [{ recordId: "node", field: "data.prompt", current: "旧稿", proposed: "建议稿" }],
  };
  const get = spyOn(service, "get")
    .mockResolvedValueOnce([item])
    .mockResolvedValueOnce([
      { ...item, revision: 9, fields: [{ ...item.fields[0], current: "网页新稿" }] },
    ]);
  const post = spyOn(service, "post")
    .mockRejectedValueOnce(new ApiError("冲突", 30001, 409))
    .mockResolvedValueOnce({ status: "applied", revision: 10 });
  let applied = 0;
  const view = await dom.mount(
    <CollaborationAgentSuggestions
      canvasId="canvas"
      epoch={1}
      open
      setOpen={() => {}}
      onApply={() => applied++}
    />,
  );
  const apply = () =>
    dom.act(async () => {
      const button = [...dom.win.document.querySelectorAll("button")].find(
        (candidate) => candidate.textContent === "应用建议",
      );
      expect(button).toBeDefined();
      button?.click();
    });
  try {
    expect(dom.win.document.body.textContent).toContain("旧稿");
    await apply();
    expect(applied).toBe(0);
    expect(dom.win.document.body.textContent).toContain("网页新稿");
    await apply();
    expect(applied).toBe(1);
    expect(post.mock.calls.map((call) => call[1])).toEqual([
      { epoch: 1, revision: 8, apply: true },
      { epoch: 1, revision: 9, apply: true },
    ]);
    expect(dom.win.document.body.textContent).toContain("没有待处理的建议");
  } finally {
    await view.unmount();
    post.mockRestore();
    get.mockRestore();
    dom.restore();
  }
});

test("Miiqo Agent 建议展示节点名称，重复点击只处理一次，切到英文不会重新拉取旧建议", async () => {
  const dom = await installDom();
  const { CollaborationAgentSuggestions } =
    await import("@/pages/canvas/collaboration-agent-suggestions");
  const item: CanvasAgentSuggestion = {
    id: "a",
    revision: "9007199254741011",
    available: true,
    fields: [
      { recordId: "n1", field: "data.prompt", current: "黄昏", proposed: "橙色天光映照水面" },
    ],
  };
  const get = spyOn(service, "get").mockResolvedValue([
    item,
    { ...item, id: "b", available: false },
  ]);
  const request = Promise.withResolvers<{ status: "applied"; revision: number }>();
  const post = spyOn(service, "post").mockReturnValue(request.promise);
  const applied = mock(() => {});
  const locate = mock(() => true);
  const close = mock(() => {});
  const view = await dom.mount(
    <CollaborationAgentSuggestions
      canvasId="c"
      epoch={1}
      open
      setOpen={close}
      onApply={applied}
      labels={new Map([["n1", "落日镜头"]])}
      locate={locate}
    />,
  );
  const find = (value: string) =>
    [...document.querySelectorAll("button")].filter((b) => b.textContent === value);
  try {
    expect(document.body.textContent).toContain("落日镜头");
    expect(document.body.textContent).toContain("Miiqo Agent 建议");
    expect(document.body.textContent).not.toContain("data.prompt");
    await dom.act(async () => {
      await i18n.changeLanguage("en-US");
    });
    expect(get).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("Miiqo suggests");
    expect(document.body.textContent).not.toContain("我的草稿");
    expect(find("Apply suggestion")[1]?.disabled).toBe(true);
    const apply = find("Apply suggestion")[0];
    const dismiss = find("Dismiss")[0];
    const focus = find("Locate node")[0];
    expect(focus).toBeDefined();
    await dom.act(async () => {
      apply.click();
      apply.click();
      dismiss.click();
    });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][1]).toEqual({ epoch: 1, revision: item.revision, apply: true });
    expect(find("Dismiss")[0].disabled).toBe(true);
    expect(focus.isConnected).toBe(true);
    expect(focus.disabled).toBe(true);
    await dom.act(async () => {
      request.resolve({ status: "applied", revision: 12 });
    });
    expect(applied).toHaveBeenCalledTimes(1);
    expect(find("Apply suggestion")).toHaveLength(1);
    expect(find("Apply suggestion")[0].disabled).toBe(true);
  } finally {
    await view.unmount();
    get.mockRestore();
    post.mockRestore();
    await i18n.changeLanguage("zh-CN");
    dom.restore();
  }
});

test("建议列表加载失败能重试，撤权后不再显示原稿，关闭后的迟到回执不刷新新画布", async () => {
  const dom = await installDom();
  const { CollaborationAgentSuggestions } =
    await import("@/pages/canvas/collaboration-agent-suggestions");
  const item: CanvasAgentSuggestion = {
    id: "a",
    revision: 9,
    available: true,
    fields: [{ recordId: "clip", field: "data.label", current: "原始内容", proposed: "新的标题" }],
  };
  const get = spyOn(service, "get")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue([item]);
  const late = Promise.withResolvers<{ status: "applied"; revision: number }>();
  const post = spyOn(service, "post")
    .mockRejectedValueOnce(new ApiError("forbidden", "HTTP_403", 403))
    .mockReturnValueOnce(late.promise);
  const applied = mock(() => {});
  function Host() {
    const [name, setName] = useState("old");
    return (
      <>
        <button onClick={() => setName("other")}>切换</button>
        <CollaborationAgentSuggestions
          canvasId={name}
          epoch={1}
          open
          setOpen={() => {}}
          onApply={applied}
        />
      </>
    );
  }
  const view = await dom.mount(<Host />);
  const click = (text: string) =>
    dom.click([...document.querySelectorAll("button")].find((b) => b.textContent === text));
  try {
    await click("刷新建议");
    expect(document.body.textContent).toContain("原始内容");
    expect(document.body.textContent).not.toContain("无法读取");
    await click("应用建议");
    expect(document.body.textContent).not.toContain("原始内容");
    expect(document.body.textContent).toContain("无权处理");
    await click("刷新建议");
    await click("应用建议");
    await click("切换");
    await dom.act(async () => {
      late.resolve({ status: "applied", revision: 10 });
    });
    expect(applied).not.toHaveBeenCalled();
  } finally {
    await view.unmount();
    post.mockRestore();
    get.mockRestore();
    dom.restore();
  }
});
