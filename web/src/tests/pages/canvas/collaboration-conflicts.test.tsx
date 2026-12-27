import { afterAll, afterEach, beforeAll, expect, mock, test } from "bun:test";
import { useState } from "react";
import i18n from "i18next";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";
import { createTerminatedCanvasSession } from "@/hooks/canvas-session-factories";
import { createCanvasCapabilities } from "@/components/canvas-workbench/canvas-session";
import type { ConflictReview } from "@/utils/canvas/collaboration-session";

let dom: DomEnv;
let page: Awaited<ReturnType<DomEnv["mount"]>>;
const resolve = mock((_id: string, _mine: boolean, _rev?: number | string) => {});
const locate = mock((_id: string) => false);
const close = mock((_open: boolean) => {});
const panel = () => document.querySelector('[role="dialog"]')!;
const button = (label: string) =>
  [...panel().querySelectorAll("button")].find((item) => item.textContent === label)!;

function makeReview(value = "海边的灯塔", revision = 11): ConflictReview {
  const field = "data.prompt";
  const mine = "  海面的风吹过灯塔。\n第二个镜头向上。  ";
  const change = { kind: "node" as const, id: "first", fields: { [field]: mine } };
  return {
    batch: { opId: "local", epoch: 3, baseRevision: 10, changes: [change] },
    createdAt: Date.now(),
    sent: true,
    dependencies: [],
    reviewRevision: revision,
    rejected: true,
    comparisons: [{ kind: "node", id: "first", field, origin: "一座灯塔", mine, latest: value }],
  };
}

async function mount(review = makeReview()) {
  const { CollaborationDialogs } = await import("@/pages/canvas/collaboration-dialogs");
  const base = createTerminatedCanvasSession({ mode: "collaboration-editor", reason: "revoked" });
  function Workspace() {
    const [draft, setDraft] = useState(review);
    return (
      <>
        <button onClick={() => setDraft(makeReview("雨后灯塔", 12))}>新内容</button>
        <CollaborationDialogs
          session={{
            ...base,
            state: {
              ...base.state,
              title: "海岸线",
              ended: false,
              capabilities: createCanvasCapabilities(["edit-graph", "resolve-conflicts"]),
            },
            collaboration: {
              canvasId: "scene",
              epoch: 3,
              locateNode: locate,
              hasNode: () => true,
              finishRetirement: () => {},
            },
            conflicts: {
              open: () => {},
              drafts: [draft],
              resolve,
              undoResult: null,
              dismissUndo: () => {},
            },
          }}
          historyLabels={new Map([["first", "镜头一"]])}
          modeOpen={false}
          setModeOpen={() => {}}
          historyOpen={false}
          setHistoryOpen={() => {}}
          commentNode={null}
          setCommentNode={() => {}}
          conflictsOpen
          setConflictsOpen={close}
        />
      </>
    );
  }
  page = await dom.mount(<Workspace />);
}
beforeAll(async () => {
  dom = await installStaticMotionDom();
});
afterEach(async () => {
  await page.unmount();
  page.container.remove();
  await i18n.changeLanguage("zh-CN");
  resolve.mockClear();
  locate.mockClear();
  close.mockClear();
});
afterAll(() => dom.restore());

test("被拒绝的批次可看三份内容，定位失败保留面板；能原样复制草稿", async () => {
  const review = makeReview();
  await mount(review);
  for (const text of ["镜头一", "提示词", "一座灯塔", "海边的灯塔", "第二个镜头向上。"])
    expect(panel().textContent).toContain(text);
  expect(panel().textContent).not.toContain("data.prompt");
  await dom.click(button("定位节点"));
  expect(locate).toHaveBeenCalledWith("first");
  expect(close).not.toHaveBeenCalled();
  expect(panel().querySelector('[role="alert"]')).not.toBeNull();
  const copy = mock(async (_text: string) => {});
  Object.defineProperty(dom.win.navigator, "clipboard", {
    configurable: true,
    value: { writeText: copy },
  });
  try {
    await dom.click(panel().querySelector('[aria-label="复制我的草稿"]'));
    expect(copy).toHaveBeenCalledWith(review.comparisons![0].mine as string);
  } finally {
    Reflect.deleteProperty(dom.win.navigator, "clipboard");
  }
});

