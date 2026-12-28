import { expect, mock, test } from "bun:test";
import type { AgentApprovalDto, AgentAskQuestion } from "@/api/agent/type";
import type { AgentController } from "@/hooks/use-agent-controller";
import { installStaticMotionDom } from "@/tests/helpers/dom";

const choice = (id: string, labels: string[]): AgentAskQuestion => ({
  id,
  question: id,
  kind: "choice",
  required: true,
  options: labels.map((label) => ({ label })),
});
const ask = (questions: AgentAskQuestion[]): AgentApprovalDto => ({
  id: "approval",
  run_id: "run",
  kind: "ask",
  status: "pending",
  quote_credits: 0,
  decision: null,
  expires_at: "2099-01-01T00:00:00Z",
  payload: { question: "choose", kind: "choice", questions },
});
const trial = () =>
  ["story", "composition", "emotion", "pace", "overall"].map((id) =>
    choice(id, ["A", "B", "相当", "无法判断"]),
  );

test("五维盲投按题目标识回传，改选不多计，失败后保留原值", async () => {
  const dom = await installStaticMotionDom();
  const { ApprovalCard } = await import("@/pages/canvas/agent/approval-card");
  const decide = mock(async () => "failed" as const).mockRejectedValueOnce(new Error("offline"));
  const ctl = { decide } as unknown as AgentController;
  const view = await dom.mount(<ApprovalCard creative approval={ask(trial())} ctl={ctl} />);
  try {
    const inputs = Array.from(
      view.container.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
    );
    expect(inputs).toHaveLength(20);
    const submit = view.container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    for (const index of [0, 1, 6, 8, 15]) await dom.click(inputs[index]);
    expect(submit.disabled).toBe(true);
    await dom.click(inputs[17]);
    expect(submit.disabled).toBe(false);
    await dom.click(submit);
    expect(decide).toHaveBeenCalledWith(
      "approval",
      expect.objectContaining({
        decision: "approve",
        answers: trial().map(({ id }, i) => ({
          id,
          value: ["B", "相当", "A", "无法判断", "B"][i],
        })),
      }),
    );
    expect(view.container.querySelector('[role="alert"]')).not.toBeNull();
    expect(inputs[1]!.checked).toBe(true);
    expect(submit.disabled).toBe(false);
    await dom.click(submit);
    expect(decide).toHaveBeenCalledTimes(2);
  } finally {
    await view.unmount();
    await dom.flush(25);
    dom.restore();
  }
});

