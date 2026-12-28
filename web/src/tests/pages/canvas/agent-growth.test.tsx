import { test, expect, mock, spyOn } from "bun:test";
import { installStaticMotionDom } from "@/tests/helpers/dom";
import type { GrowthBook, AgentEventDto } from "@/api/agent/type";
import { emptySession, applyAgentEvent } from "@/utils/agent/session-state";
import { buildTimeline } from "@/utils/agent/timeline";

const book: GrowthBook = {
  revision: "v1",
  preferences: [
    {
      scope: "canvas",
      topic: "camera",
      value: "固定机位",
      source: "chat",
      updatedAt: 1700030000000,
    },
    {
      scope: "personal",
      topic: "camera",
      value: "手持镜头",
      source: "manual",
      updatedAt: 1700030000000,
    },
  ],
  methods: [
    {
      key: "first",
      name: "以物代人",
      wins: 3,
      losses: 1,
      ties: 0,
      active: false,
      scores: [],
      examples: [
        {
          title: "雨巷",
          result: "loss",
          observation: "镜头拖沓",
          when: "追逐场面",
          boundary: "动势强",
        },
      ],
    },
    {
      key: "second",
      name: "留白",
      wins: 3,
      losses: 0,
      ties: 0,
      active: true,
      scores: [],
      examples: [],
    },
  ],
  recent: [
    {
      status: "succeeded",
      rating: 1,
      undone: false,
      failures: 0,
      completed: 2,
      generated: 2,
      generationErrors: 0,
      visualTargets: 2,
      inspected: 1,
    },
  ],
};

test("成长手册读取两种范围，编辑保留冲突草稿，遗忘需确认", async () => {
  const dom = await installStaticMotionDom();
  const { GrowthBookDialog } = await import("@/pages/canvas/agent/growth-book");
  const { ReactFlowProvider } = await import("@xyflow/react");
  const api = await import("@/api/agent");
  const get = spyOn(api, "getGrowthBook").mockResolvedValue(book);
  const update = spyOn(api, "updateGrowthBook")
    .mockRejectedValueOnce({ status: 409 })
    .mockResolvedValue({ ...book, revision: "v2", preferences: book.preferences.slice(1) });
  const view = await dom.mount(
    <ReactFlowProvider>
      <GrowthBookDialog canvasId="a" open onClose={() => {}} onPrompt={() => {}} />
    </ReactFlowProvider>,
  );
  try {
    await dom.flush(25);
    const action = (label: string) =>
      Array.from(document.querySelectorAll("button")).find(
        (b) => b.getAttribute("aria-label") === label || b.textContent === label,
      );
    expect(get).toHaveBeenCalledWith("a");
    expect(document.body.textContent).toContain("本画布已覆盖");
    await dom.click(action("编辑 固定机位"));
    await dom.type(document.querySelector("textarea"), "低机位固定");
    await dom.click(action("保存偏好"));
    expect(update).toHaveBeenCalledWith("a", {
      action: "save",
      value: "低机位固定",
      topic: "camera",
      scope: "canvas",
      revision: "v1",
    });
    expect(document.querySelector("textarea")?.value).toBe("低机位固定");
    await dom.click(action("取消"));
    await dom.click(action("忘记 固定机位"));
    expect(update).toHaveBeenCalledTimes(1);
    await dom.click(action("确认忘记"));
    expect(update).toHaveBeenLastCalledWith("a", {
      action: "forget",
      topic: "camera",
      scope: "canvas",
      revision: "v1",
    });
    expect(document.body.textContent).not.toContain("本画布已覆盖");
  } finally {
    await view.unmount();
    get.mockRestore();
    update.mockRestore();
    dom.restore();
  }
});
test("导演经验按证据搜索，展示反例，复盘追问只填入草稿", async () => {
  const dom = await installStaticMotionDom();
  const { GrowthBookDialog } = await import("@/pages/canvas/agent/growth-book");
  const { ReactFlowProvider } = await import("@xyflow/react");
  const api = await import("@/api/agent");
  const get = spyOn(api, "getGrowthBook").mockResolvedValue(book);
  const draft = mock(() => {});
  const view = await dom.mount(
    <ReactFlowProvider>
      <GrowthBookDialog canvasId="a" open onClose={() => {}} onPrompt={draft} />
    </ReactFlowProvider>,
  );
  try {
    await dom.flush(20);
    const button = (name: string) =>
      Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes(name));
    await dom.click(button("导演经验"));
    await dom.type(document.querySelector('input[type="search"]'), "追逐");
    expect(document.body.textContent).toContain("以物代人");
    expect(document.body.textContent).not.toContain("留白");
    await dom.click(document.querySelector("summary"));
    expect(document.body.textContent).toContain("镜头拖沓");
    await dom.click(button("近期复盘"));
    expect(document.body.textContent).toContain("1 / 2");
    await dom.click(button("检查未验收画面"));
    expect(draft).toHaveBeenCalledTimes(1);
  } finally {
    await view.unmount();
    get.mockRestore();
    dom.restore();
  }
});
test("复盘可逐项定位，待查看画面生成节点引用草稿，已撤销的画面只读", async () => {
  const dom = await installStaticMotionDom();
  const { GrowthBookDialog } = await import("@/pages/canvas/agent/growth-book");
  const { ReactFlowProvider } = await import("@xyflow/react");
  const api = await import("@/api/agent");
  const at = 1700030000000;
  const item = { kind: "video", nodeId: "shot", label: "推门", settledAt: at } as const;
  const report = {
    ...book.recent[0]!,
    endedAt: at,
    outputs: [
      { ...item, label: "雨巷", state: "viewed", viewedAt: at + 8000 },
      { ...item, state: "pending" },
      { ...item, label: "屋檐", state: "failed" },
    ],
  } satisfies GrowthBook["recent"][number];
  const get = spyOn(api, "getGrowthBook").mockResolvedValue({
    ...book,
    recent: [report, { ...report, undone: true, endedAt: at - 1000 }],
  });
  const draft = mock(() => {});
  const close = mock(() => {});
  const view = await dom.mount(
    <ReactFlowProvider
      initialNodes={[
        { id: "shot", position: { x: 0, y: 0 }, data: { kind: "video", label: "推门" } },
      ]}
    >
      <GrowthBookDialog canvasId="a" open onClose={close} onPrompt={draft} />
    </ReactFlowProvider>,
  );
  try {
    await dom.flush(20);
    const byLabel = (name: string) =>
      Array.from(document.querySelectorAll("button")).find(
        (b) => b.getAttribute("aria-label") === name || b.textContent === name,
      );
    await dom.click(byLabel("近期复盘"));
    const records = document.querySelectorAll("details");
    expect(records.length).toBe(2);
    expect(records[0]!.open).toBe(true);
    expect(records[1]!.querySelector("button")).toBeNull();
    expect(records[0]!.textContent).toContain("已查看");
    expect(records[0]!.textContent).toContain("生成失败");
    expect(byLabel("定位 推门")).toBeDefined();
    expect(byLabel("检查 雨巷")).toBeUndefined();
    expect(draft).not.toHaveBeenCalled();
    await dom.click(byLabel("检查 推门"));
    expect(draft).toHaveBeenCalledWith(expect.stringContaining("@[推门](node:shot)"));
    expect(close).toHaveBeenCalledTimes(1);
  } finally {
    await view.unmount();
    get.mockRestore();
    dom.restore();
  }
});

