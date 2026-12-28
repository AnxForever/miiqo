import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ModelLogo } from "@/components/model-logo";
import { ModelMenu } from "@/components/drama/video-model-menu";
import { defaultCapabilities } from "@/utils/admin/model-template";
import { installStaticMotionDom } from "@/tests/helpers/dom";

test("模型标志优先使用配置，其次识别标识与显示名，未知模型沿用首字头像", () => {
  const render = (modelKey: string, name: string, vendor?: string) =>
    renderToStaticMarkup(<ModelLogo modelKey={modelKey} name={name} vendor={vendor} />);
  expect(render("muse-video", "视频", "Google")).toContain('data-vendor="google"');
  expect(render("studio/gpt-image-2", "画图", "unknown")).toContain('data-vendor="openai"');
  expect(render("video-1", "Muse Video 2")).toContain('data-vendor="muse"');
  expect(render("channel/museum", "Museum")).toContain('data-slot="initial-avatar"');
});

test("常用标志直接显示，扩展厂商加载后替换占位且保留品牌名", async () => {
  const dom = await installStaticMotionDom();
  const view = await dom.mount(
    <>
      <ModelLogo name="GPT Image" vendor="openai" />
      <ModelLogo name="Muse" vendor="muse" />
      <ModelLogo name="Veo" vendor="google" />
    </>,
  );
  try {
    expect(view.container.querySelector('[data-vendor="openai"] img')).not.toBeNull();
    expect(view.container.querySelector('[data-vendor="muse"] img')).not.toBeNull();
    const google = view.container.querySelector('[data-vendor="google"]');
    expect(google?.getAttribute("aria-label")).toBe("Google");
    const deadline = Date.now() + 2000;
    while (!google?.querySelector("svg") && Date.now() < deadline) await dom.flush(10);
    expect(google?.querySelector("svg")).toBeTruthy();
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("短剧与营销共用的模型选择器在收起、展开和跟随默认时显示同一品牌", async () => {
  const dom = await installStaticMotionDom();
  const model = {
    key: "video-01",
    label: "Muse Video 2",
    kind: "video",
    capabilities: defaultCapabilities("video"),
    pricing: { billing: "per_call" as const, unit: 1 },
  };
  const view = await dom.mount(
    <ModelMenu
      models={[model]}
      loading={false}
      model={undefined}
      fallback={model}
      defaultLabel="跟随默认"
      kindName="视频"
      onPick={() => {}}
    />,
  );
  try {
    const trigger = view.container.querySelector("button");
    expect(trigger?.querySelector('[data-vendor="muse"] img')).toBeTruthy();
    await dom.click(trigger);
    const menu = dom.win.document.querySelector('[data-slot="popover-content"]');
    expect(menu?.querySelectorAll('[data-vendor="muse"] img')).toHaveLength(2);
    expect(menu?.textContent).toContain("Muse Video 2");
  } finally {
    await view.unmount();
    dom.restore();
  }
});