test("云端文字在对照中更新，需看新内容后才能应用，提交所见版本并防连点", async () => {
  await mount();
  await dom.click(page.container.querySelector("button"));
  expect(panel().textContent).toContain("雨后灯塔");
  expect(button("应用我的草稿").disabled).toBe(true);
  await dom.click(button("应用我的草稿"));
  expect(resolve).not.toHaveBeenCalled();
  await dom.click(button("已核对更新"));
  const apply = button("应用我的草稿");
  await dom.act(async () => {
    apply.click();
    apply.click();
  });
  expect(resolve.mock.calls).toEqual([["local", true, 12]]);
});

test("已删除的节点只允许取回文字或保留最新，空值和长内容妥善展示", async () => {
  const review = makeReview();
  review.expired = true;
  review.rejected = false;
  review.comparisons = [
    {
      kind: "node",
      id: "gone",
      field: "data.text",
      origin: "",
      mine: "A".repeat(800),
      latest: undefined,
      missing: true,
    },
  ];
  await i18n.changeLanguage("en-US");
  await mount(review);
  expect(panel().textContent).toContain("24 hours");
  expect(panel().textContent).toContain("A".repeat(800));
  expect(panel().textContent).toContain("Empty");
  expect(button("Apply my draft").disabled).toBe(true);
  expect(panel().querySelector('[aria-label="Copy my draft"]')).not.toBeNull();
  await dom.click(button("Keep latest"));
  expect(resolve.mock.calls).toEqual([["local", false]]);
});

test("坐标按轴展示，字段名本地化；更新语言不丢掉本次草稿", async () => {
  const review = makeReview();
  review.comparisons = [
    {
      kind: "node",
      id: "first",
      field: "position",
      origin: { x: 0, y: 0 },
      latest: { x: 1, y: 2 },
      mine: { x: 31.5, y: -22 },
    },
  ];
  await mount(review);
  expect(panel().textContent).toContain("位置");
  expect(panel().textContent).toContain("X 31.5");
  expect(panel().textContent).toContain("Y -22");
  expect(panel().textContent).not.toContain('{"x"');
  await dom.act(async () => {
    await i18n.changeLanguage("en-US");
  });
  expect(panel().textContent).toContain("Position");
  expect(button("Apply my draft").disabled).toBe(false);
});

test("两端文字很接近时只强调差异，比较保留完整表情和原文", async () => {
  const review = makeReview();
  review.comparisons = [
    {
      kind: "node",
      id: "first",
      field: "data.prompt",
      latest: "海边的👩🏻‍🎨在看日落",
      mine: "海边的👩🏽‍🎨在看日落",
    },
  ];
  await mount(review);
  expect(panel().querySelector('[data-version="latest"] mark')?.textContent).toBe("👩🏻‍🎨");
  expect(panel().querySelector('[data-version="draft"] mark')?.textContent).toBe("👩🏽‍🎨");
  expect(panel().textContent).toContain("海边的👩🏽‍🎨在看日落");
});

test("剪贴板恢复后再次复制，清掉失败提示并告知复制成功", async () => {
  await mount();
  const copy = mock(async (_text: string) => {}).mockRejectedValueOnce(new Error("denied"));
  Object.defineProperty(dom.win.navigator, "clipboard", {
    configurable: true,
    value: { writeText: copy },
  });
  try {
    const button = panel().querySelector<HTMLButtonElement>('[aria-label="复制我的草稿"]')!;
    await dom.click(button);
    expect(panel().textContent).toContain("复制失败");
    await dom.click(button);
    expect(panel().textContent).not.toContain("复制失败");
    expect(button.getAttribute("aria-label")).toContain("已复制");
  } finally {
    Reflect.deleteProperty(dom.win.navigator, "clipboard");
  }
});
