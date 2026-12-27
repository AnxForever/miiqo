import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ExportPanel } from "@/pages/drama/workspace/final/export-dialog";
import type { ExportPhase, ExportSummary } from "@/pages/drama/workspace/final/export-flow";

const noop = () => {};
const summary: ExportSummary = {
  durationMs: 20000,
  main: 2,
  overlay: 1,
  audio: 2,
  text: 1,
  skipped: ["片段 02"],
  posterUrl: "/thumb/a.jpg",
};
const render = (phase: ExportPhase, over: Partial<Parameters<typeof ExportPanel>[0]> = {}) =>
  renderToStaticMarkup(
    <ExportPanel
      phase={phase}
      composeProgress={40}
      summary={summary}
      fileName="闯入者-第1集.mp4"
      ratio="9:16"
      fresh={false}
      spec={{ shortSide: 1080, fps: 30, quality: "high" }}
      onSpecChange={noop}
      onStart={noop}
      onRetry={noop}
      onDownload={noop}
      onClose={noop}
      {...over}
    />,
  );

describe("导出弹窗：导出单", () => {
  test("列出文件名、时长、比例、格式、包含的内容和封面", () => {
    const html = render({ kind: "idle" });
    for (const text of [
      "闯入者-第1集.mp4",
      "00:20",
      "9:16",
      "MP4",
      "H.264",
      "主轨 2 段",
      "叠加 1 段",
      "音频 2 段",
      "字幕 1 条",
    ]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('src="/thumb/a.jpg"');
  });

  test("有会被跳过的待采用片段时提前提示", () => {
    expect(render({ kind: "idle" })).toContain("片段 02");
    expect(render({ kind: "idle" }, { summary: { ...summary, skipped: [] } })).not.toContain(
      "跳过",
    );
  });

  test("主按钮始终是「导出」；成片已是最新时标明直接下载、不重新合成", () => {
    const normal = render({ kind: "idle" });
    expect(normal).toMatch(/<button[^>]*>.*?导出<\/button>/s);
    expect(normal).not.toContain("开始导出");
    expect(normal).not.toContain("与上次导出一致");
    const fresh = render({ kind: "idle" }, { fresh: true });
    expect(fresh).toContain("与上次导出一致");
    expect(fresh).not.toContain(">下载<");
  });

  test("导出设置：分辨率、帧率、画质三组单选，当前规格选中，分辨率旁显示像素尺寸", () => {
    const html = render({ kind: "idle" });
    expect(html).toContain('aria-label="导出设置"');
    for (const group of ["分辨率", "帧率", "画质"]) {
      expect(html).toContain(`role="radiogroup" aria-label="${group}"`);
    }
    for (const option of ["720P", "1080P", "2K", "24", "25", "30", "标准", "高", "极高"]) {
      expect(html).toContain(`>${option}<`);
    }
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*>1080P</);
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*>30</);
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*>高</);
    expect(html).toContain("1080 × 1920");
  });
});

describe("导出弹窗：进度和结果", () => {
  test("合成中显示本次任务返回的实际百分比，可以转到后台", () => {
    const html = render({ kind: "composing" });
    expect(html).toMatch(/role="progressbar"[^>]*aria-valuenow="40"/);
    expect(html).toContain("40%");
    for (const step of ["保存时间线", "合成视频", "下载成片"]) expect(html).toContain(step);
    expect(html).toContain('data-state="done"');
    expect(html).toContain('data-state="active"');
    expect(html).toContain("后台运行");
    expect(html).not.toContain("开始导出");
  });

  test("完成：显示完成和文件名，可以再次下载", () => {
    const html = render({ kind: "done", url: "/final.mp4" });
    expect(html).toContain("导出完成");
    expect(html).toContain("闯入者-第1集.mp4");
    expect(html).toContain("再次下载");
  });

  test("失败：显示原因，失败的那一步标出来，可以重试", () => {
    const html = render({ kind: "failed", at: "composing", message: "转码失败：素材无法解码" });
    expect(html).toContain("转码失败：素材无法解码");
    expect(html).toContain('data-state="failed"');
    expect(html).toContain("重试");
  });
});