test("记忆卡只在确认后发出原始范围，旧问答和自填题继续使用原表单", async () => {
  const dom = await installStaticMotionDom();
  const { ApprovalCard } = await import("@/pages/canvas/agent/approval-card");
  const decide = mock(async () => "ok" as const);
  const ctl = { decide } as unknown as AgentController;
  const scope = choice("creative_preference", ["这张画布", "我的所有画布", "仅本次"]);
  const memory = ask([scope]);
  Object.assign(memory.payload, {
    creative_memory: {
      topic: "camera",
      value: "固定机位",
      canvas: "这张画布",
      personal: "我的所有画布",
    },
  });
  const ordinary = trial();
  ordinary[1]!.allow_custom = true;
  const view = await dom.mount(
    <>
      <section>
        <ApprovalCard creative approval={memory} ctl={ctl} />
      </section>
      <section>
        <ApprovalCard approval={memory} ctl={ctl} />
      </section>
      <section>
        <ApprovalCard creative approval={ask(ordinary)} ctl={ctl} />
      </section>
    </>,
  );
  try {
    const [card, legacy, extra] = view.container.querySelectorAll("section");
    expect(card!.querySelectorAll("input[type=radio]")).toHaveLength(3);
    expect(legacy!.querySelectorAll("[role=option]")).toHaveLength(3);
    expect(extra!.querySelector("[data-director-form]")).toBeNull();
    await dom.click(card!.querySelector("input"));
    expect(decide).not.toHaveBeenCalled();
    await dom.click(card!.querySelector("[type=submit]"));
    expect(decide).toHaveBeenCalledWith("approval", {
      decision: "approve",
      answer: "这张画布",
      answers: [{ id: "creative_preference", value: "这张画布" }],
    });
    expect(card!.querySelector<HTMLButtonElement>("[type=submit]")!.disabled).toBe(true);
    await dom.click(card!.querySelector("[type=submit]"));
    expect(decide).toHaveBeenCalledTimes(1);
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("普通画布可以调阅读密度、引用真实段落，收起详情仍可操作审批", async () => {
  const dom = await installStaticMotionDom();
  const { AgentPanel } = await import("@/pages/canvas/agent/agent-panel");
  const { useAgentSettings } = await import("@/store/agent-settings");
  const saved = useAgentSettings.getState();
  const send = mock(async () => false);
  const payload = ask(trial());
  const text = "## 第 1 镜\n\n远景\n\n## 第 2 镜\n\n琴声还在\n\n## 第 3 镜\n\n窗帘动了";
  const ctl = {
    scope: "canvas",
    draftKey: "draft",
    session: { id: "s", title: "雨天", mode: "all" },
    sessions: [],
    modelKey: "m",
    context: { tokens: 0, window: 32000 },
    timeline: [
      { type: "assistant", key: "a:r:0", seq: 7, text, streaming: false, thinking: "" },
      { type: "approval", key: "approval", approvalId: "approval" },
    ],
    state: { approvals: { approval: payload } },
    pending: payload,
    send,
  } as unknown as AgentController;
  const view = await dom.mount(
    <AgentPanel ctl={ctl} models={[]} selection={[]} nodes={[]} refNodes={[]} />,
  );
  try {
    const root = view.container;
    const reader = root.querySelector('[aria-label="阅读设置"]');
    expect(reader).not.toBeNull();
    await dom.click(reader);
    await dom.click(document.querySelector('[aria-label="大字"]'));
    await dom.click(document.querySelector('[aria-label="专注阅读"]'));
    await dom.click(reader);
    expect(root.querySelector("[data-reading-size=large]")).not.toBeNull();
    expect(root.querySelector("[data-director-form=trial]")).not.toBeNull();
    expect(root.querySelector('[aria-label="段落目录"]')).not.toBeNull();
    const p = Array.from(root.querySelectorAll("p")).find((el) => el.textContent === "琴声还在")!;
    const selection = dom.win.getSelection()!;
    const range = document.createRange();
    range.selectNodeContents(p);
    selection.removeAllRanges();
    selection.addRange(range);
    await dom.act(async () => {
      document.dispatchEvent(new Event("selectionchange"));
    });
    await dom.flush(30);
    await dom.click(root.querySelector('[aria-label="引用追问"]'));
    expect(root.querySelector('[aria-label="移除引用"]')).not.toBeNull();
    expect(send).not.toHaveBeenCalled();
    await dom.click(root.querySelector('[aria-label="移除引用"]'));
    expect(root.querySelector('[aria-label="移除引用"]')).toBeNull();
  } finally {
    await view.unmount();
    await dom.flush(25);
    useAgentSettings.setState(saved);
    dom.restore();
  }
});

test("同句重复时按可见文本偏移跨样式定位，引文里的节点示例不生成芯片", async () => {
  const dom = await installStaticMotionDom();
  const { quoteRange, readSelection, quoteMessage, splitQuote } =
    await import("@/utils/agent/reader");
  const { parseMessage } = await import("@/utils/agent/chips");
  const view = await dom.mount(
    <div data-reply-seq="42">
      <p>湖面的光</p>
      <p>
        <strong>湖面</strong>的光
      </p>
    </div>,
  );
  try {
    const source = view.container.firstElementChild as HTMLElement;
    const p = source.lastElementChild!;
    const range = document.createRange();
    range.selectNodeContents(p);
    const selection = dom.win.getSelection()!;
    selection.addRange(range);
    const quote = readSelection(view.container, selection)!.quote;
    expect(quote).toEqual({ seq: 42, offset: 4, text: "湖面的光" });
    expect(quoteRange(source, quote)?.startContainer).toBe(p.firstChild!.firstChild);
    expect(quoteRange(source, { ...quote, offset: 2 })).toBeUndefined();
    const example = { ...quote, text: "镜头\n@[名字](node:id)" };
    const sent = quoteMessage(example, "  再慢一点  ");
    expect(parseMessage(sent).every((p) => p.kind === "text")).toBe(true);
    expect(splitQuote(sent)).toEqual({ quote: example, body: "再慢一点" });
  } finally {
    await view.unmount();
    dom.restore();
  }
});

const panelController = (timeline: unknown[], extra: Record<string, unknown> = {}) =>
  ({
    scope: "canvas",
    draftKey: "s",
    session: { id: "s", title: "湖光", mode: "all" },
    sessions: [],
    modelKey: "model",
    context: { tokens: 1, window: 32000 },
    state: { feedback: {}, approvals: {}, runs: {} },
    timeline,
    ...extra,
  }) as unknown as AgentController;
const panelProps = { models: [], selection: [], nodes: [], refNodes: [] };

test("剧本回复的下一步建议会同时切到分镜模式", async () => {
  const dom = await installStaticMotionDom();
  const { MessageList } = await import("@/pages/canvas/agent/message-list");
  const prompt = mock(() => {});
  const ctl = panelController(
    [
      {
        type: "user",
        key: "user",
        text: "写剧本",
        steer: false,
        selection: [],
        attachments: [],
      },
      { type: "assistant", key: "assistant", text: "剧本内容", thinking: "", streaming: false },
      { type: "run-feedback", key: "feedback", runId: "run" },
    ],
    {
      currentMode: "script",
      state: { feedback: {}, approvals: {}, runs: { run: { status: "succeeded" } } },
    },
  );
  const view = await dom.mount(
    <MessageList
      ctl={ctl}
      showThinking={false}
      nodes={[]}
      refNodes={[]}
      reading={{ textSize: "normal", spacing: "relaxed", focusReading: false }}
      onPrompt={prompt}
      onQuote={() => {}}
      onScrolled={() => {}}
    />,
  );
  try {
    const button = Array.from(view.container.querySelectorAll("button")).find((item) =>
      item.textContent?.includes("拆成分镜"),
    );
    expect(button).not.toBeUndefined();
    await dom.click(button);
    expect(prompt).toHaveBeenCalledWith(
      "请把上面的方案按镜头拆分，列出景别、动作、时长和转场。",
      "storyboard",
    );
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("空画布的剧本拆分镜入口也会带上分镜模式", async () => {
  const dom = await installStaticMotionDom();
  const { AgentEmpty } = await import("@/pages/canvas/agent/agent-empty");
  const starter = mock(() => {});
  const view = await dom.mount(<AgentEmpty creative onStarter={starter} />);
  try {
    const button = Array.from(view.container.querySelectorAll("button")).find((item) =>
      item.textContent?.includes("剧本拆分镜"),
    );
    expect(button).not.toBeUndefined();
    await dom.click(button);
    expect(starter).toHaveBeenCalledWith("把选中的剧本拆成分镜", "storyboard");
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("手机虚拟键盘压缩可视区域时，Agent 面板会同步上移和缩短", async () => {
  const dom = await installStaticMotionDom();
  const { AgentPanel } = await import("@/pages/canvas/agent/agent-panel");
  const viewport = new dom.win.EventTarget() as EventTarget & {
    height: number;
    offsetTop: number;
    addEventListener: typeof EventTarget.prototype.addEventListener;
    removeEventListener: typeof EventTarget.prototype.removeEventListener;
  };
  viewport.height = 844;
  viewport.offsetTop = 0;
  Object.defineProperty(dom.win, "innerWidth", { configurable: true, value: 390 });
  Object.defineProperty(dom.win, "innerHeight", { configurable: true, value: 844 });
  Object.defineProperty(dom.win.document.documentElement, "clientHeight", {
    configurable: true,
    value: 844,
  });
  Object.defineProperty(dom.win, "visualViewport", { configurable: true, value: viewport });
  const view = await dom.mount(
    <AgentPanel ctl={panelController([])} models={[]} selection={[]} nodes={[]} refNodes={[]} />,
  );
  try {
    await dom.flush(20);
    const panel = view.container.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(Number.parseFloat(panel.style.height)).toBeCloseTo(692.08, 5);
    viewport.height = 400;
    await dom.act(async () => {
      viewport.dispatchEvent(new dom.win.Event("resize"));
    });
    await dom.flush(20);
    expect(panel.style.height).toBe("328px");
    expect(panel.style.bottom).toBe("444px");
  } finally {
    await view.unmount();
    await dom.flush(25);
    dom.restore();
  }
});

test("创作和短剧助手按当前模型与上下文显示单次预估，后台助手不计费", async () => {
  const dom = await installStaticMotionDom();
  const { AgentPanel } = await import("@/pages/canvas/agent/agent-panel");
  const { useModelsStore } = await import("@/store/models");
  const { defaultCapabilities } = await import("@/utils/admin/model-template");
  const saved = useModelsStore.getState();
  const capabilities = { ...defaultCapabilities("agent"), context: { window: 1000, output: 3 } };
  const models = [{ key: "model", name: "Test", vision: true, context_window: 1000 }];
  useModelsStore.setState({
    byKind: {
      agent: {
        status: "ready",
        loadedAt: Date.now(),
        models: [
          {
            key: "model",
            label: "Test",
            kind: "agent",
            capabilities,
            pricing: { billing: "token", token: { in: 1000000, out: 2000000 } },
          },
        ],
      },
    },
  });
  const ctl = panelController([]);
  const view = await dom.mount(
    <>
      <AgentPanel {...panelProps} models={models} ctl={ctl} />
      <AgentPanel
        {...panelProps}
        models={models}
        ctl={{ ...ctl, currentMode: "drama", context: { tokens: 6, window: 1000 } }}
        variant="embedded"
      />
      <AgentPanel
        {...panelProps}
        models={models}
        ctl={{ ...ctl, scope: "admin", currentMode: "admin" }}
        variant="embedded"
      />
    </>,
  );
  try {
    const amounts = [...view.container.querySelectorAll('[data-slot="agent-cost"]')];
    expect(amounts.map((item) => item.textContent)).toEqual(["约7/次", "约12/次"]);
  } finally {
    await view.unmount();
    await dom.flush(25);
    useModelsStore.setState(saved, true);
    dom.restore();
  }
});

test("引用回复使用渲染后的正文，来源变动时不会错跳，返回时保留草稿", async () => {
  const dom = await installStaticMotionDom();
  const { AgentPanel } = await import("@/pages/canvas/agent/agent-panel");
  const { splitQuote } = await import("@/utils/agent/reader");
  const send = mock(async (_message: string) => false);
  const ctl = panelController(
    [
      {
        type: "assistant",
        key: "a:r:0",
        seq: 15,
        text: "## 湖边\n\n保留**两秒**空镜",
        streaming: false,
        thinking: "",
      },
      { type: "run-feedback", key: "fb", runId: "r" },
    ],
    { send },
  );
  const view = await dom.mount(<AgentPanel ctl={ctl} {...panelProps} />);
  try {
    const root = view.container;
    const source = root.querySelector<HTMLElement>("[data-reply-seq]")!;
    const target = () => root.querySelector<HTMLElement>('[aria-label="回到引用原文"]');
    await dom.click(root.querySelector('[aria-label="引用回复"]'));
    expect(target()?.title).toBe(source.textContent!.trim());
    await dom.click(target());
    await dom.click(root.querySelector('[aria-label="回到追问"]'));
    expect(target()).not.toBeNull();
    await dom.click(root.querySelector('[aria-label="记住偏好"]'));
    const editor = root.querySelector<HTMLElement>('[role="textbox"]')!;
    const enter = (options: KeyboardEventInit) =>
      dom.act(async () => {
        editor.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
            ...options,
          }),
        );
      });
    await enter({ isComposing: true });
    await enter({ shiftKey: true });
    expect(send).not.toHaveBeenCalled();
    await enter({});
    expect(send).toHaveBeenCalledTimes(1);
    expect(splitQuote(send.mock.calls[0]![0])?.quote.text).toBe(source.textContent!.trim());
    expect(target()).not.toBeNull();
    source.querySelector("strong")!.textContent = "三秒";
    await dom.click(target());
    expect(root.querySelector('[aria-label="回到追问"]')).toBeNull();
  } finally {
    await view.unmount();
    await dom.flush(25);
    dom.restore();
  }
});

test("盲投预览只联动同轮最近的 A/B 表，提交后可按题目回看", async () => {
  const dom = await installStaticMotionDom();
  const { ReactFlowProvider } = await import("@xyflow/react");
  const { MessageList } = await import("@/pages/canvas/agent/message-list");
  const { ApprovalRow } = await import("@/pages/canvas/agent/approval-row");
  const pending = ask(trial());
  const pair = {
    kind: "summary",
    tone: "info",
    title: "节奏对照",
    rows: [
      { label: "A", value: "停一秒" },
      { label: "B", value: "停三秒" },
    ],
    notes: [],
    sources: [],
  };
  const card = { type: "card", card: pair, runId: "run" };
  const state = {
    approvals: {
      approval: pending,
      history: {
        ...pending,
        id: "history",
        status: "approved",
        decision: {
          answers: trial()
            .map(({ id, question }, index) => ({ id, question, answer: index === 4 ? "B" : "A" }))
            .reverse(),
        },
      },
    },
  };
  const ctl = panelController(
    [
      { ...card, key: "previous" },
      { ...card, key: "active" },
      { ...card, runId: "other", key: "elsewhere" },
      { type: "approval", key: "approval", approvalId: pending.id },
    ],
    { state, pending },
  );
  const view = await dom.mount(
    <ReactFlowProvider>
      <MessageList
        ctl={ctl}
        showThinking={false}
        nodes={[]}
        refNodes={[]}
        reading={{ textSize: "normal", spacing: "relaxed", focusReading: true }}
        onPrompt={() => {}}
        onQuote={() => {}}
        onScrolled={() => {}}
      />
      <ApprovalRow approvalId="history" ctl={ctl} creative />
    </ReactFlowProvider>,
  );
  try {
    const root = view.container;
    const sides = root.querySelectorAll("[data-pair-side]");
    expect(sides).toHaveLength(2);
    expect(sides[0]!.closest("[data-entry]")?.getAttribute("data-entry")).toBe("active");
    const radio = root.querySelector<HTMLInputElement>('input[value="B"]')!;
    await dom.act(async () => {
      radio.focus();
    });
    expect(root.querySelector("[data-preview-vote=B]")).not.toBeNull();
    await dom.act(async () => {
      radio.blur();
    });
    expect(root.querySelector("[data-preview-vote=B]")).toBeNull();
    expect(root.querySelector("summary")?.textContent).toContain("B");
    expect(root.querySelectorAll("details dd")).toHaveLength(5);
    expect(root.textContent).not.toContain("原版");
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("记忆回执只在服务端确认时报告范围，仅本次和遗忘的含义不同", async () => {
  const dom = await installStaticMotionDom();
  const { ApprovalRow } = await import("@/pages/canvas/agent/approval-row");
  const memory = (answer: string, value: string | null, scope?: string) => {
    const canvas = value === null ? "忘记画布偏好" : "这张画布";
    const skip = value === null ? "保留" : "仅本次";
    const data = ask([choice("creative_preference", [canvas, skip])]);
    Object.assign(data.payload, { creative_memory: { topic: "camera", value, canvas } });
    return {
      ...data,
      status: "approved",
      decision: { answer, ...(scope && { creative_memory: { scope, value, topic: "camera" } }) },
    };
  };
  const approvals = {
    saved: memory("这张画布", "固定机位", "canvas"),
    once: memory("仅本次", "固定机位"),
    forget: memory("忘记画布偏好", null, "canvas"),
    keep: memory("保留", null),
    legacy: memory("这张画布", "旧偏好"),
  };
  const ctl = panelController([], { state: { approvals } });
  const view = await dom.mount(
    <>
      {Object.keys(approvals).map((key) => (
        <section key={key}>
          <ApprovalRow approvalId={key} ctl={ctl} creative />
        </section>
      ))}
    </>,
  );
  try {
    const rows = Array.from(view.container.querySelectorAll("section"), (s) => s.textContent);
    expect(rows[0]).toContain("已记住");
    expect(rows[0]).toContain("固定机位");
    expect(rows[1]).toContain("仅本次");
    expect(rows[2]).toContain("已忘记");
    expect(rows[3]).toContain("保留");
    expect(rows[4]).not.toContain("已记住");
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("预算用尽只能追加后续跑，提交期间禁止连点", async () => {
  const dom = await installStaticMotionDom();
  const { AgentPanel } = await import("@/pages/canvas/agent/agent-panel");
  let finish = () => {};
  const resume = mock(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const ctl = panelController(
    [{ type: "status", status: "budget_exhausted", runId: "r", key: "t" }],
    {
      state: { runs: { r: { status: "budget_exhausted" } }, events: [] },
      resume,
    },
  );
  const view = await dom.mount(<AgentPanel ctl={ctl} {...panelProps} />);
  try {
    const buttons = Array.from(view.container.querySelectorAll("button"));
    expect(buttons.some((b) => b.textContent === "继续")).toBe(false);
    const add = buttons.find((b) => b.textContent?.includes("追加 20 根胡萝卜"))!;
    await dom.click(add);
    expect(resume).toHaveBeenCalledWith("r", 20);
    expect(add.disabled).toBe(true);
    await dom.act(async () => finish());
    expect(add.disabled).toBe(false);
  } finally {
    finish();
    await view.unmount();
    await dom.flush(25);
    dom.restore();
  }
});

test("普通画布的超时只允许重新编辑，短剧和嵌入界面沿用各自入口", async () => {
  const dom = await installStaticMotionDom();
  const { AgentPanel } = await import("@/pages/canvas/agent/agent-panel");
  const ctl = panelController(
    [
      {
        type: "status",
        status: "timeout",
        runId: "r",
        key: "t",
        title: "运行超时",
        hint: "可以继续，或换个说法重试",
      },
    ],
    {
      state: {
        runs: { r: { status: "timeout" } },
        events: [{ type: "message.user", run_id: "r", data: { text: "写一个镜头" } }],
      },
    },
  );
  const view = await dom.mount(
    <>
      <AgentPanel ctl={ctl} {...panelProps} />
      <AgentPanel ctl={{ ...ctl, currentMode: "drama" }} {...panelProps} />
      <AgentPanel ctl={ctl} {...panelProps} variant="embedded" />
    </>,
  );
  try {
    const root = view.container;
    expect(root.querySelectorAll('[aria-label="阅读设置"]')).toHaveLength(1);
    expect(root.textContent).not.toContain("可以继续，或换个说法重试");
    expect(root.textContent).toContain("可编辑原消息后重试");
    const buttons = Array.from(root.querySelectorAll("button"));
    expect(buttons.some((b) => b.textContent === "继续")).toBe(false);
    await dom.click(buttons.find((b) => b.textContent === "重新编辑"));
    expect(root.querySelector('[role="textbox"]')?.textContent).toContain("写一个镜头");
  } finally {
    await view.unmount();
    await dom.flush(25);
    dom.restore();
  }
});

test("读到一半时换字号、补历史和收到新段同时出现，仍对齐原来的句子并能返回首条未读", async () => {
  const dom = await installStaticMotionDom();
  const { useState } = await import("react");
  const { AgentPanel } = await import("@/pages/canvas/agent/agent-panel");
  const { useAgentSettings } = await import("@/store/agent-settings");
  const saved = useAgentSettings.getState();
  const message = (seq: number) => ({
    type: "assistant",
    key: "a" + seq,
    seq,
    text: "镜头" + seq,
    streaming: false,
    thinking: "",
  });
  function Sample() {
    const [step, setStep] = useState(0);

    const ctl = panelController(
      (step === 0 ? [2] : step === 1 ? [1, 2, 3] : [1, 2, 3, 4]).map(message),
    );
    return (
      <>
        <button data-next="" onClick={() => setStep(step + 1)}>
          下一页
        </button>
        <AgentPanel ctl={ctl} {...panelProps} />
      </>
    );
  }
  const view = await dom.mount(<Sample />);
  try {
    const list = view.container.querySelector<HTMLElement>("[data-agent-list]")!;
    const start = list.querySelector<HTMLElement>("[data-entry]")!;
    const sentence = start.querySelector("p")!;
    Object.defineProperties(list, {
      scrollHeight: {
        get: () => (list.querySelectorAll("[data-entry]").length === 1 ? 900 : 1400),
      },
      clientHeight: { value: 350 },
    });
    Object.defineProperty(start, "offsetTop", {
      get: () => (list.firstElementChild!.firstElementChild === start ? 0 : 220),
    });
    sentence.getBoundingClientRect = () =>
      new dom.win.DOMRect(
        0,
        300 + start.offsetTop - list.scrollTop + (list.dataset.readingSize === "large" ? 40 : 0),
        130,
        80,
      );
    await dom.act(async () => {
      list.scrollTop = 270;
      list.dispatchEvent(new Event("scroll"));
    });
    await dom.act(async () => {
      useAgentSettings.getState().patch({ textSize: "large" });
    });
    expect(list.scrollTop).toBe(310);
    await dom.click(view.container.querySelector("[data-next]"));
    expect(list.scrollTop).toBe(530);
    await dom.click(view.container.querySelector("[data-next]"));
    const firstNew = list.querySelector<HTMLElement>('[data-entry="a3"]')!;
    firstNew.getBoundingClientRect = () => new dom.win.DOMRect(0, 300, 240, 100);
    const jump = view.container.querySelector('[aria-label="新回复"]');
    expect(jump).not.toBeNull();
    await dom.click(jump);
    expect(list.scrollTop).toBe(818);
  } finally {
    await view.unmount();
    await dom.flush(25);
    useAgentSettings.setState(saved);
    dom.restore();
  }
});

test("当前普通画布的模式跟随会话，首次建会话、后续运行与新草稿分别取值", async () => {
  const dom = await installStaticMotionDom();
  const { useAgentController } = await import("@/hooks/use-agent-controller");
  const { mockAgentApi } = await import("@/tests/helpers/agent-api");
  const { useAgentStore } = await import("@/store/agent");
  const { useCreditsStore } = await import("@/store/credits");
  const { useEffect } = await import("react");
  const old = useAgentStore.getState();
  const oldCredits = useCreditsStore.getState();
  const create = mock(async (canvas_id: string, { mode }: { mode: string }) => ({
    id: "trial",
    title: "分镜",
    canvas_id,
    mode,
  }));
  const start = mock(async (session_id: string, _request: unknown) => ({
    id: "r",
    session_id,
    status: "succeeded",
  }));
  const restore = mockAgentApi({
    listAgentSessions: async () => [],
    createAgentSession: create,
    startAgentRun: start,
    getAgentHistory: async () => ({ events: [], has_more: false }),
    getAgentWatches: async () => [],
  });
  useCreditsStore.setState({ refresh: async () => {} });
  const live: { current?: AgentController } = {};
  const models = [{ key: "m", name: "示例", vision: true, context_window: 32000 }];
  function Probe() {
    const ctl = useAgentController({ canvasId: "film", models });
    useEffect(() => {
      live.current = ctl;
    });
    return null;
  }
  const view = await dom.mount(<Probe />);
  try {
    await dom.act(async () => live.current!.chooseMode!("storyboard"));
    const key = live.current!.draftKey;
    await dom.act(async () => {
      await live.current!.send("搭建分镜");
    });
    expect(create).toHaveBeenCalledWith("film", { mode: "storyboard", model_key: "m" });
    expect(start).toHaveBeenCalledWith("trial", expect.objectContaining({ mode: "storyboard" }));
    expect(live.current!.draftKey).toBe(key);
    await dom.act(async () => live.current!.chooseMode!("prompt"));
    await dom.act(async () => {
      await live.current!.send("写提示词");
    });
    expect(start).toHaveBeenLastCalledWith("trial", expect.objectContaining({ mode: "prompt" }));
    expect(create).toHaveBeenCalledTimes(1);
    const session = live.current!.session;
    await dom.act(async () => live.current!.newSession());
    expect(live.current!.currentMode).toBe("all");
    await dom.act(async () => live.current!.openSession(session));
    expect(live.current!.currentMode).toBe("prompt");
  } finally {
    await view.unmount();
    restore();
    useCreditsStore.setState(oldCredits);
    useAgentStore.setState(old);
    dom.restore();
  }
});

test("在同一画布收起面板又打开，恢复草稿、引文和阅读位置", async () => {
  const dom = await installStaticMotionDom();
  const { useState } = await import("react");
  const { AgentPanel } = await import("@/pages/canvas/agent/agent-panel");
  const ctl = panelController([
    { type: "assistant", key: "a", seq: 42, text: "雨声先入画。", streaming: false, thinking: "" },
    { type: "run-feedback", runId: "run", key: "feedback" },
  ]);
  function Preview() {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button data-toggle="" onClick={() => setOpen((value) => !value)}>
          切换
        </button>
        <AgentPanel {...panelProps} open={open} ctl={ctl} />
      </>
    );
  }
  const view = await dom.mount(<Preview />);
  try {
    const node = (s: string) => view.container.querySelector<HTMLElement>(s);
    await dom.click(node('[aria-label="记住偏好"]'));
    const draft = node('[role="textbox"]')!.textContent;
    const list = node("[data-agent-list]")!;
    Object.defineProperties(list, { scrollHeight: { value: 920 }, clientHeight: { value: 360 } });
    await dom.act(async () => {
      list.scrollTop = 160;
      list.dispatchEvent(new Event("scroll"));
    });
    await dom.click(node("[data-toggle]"));
    await dom.flush(30);
    expect(node("[role=dialog]")).toBeNull();
    await dom.click(node("[data-toggle]"));
    expect(node("[role=textbox]")?.textContent).toBe(draft);
    expect(node('[aria-label="回到引用原文"]')?.title).toBe("雨声先入画。");
    expect(node("[data-agent-list]")?.scrollTop).toBe(160);
  } finally {
    await view.unmount();
    await dom.flush(25);
    dom.restore();
  }
});

test("新回复超过一屏时停在首行，继续流式输出也不会把第一行卷走", async () => {
  const dom = await installStaticMotionDom();
  const { useState } = await import("react");
  const { MessageList } = await import("@/pages/canvas/agent/message-list");
  const reading = { textSize: "normal", spacing: "relaxed", focusReading: false } as const;
  function Stream() {
    const [length, setLength] = useState(1);
    const replies = [
      { type: "assistant", key: "first", seq: 1, text: "上一轮", thinking: "", streaming: false },
    ];
    if (length > 1)
      replies.push({
        type: "assistant",
        key: "second",
        seq: 2,
        text: "长镜头".repeat(length),
        thinking: "",
        streaming: true,
      });
    return (
      <>
        <button data-more="" onClick={() => setLength((n) => n + 1)}>
          下一段
        </button>
        <MessageList
          ctl={panelController(replies)}
          reading={reading}
          showThinking={false}
          nodes={[]}
          refNodes={[]}
          onQuote={() => {}}
          onPrompt={() => {}}
          onScrolled={() => {}}
        />
      </>
    );
  }
  const view = await dom.mount(<Stream />);
  try {
    const list = view.container.querySelector<HTMLElement>("[data-agent-list]")!;
    const proto = dom.win.HTMLElement.prototype;
    const old = Object.getOwnPropertyDescriptor(proto, "offsetHeight")!;
    Object.defineProperties(list, { scrollHeight: { value: 1150 }, clientHeight: { value: 340 } });
    Object.defineProperty(proto, "offsetHeight", {
      configurable: true,
      get() {
        return this.dataset.entry === "second" ? 650 : 0;
      },
    });
    const rect = proto.getBoundingClientRect;
    proto.getBoundingClientRect = function () {
      return this.dataset.entry === "second"
        ? new dom.win.DOMRect(0, 500 - list.scrollTop, 320, 650)
        : rect.call(this);
    };
    try {
      await dom.click(view.container.querySelector("[data-more]"));
      expect(list.scrollTop).toBe(488);
      await dom.click(view.container.querySelector("[data-more]"));
      expect(list.scrollTop).toBe(488);
    } finally {
      Object.defineProperty(proto, "offsetHeight", old);
      proto.getBoundingClientRect = rect;
    }
  } finally {
    await view.unmount();
    dom.restore();
  }
});
