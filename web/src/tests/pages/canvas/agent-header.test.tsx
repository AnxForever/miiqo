import { expect, mock, test } from "bun:test";
import i18n from "i18next";
import type { AgentController } from "@/hooks/use-agent-controller";
import { installStaticMotionDom } from "@/tests/helpers/dom";

test("历史入口可用键盘改名，中文选词和取消都不提交，回车及紧随的失焦只保存一次", async () => {
  const dom = await installStaticMotionDom();
  const { AgentHeader } = await import("@/pages/canvas/agent/agent-header");
  const rename = mock(async (_name: string) => {});
  const stop = mock(() => {});
  const session = { id: "arrival", title: "电车进站" };
  const ctl = { sessions: [session], session, rename, busy: true } as unknown as AgentController;
  const view = await dom.mount(
    <div
      onKeyDown={(e) => {
        if (e.key === "Escape") stop();
      }}
    >
      <AgentHeader
        ctl={ctl}
        title={session.title}
        docked
        canDock
        scrolled={false}
        onToggleDock={() => {}}
      />
    </div>,
  );
  const history = () => view.container.querySelector<HTMLElement>("button[aria-label^='历史会话']");
  const edit = async () => {
    await dom.click(history());
    const action = document.querySelector('[aria-label="重命名当前对话"]');
    expect(action).not.toBeNull();
    await dom.click(action);
    const input = view.container.querySelector<HTMLInputElement>('input[aria-label="会话标题"]')!;
    expect(document.activeElement).toBe(input);
    return input;
  };
  try {
    const first = await edit();
    await dom.type(first, "等车");
    await dom.act(async () => {
      first.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }),
      );
    });
    expect(rename).not.toHaveBeenCalled();
    expect(view.container.querySelector("input")).toBe(first);
    await dom.act(async () => {
      first.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(stop).not.toHaveBeenCalled();
    expect(rename).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(history());
    const second = await edit();
    await dom.type(second, "  暮色中的车站  ");
    await dom.act(async () => {
      second.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      second.blur();
    });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(rename).toHaveBeenCalledWith("暮色中的车站");
    expect(document.activeElement).toBe(history());
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("加载失败使用米可兔，英文重试按钮只触发一次", async () => {
  const dom = await installStaticMotionDom();
  const { AgentLoading } = await import("@/pages/canvas/agent/agent-loading");
  const retry = mock(() => {});
  await i18n.changeLanguage("en-US");
  const view = await dom.mount(<AgentLoading failed onRetry={retry} />);
  try {
    expect(view.container.querySelector('img[data-brand="miiqo"]')).not.toBeNull();
    expect(view.container.textContent).toContain("Retry");
    await dom.click(view.container.querySelector("button"));
    expect(retry).toHaveBeenCalledTimes(1);
  } finally {
    await view.unmount();
    await i18n.changeLanguage("zh-CN");
    dom.restore();
  }
});

test("切换会话时分别保留草稿和文档，发送成功只清除发出时的内容", async () => {
  const dom = await installStaticMotionDom();
  const { useState } = await import("react");
  const { AgentPanel } = await import("@/pages/canvas/agent/agent-panel");
  const { mockAgentApi } = await import("@/tests/helpers/agent-api");
  const { useAgentController } = await import("@/hooks/use-agent-controller");
  const { useAgentStore } = await import("@/store/agent");
  const { spyOn } = await import("bun:test");
  const api = await import("@/api/asset");
  const upload = spyOn(api, "uploadAsset").mockResolvedValue({
    id: "asset",
    url: "/files/demo",
    mimeType: "text/plain",
  } as never);
  const before = useAgentStore.getState();
  const list = ["day", "night"].map((id) => ({ id, canvas_id: "story", title: id, mode: "all" }));
  const restore = mockAgentApi({
    listAgentSessions: async () => list,
    getAgentHistory: async () => ({ events: [], has_more: false }),
    getAgentWatches: async () => [],
  });
  let finish!: (ok: boolean) => void;
  const send = mock(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
  );
  function Demo() {
    const [models] = useState([{ key: "a", name: "Studio", vision: true, context_window: 32000 }]);
    const ctl = useAgentController({ models, canvasId: "story", initialSessionId: "night" });
    return (
      <AgentPanel
        variant="embedded"
        branded
        ctl={{ ...ctl, send }}
        models={models}
        selection={[]}
        nodes={[]}
        refNodes={[]}
      />
    );
  }
  const view = await dom.mount(<Demo />);
  const history = () => view.container.querySelector("button[aria-label^='历史会话']");
  const switchTo = async (title: string) => {
    await dom.click(history());
    await dom.click(
      [...document.querySelectorAll('[data-slot="popover-content"] button')].find(
        (button) => button.textContent === title,
      ),
    );
    expect(history()?.textContent).toContain(title);
  };
  const starter = (title: string) =>
    [...view.container.querySelectorAll("button")].find((b) => b.textContent?.includes(title));
  const draft = () => view.container.querySelector('[role="textbox"]')?.textContent;
  const attach = async (name: string) => {
    await dom.click(view.container.querySelector('[aria-label="添加附件"]'));
    const field = document.querySelector<HTMLInputElement>('input[type="file"][accept*=".txt"]')!;
    Object.defineProperty(field, "files", {
      value: [new File(["镜头"], name, { type: "text/plain" })],
      configurable: true,
    });
    await dom.act(async () => {
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  try {
    expect(history()?.textContent).toContain("night");
    await dom.click(starter("剧本拆分镜"));
    const original = draft();
    expect(original).toContain("剧本");
    await attach("夜景.md");
    expect(upload).toHaveBeenCalledTimes(1);
    await switchTo("day");
    expect(draft()).toBe("");
    expect(view.container.textContent).not.toContain("夜景.md");
    await dom.click(starter("人物资产清单"));
    const other = draft();
    await switchTo("night");
    expect(draft()).toBe(original);
    expect(view.container.textContent).toContain("夜景.md");
    await dom.click(view.container.querySelector('[aria-label="发送"]'));
    expect(send).toHaveBeenCalledWith(original, [{ asset_id: "asset" }]);
    await dom.click(starter("按场景整理画布"));
    const next = draft();
    await attach("补充.md");
    await dom.act(async () => {
      finish(true);
    });
    expect(draft()).toBe(next);
    expect(view.container.textContent).not.toContain("夜景.md");
    expect(view.container.textContent).toContain("补充.md");
    await switchTo("day");
    expect(draft()).toBe(other);
  } finally {
    await view.unmount();
    await dom.flush(15);
    upload.mockRestore();
    restore();
    useAgentStore.setState(before);
    dom.restore();
  }
});