test("撤回的插话在事件重放后不再排队，其他插话照常到达", () => {
  const state = [
    ["message.user", { text: "夜景", steer: true, id: "a" }],
    ["message.user", { text: "雨声", steer: true, id: "b" }],
    ["steer.withdrawn", { ids: ["a"] }],
    ["steer.read", { ids: ["b"] }],
  ]
    .map(
      ([type, data], index) =>
        ({
          session_id: "s",
          canvas_id: "c",
          run_id: "r",
          seq: index + 1,
          type,
          data,
          created_at: "2026-01-01T00:00:00Z",
        }) as AgentEventDto,
    )
    .reduce(applyAgentEvent, emptySession());
  expect(
    buildTimeline(state)
      .filter((t) => t.type === "user")
      .map((t) => t.text),
  ).toEqual(["雨声"]);
});

test("双视频使用较短片长，播放、拖动、停止和失败都同步", async () => {
  const dom = await installStaticMotionDom();
  const { SyncedVideos } = await import("@/components/canvas-workbench/shot-compare");
  const clip = (id: string) => ({
    id,
    mediaType: "video" as const,
    src: "/clip-" + id + ".mp4",
    label: id,
  });
  const view = await dom.mount(<SyncedVideos left={clip("A")} right={clip("B")} />);
  const clips = [...view.container.querySelectorAll("video")];
  try {
    expect(clips).toHaveLength(2);
    const plays = clips.map(() => mock(async () => {}));
    for (const [index, v] of clips.entries()) {
      v.play = plays[index]!;
      v.pause = mock(() => {});
      Object.defineProperty(v, "duration", { value: index === 0 ? 7 : 5 });
    }
    await dom.act(async () => {
      for (const v of clips) v.dispatchEvent(new Event("loadedmetadata"));
    });
    const slider = view.container.querySelector<HTMLInputElement>("[type=range]")!;
    expect(slider.max).toBe("5");
    await dom.type(slider, "2");
    expect(clips.map((v) => v.currentTime)).toEqual([2, 2]);
    await dom.click(view.container.querySelector('button[aria-label="同步播放"]'));
    expect(plays.map((f) => f.mock.calls.length)).toEqual([1, 1]);
    await dom.act(async () => {
      clips[1]!.dispatchEvent(new Event("waiting"));
    });
    expect(view.container.querySelector('[role="status"]')?.textContent).toContain("已同步暂停");
    await dom.click(view.container.querySelector('button[aria-label="同步播放"]'));
    await dom.act(async () => {
      clips[1]!.dispatchEvent(new Event("ended"));
    });
    expect(clips.map((v) => v.currentTime)).toEqual([5, 5]);
    expect(clips.every((v) => (v.pause as ReturnType<typeof mock>).mock.calls.length > 0)).toBe(
      true,
    );
    plays[1]!.mockRejectedValueOnce(new Error("blocked"));
    await dom.click(view.container.querySelector('button[aria-label="同步播放"]'));
    expect(clips.map((v) => v.currentTime)).toEqual([0, 0]);
    expect(view.container.querySelector('[role="alert"]')?.textContent).toContain("暂时无法播放");
  } finally {
    await view.unmount();
    dom.restore();
  }
});
test("插话撤回失败时保留原话，成功后才能放回草稿", async () => {
  const dom = await installStaticMotionDom();
  const api = await import("@/api/agent");
  const { SteerTray } = await import("@/pages/canvas/agent/steer-tray");
  const edit = mock(() => {});
  const drop = spyOn(api, "withdrawAgentInterjection")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({ id: "one", withdrawn: true });
  const view = await dom.mount(
    <SteerTray items={[{ key: "e", id: "one", runId: "r", text: "晚一点" }]} onEdit={edit} />,
  );
  try {
    const trigger = () => view.container.querySelector('[aria-label="撤回并编辑"]');
    await dom.click(trigger());
    expect(edit).not.toHaveBeenCalled();
    expect(view.container.textContent).toContain("晚一点");
    await dom.click(trigger());
    expect(edit).toHaveBeenCalledWith("晚一点");
    expect(drop).toHaveBeenLastCalledWith("r", "one");
  } finally {
    await view.unmount();
    drop.mockRestore();
    dom.restore();
  }
});

