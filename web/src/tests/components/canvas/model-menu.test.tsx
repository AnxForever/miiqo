import { afterAll, beforeAll, expect, test } from "bun:test";

import type { NodeModelOption } from "@/components/canvas/node-prompt-input";
import { installDom, type DomEnv } from "@/tests/helpers/dom";

let dom: DomEnv;

const MODELS: NodeModelOption[] = [{ id: "omni-flash-1.2", label: "omni-flash-1.2", credits: 3 }];

beforeAll(async () => {
  dom = await installDom();
});

afterAll(() => dom.restore());

/** 打开模型下拉，返回菜单弹层的朝向 */
async function openMenuSide(element: React.ReactElement): Promise<string | null> {
  const mounted = await dom.mount(element);
  try {
    await dom.click(mounted.container.querySelector('[aria-label="选择模型"]'));
    await dom.flush();
    return (
      document.querySelector('[data-slot="dropdown-menu-content"]')?.getAttribute("data-side") ??
      null
    );
  } finally {
    await mounted.unmount();
  }
}

test("画布生成面板的模型菜单向上展开，贴着屏幕底部时不会超出", async () => {
  const { NodePromptInput } = await import("@/components/canvas/node-prompt-input");
  const side = await openMenuSide(
    <NodePromptInput
      value=""
      onValueChange={() => {}}
      models={MODELS}
      modelId="omni-flash-1.2"
      onModelChange={() => {}}
    />,
  );
  expect(side).toBe("top");
});
test("画布的当前模型和菜单选项都能从带前缀的模型标识恢复品牌", async () => {
  const { ModelMenu } = await import("@/components/canvas/model-menu");
  const model = { id: "channel/muse-video-2", label: "视频模型", credits: 3 };
  const view = await dom.mount(
    <ModelMenu models={[model]} model={model} onModelChange={() => {}} />,
  );
  try {
    const trigger = view.container.querySelector('[aria-label="选择模型"]');
    expect(trigger?.querySelector('[data-vendor="muse"] img')).toBeTruthy();
    await dom.click(trigger);
    await dom.flush();
    expect(
      document.querySelector('[role="menuitemradio"] [data-vendor="muse"] img'),
    ).not.toBeNull();
  } finally {
    await view.unmount();
  }
});

test("模型菜单不指定方向时仍向下展开，给角色详情等其它位置用", async () => {
  const { ModelMenu } = await import("@/components/canvas/model-menu");
  const side = await openMenuSide(
    <ModelMenu models={MODELS} model={MODELS[0]} onModelChange={() => {}} />,
  );
  expect(side).toBe("bottom");
});

test("模型菜单可以指定向上展开", async () => {
  const { ModelMenu } = await import("@/components/canvas/model-menu");
  const side = await openMenuSide(
    <ModelMenu models={MODELS} model={MODELS[0]} onModelChange={() => {}} side="top" />,
  );
  expect(side).toBe("top");
});