test("等待合成、保存与下载都没有虚构百分比，失败仅显示对应步骤", () => {
  for (const kind of ["saving", "composing", "downloading"] as const) {
    const out = render({ kind }, { composeProgress: null });
    expect(out).toContain('role="progressbar"');
    expect(out).not.toContain("aria-valuenow");
    expect(out).not.toMatch(/>\d+%/);
    expect(out).toContain('data-slot="generation-motion"');
  }
  const failed = render({
    kind: "failed",
    at: "downloading",
    message: "连接异常",
    url: "/final.mp4",
  });
  expect(failed).toContain('role="alert"');
  expect(failed).not.toContain('role="progressbar"');
  expect(failed).toContain("重试下载");
  expect(failed).toContain('href="/final.mp4"');
});

test("已有成片的下载只显示下载步骤，查看者没有可修改规格或待合成片段提示", () => {
  const ready = render(
    { kind: "idle" },
    {
      readOnly: true,
      fresh: true,
      finalAsset: { durationMs: 8000, width: 720, height: 1280, thumbnailUrl: "/final.jpg" },
    },
  );
  expect(ready).toContain("00:08");
  expect(ready).toContain("720 × 1280");
  expect(ready).toContain("下载成片");
  expect(ready).toContain("/final.jpg");
  expect(ready).not.toContain("00:20");
  expect(ready).not.toContain("片段 02");
  expect(ready).not.toContain("radiogroup");
  const downloading = render({ kind: "downloading", direct: true }, { readOnly: true });
  expect(downloading).not.toContain("合成视频");
  expect(downloading).not.toContain("保存时间线");
});

test("英文导出单和失败状态使用相同的媒体信息和本地化操作", async () => {
  const { default: i18n } = await import("i18next");
  const language = i18n.language;
  try {
    await i18n.changeLanguage("en-US");
    const out = render({ kind: "idle" });
    expect(out).toContain("Resolution");
    expect(out).toContain("1080 × 1920");
    expect(out).toContain("Export");
    expect(render({ kind: "failed", at: "saving", message: "offline" })).toContain("Retry");
  } finally {
    await i18n.changeLanguage(language);
  }
});

test("规格方向键联动像素尺寸，每组只保留一个 tab 停靠点", async () => {
  const { installDom } = await import("@/tests/helpers/dom");
  const { useState } = await import("react");
  const { DEFAULT_SPEC } = await import("@/pages/drama/workspace/final/export-flow");
  const dom = await installDom();
  function Preview() {
    const [spec, set] = useState(DEFAULT_SPEC);
    return (
      <ExportPanel
        phase={{ kind: "idle" }}
        composeProgress={null}
        summary={summary}
        fileName="test.mp4"
        ratio="16:9"
        fresh={false}
        spec={spec}
        onSpecChange={set}
        onStart={noop}
        onRetry={noop}
        onDownload={noop}
        onClose={noop}
      />
    );
  }
  const page = await dom.mount(<Preview />);
  try {
    const radios = [...page.container.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    expect(radios.filter((b) => b.tabIndex === 0)).toHaveLength(3);
    await dom.act(() => {
      radios[1].dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ArrowRight" }));
    });
    expect(radios[2].getAttribute("aria-checked")).toBe("true");
    expect(page.container.textContent).toContain("2560 × 1440");
  } finally {
    await page.unmount();
    dom.restore();
  }
});

test("失去任务回执时提供重新获取入口，点击不会再次提交合成", async () => {
  const { installDom } = await import("@/tests/helpers/dom");
  const { mock } = await import("bun:test");
  const dom = await installDom();
  const check = mock(async () => {});
  const start = mock(() => {});
  const page = await dom.mount(
    <ExportPanel
      phase={{ kind: "composing", jobId: "1" }}
      composeProgress={null}
      summary={summary}
      fileName="export.mp4"
      ratio="4:3"
      fresh={false}
      spec={{ shortSide: 720, quality: "high", fps: 30 }}
      onSpecChange={noop}
      onStart={start}
      onClose={noop}
      onRetry={start}
      onDownload={noop}
      onRefresh={check}
    />,
  );
  try {
    const button = [...page.container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("重新读取结果"),
    );
    expect(button).toBeDefined();
    await dom.click(button);
    expect(check).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  } finally {
    await page.unmount();
    dom.restore();
  }
});