test("协作自动化按权限生成授权命令，限额必须合法，撤销要确认", async () => {
  const dom = await installStaticMotionDom();
  const { AutomationPanel } = await import("@/pages/cli/automation-panel");
  const api = await import("@/api/canvas/automation");
  const list = spyOn(api, "listAutomationKeys").mockResolvedValue([
    { id: "key1", canvasId: "ab12", scope: "read", expiresAt: "2099-01-01T00:00:00Z" },
  ]);
  const revoke = spyOn(api, "revokeAutomationKey").mockResolvedValue(undefined);
  const view = await dom.mount(<AutomationPanel />);
  try {
    const root = view.container;
    const action = (s: string) =>
      Array.from(root.querySelectorAll("button")).find((b) => b.textContent === s);
    const canvas = root.querySelector('input[type="text"]');
    await dom.type(canvas, "ab12 && echo");
    expect(root.textContent).not.toContain("vc canvas automation issue");
    await dom.type(canvas, "ab12");
    await dom.click(action("查看授权"));
    expect(list).toHaveBeenCalledWith("ab12");
    expect(root.textContent).toContain("--scope read");
    expect(root.textContent).toContain("vc canvas status ab12 --json");
    expect(root.textContent).not.toContain("vc status --json");
    expect(root.textContent).not.toContain("vc agent growth");
    await dom.click(action("可生成"));
    expect(root.textContent).not.toContain("vc canvas automation issue");
    await dom.type(root.querySelector('[aria-label="胡萝卜上限"]'), "30");
    expect(root.textContent).toContain("--budget-credits 30");
    expect(root.textContent).toContain("累计最多 30 根胡萝卜");
    await dom.click(action("撤销"));
    expect(revoke).not.toHaveBeenCalled();
    await dom.click(action("确认撤销"));
    expect(revoke).toHaveBeenCalledWith("ab12", "key1");
  } finally {
    await view.unmount();
    list.mockRestore();
    revoke.mockRestore();
    dom.restore();
  }
});
