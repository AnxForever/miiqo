import { afterAll, afterEach, beforeAll, expect, mock, spyOn, test } from "bun:test";
import { useState } from "react";
import i18n from "i18next";
import { ReactFlowProvider } from "@xyflow/react";
import type { RecordDto, SubmitRecordResultDto } from "@/api/conversation/type";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";
import { makeTask, succeeded } from "@/tests/utils/tasks/fixtures";
import { useTasksStore } from "@/store/tasks";
import { useConversationRecordsStore } from "@/store/conversation-records";
import { useModelsStore } from "@/store/models";
import * as gateway from "@/utils/tasks/gateway";

let dom: DomEnv;
let page: Awaited<ReturnType<DomEnv["mount"]>> | undefined;
const initialTasks = useTasksStore.getState();
const initialModels = useModelsStore.getState();
const initialRecords = useConversationRecordsStore.getState();
const oldImage = Object.getOwnPropertyDescriptor(globalThis, "Image");
const record = (over: Partial<RecordDto> = {}): RecordDto => ({
  id: "r",
  conversationId: "c",
  kind: "image",
  modelId: "demo",
  input: { aspect_ratio: "16:9" },
  prompt: "山和海",
  count: 1,
  quoteCredits: 5,
  createdAt: "2026-12-20T08:00:00Z",
  tasks: [makeTask({ kind: "image" })],
  submitErrors: [],
  ...over,
});
const imageResult = (id = 1) =>
  succeeded({
    id,
    kind: "image",
    outputs: [{ media_type: "image", url: "/files/cloud.webp", asset_id: 11 }],
  });
const find = (selector: string) => page?.container.querySelector(selector);
const flash = () => find('[data-slot="generation-arrival"]');
const complete = async () => {
  const img = page!.container.querySelector("img")!;
  expect(img).not.toBeNull();
  await dom.act(async () => {
    img.dispatchEvent(new Event("load"));
  });
};
beforeAll(async () => {
  dom = await installStaticMotionDom();
  Object.defineProperty(globalThis, "Image", { value: dom.win.Image, configurable: true });
});
afterEach(async () => {
  await page?.unmount();
  page?.container.remove();
  page = undefined;
  useTasksStore.setState(initialTasks, true);
  useModelsStore.setState(initialModels, true);
  useConversationRecordsStore.setState(initialRecords, true);
  await i18n.changeLanguage("zh-CN");
});
afterAll(() => {
  if (oldImage) Object.defineProperty(globalThis, "Image", oldImage);
  else Reflect.deleteProperty(globalThis, "Image");
  dom.restore();
});

test("真实结果就绪后提示一次，重复推送、原图随后加载和浏览历史都不重播", async () => {
  const { ResultCell } = await import("@/components/conversation/result-cell");
  const preview = mock(() => {});
  const props = { index: 0, onPreview: preview, onRetry: () => {}, onUseAsRef: () => {} };
  const data = record();
  page = await dom.mount(<ResultCell record={data} {...props} />);
  expect(flash()).toBeNull();
  await dom.act(async () => {
    useTasksStore.getState().upsert(makeTask({ kind: "image", version: 3, status: "finalizing" }));
  });
  expect(page.container.textContent).toContain("正在保存图片");
  expect(flash()).toBeNull();
  await dom.act(async () => {
    useTasksStore.getState().upsert(imageResult());
  });
  expect(flash()).toBeNull();
  await complete();
  const result = flash();
  expect(result?.getAttribute("data-media")).toBe("image");
  expect(result?.textContent).toContain("图片已生成");
  await dom.act(async () => {
    useTasksStore.getState().upsert(imageResult());
    page!.container.querySelectorAll("img")[1]?.dispatchEvent(new Event("load"));
  });
  expect(flash() === result).toBe(true);
  await dom.click(find('[aria-label="查看大图"]'));
  expect(preview).toHaveBeenCalledTimes(1);
  await page.unmount();
  page.container.remove();
  page = await dom.mount(<ResultCell record={data} {...props} />);
  await complete();
  expect(flash()).toBeNull();
});

test("画布视频完成只在封面就绪时提示，取消后回到旧版本不提示", async () => {
  const { NodeVideoBody } = await import("@/components/canvas/node-video-body");
  function Node() {
    const [state, setState] = useState(0);
    return (
      <ReactFlowProvider>
        <button onClick={() => setState((n) => n + 1)}>下一步</button>
        <NodeVideoBody
          placeholder="生成"
          mediaType="video"
          taskId={state === 1 ? undefined : "v"}
          view={
            state % 2 === 0
              ? { phase: "running", progress: null, elapsedMs: null }
              : { phase: "done", src: state === 1 ? "/files/old.mp4" : "/files/new.mp4" }
          }
        />
      </ReactFlowProvider>
    );
  }
  page = await dom.mount(<Node />);
  const advance = () => dom.click(page!.container.querySelector("button"));
  await advance();
  await complete();
  expect(flash()).toBeNull();
  await advance();
  await advance();
  expect(flash()).toBeNull();
  await complete();
  expect(flash()?.textContent).toContain("视频已生成");
  expect(find("video")).toBeNull();
});

test("终态记录优先于任务缓存里的旧进度，按实扣结果展示退款", async () => {
  const { ResultCell } = await import("@/components/conversation/result-cell");
  useTasksStore.setState({ tasks: { "1": makeTask({ version: 1 }) } });
  const task = makeTask({
    status: "failed",
    version: 5,
    charged_credits: 3,
    error_message: "上游中断",
  });
  page = await dom.mount(
    <ResultCell
      record={record({ tasks: [task] })}
      index={0}
      onPreview={() => {}}
      onRetry={() => {}}
      onUseAsRef={() => {}}
    />,
  );
  expect(page.container.textContent).toContain("上游中断");
  expect(page.container.textContent).not.toContain("胡萝卜已退回");
  expect(flash()).toBeNull();
});

test("重试当前格子只发一份请求，忙碌提示落在当前操作，失败后能再次提交", async () => {
  const { RecordView } = await import("@/components/conversation/record-view");
  const payload = record({
    count: 2,
    tasks: [null, null],
    submitErrors: [0, 1].map((index) => ({ index, status: 400, code: 1, message: "服务中断" })),
  });
  const wait = Promise.withResolvers<SubmitRecordResultDto>();
  const submit = mock(async () => ({
    record: payload,
    conversationId: "c",
  })).mockImplementationOnce(() => wait.promise);
  useConversationRecordsStore.setState({ submit });
  useModelsStore.setState({ load: async () => {} });
  page = await dom.mount(<RecordView record={payload} conversationId="c" onUseAsRef={() => {}} />);
  const retries = () =>
    [...page!.container.querySelectorAll("button")].filter((b) => b.textContent === "重试");
  const retry = retries()[1];
  expect(retry).toBeDefined();
  await dom.act(async () => {
    retry.click();
    retry.click();
  });
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit.mock.calls[0]).toEqual([
    "c",
    expect.objectContaining({ count: 1, prompt: "山和海" }),
  ]);
  expect(retry.disabled).toBe(true);
  expect(retry.getAttribute("aria-busy")).toBe("true");
  expect(retries()[0].getAttribute("aria-busy")).not.toBe("true");
  expect(page.container.querySelectorAll('[aria-busy="true"]')).toHaveLength(1);
  await dom.act(async () => {
    wait.reject(new Error("offline"));
  });
  expect(retry.disabled).toBe(false);
  await dom.click(retry);
  expect(submit).toHaveBeenCalledTimes(2);
});

test("取消时等待反馈落在取消按钮，双击只取消一次", async () => {
  const { RecordView } = await import("@/components/conversation/record-view");
  const wait = Promise.withResolvers<string[]>();
  const cancel = spyOn(gateway, "cancelTasks").mockReturnValue(wait.promise);
  useModelsStore.setState({ load: async () => {} });
  try {
    page = await dom.mount(
      <RecordView record={record()} conversationId="c" onUseAsRef={() => {}} />,
    );
    const button = [...page.container.querySelectorAll("button")].find(
      (b) => b.textContent === "取消",
    )!;
    await dom.act(async () => {
      button.click();
      button.click();
    });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(button.getAttribute("aria-busy")).toBe("true");
    await dom.act(async () => {
      wait.resolve([]);
    });
    expect(button.disabled).toBe(false);
  } finally {
    cancel.mockRestore();
  }
});

test("未知进度只表现活动，0% 与未知进度不同，切换语言时保持实际进度", async () => {
  const { GenerationStatus } = await import("@/components/generation-status");
  function Task() {
    const [progress, setProgress] = useState<number | null>(null);
    return (
      <>
        <button onClick={() => setProgress(0)}>进度</button>
        <GenerationStatus
          mediaType="video"
          view={{ phase: "running", elapsedMs: 13000, progress }}
        />
      </>
    );
  }
  page = await dom.mount(<Task />);
  expect(find('[data-slot="generation-activity"]')).not.toBeNull();
  expect(find('[role="progressbar"]')).toBeNull();
  expect(page.container.textContent).not.toContain("%");
  await dom.click(page.container.querySelector("button"));
  expect(find('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("0");
  await dom.act(async () => {
    await i18n.changeLanguage("en-US");
  });
  expect(page.container.textContent).toContain("Generating");
  expect(page.container.textContent).not.toContain("生成中");
});

test("任务换号或上传完成时，不把已有媒体当成刚生成的内容", async () => {
  const { NodeVideoBody } = await import("@/components/canvas/node-video-body");
  function Example() {
    const [done, setDone] = useState(false);
    return (
      <ReactFlowProvider>
        <button onClick={() => setDone(true)}>换任务</button>
        <NodeVideoBody
          taskId={done ? "new" : "old"}
          mediaType="image"
          placeholder="图"
          view={
            done
              ? { phase: "done", src: "/old.webp" }
              : { phase: "running", elapsedMs: null, progress: 12 }
          }
        />
        <NodeVideoBody
          taskId="up"
          mediaType="video"
          placeholder="上传"
          view={done ? { phase: "done", src: "/clip.mp4" } : { phase: "uploading", progress: 20 }}
        />
      </ReactFlowProvider>
    );
  }
  page = await dom.mount(<Example />);
  await dom.click(find("button"));
  await complete();
  expect(flash()).toBeNull();
});

test("生成失败一格等待重试的反馈只在该格，实扣为零才提示退回", async () => {
  const { ResultCell } = await import("@/components/conversation/result-cell");
  const input = record({
    tasks: [makeTask({ status: "failed", charged_credits: 0, error_message: "暂时不可用" })],
  });
  page = await dom.mount(
    <ResultCell
      record={input}
      index={0}
      retrying
      onRetry={() => {}}
      onUseAsRef={() => {}}
      onPreview={() => {}}
    />,
  );
  expect(page.container.textContent).toContain("胡萝卜已退回");
  expect(find('[aria-busy="true"]')?.textContent).toContain("重试");
  expect(find('[data-slot="generation-failure"]')).not.toBeNull();
});

test("音频结果到达后播放键和素材操作分开，首次就绪只提示一次", async () => {
  const { ResultCell } = await import("@/components/conversation/result-cell");
  const play = mock(() => {});
  const ref = mock(() => {});
  const data = record({ kind: "audio", tasks: [makeTask({ kind: "audio" })] });
  page = await dom.mount(
    <ResultCell record={data} index={0} onPreview={play} onRetry={() => {}} onUseAsRef={ref} />,
  );
  await dom.act(async () => {
    useTasksStore.getState().upsert(
      succeeded({
        kind: "audio",
        outputs: [{ media_type: "audio", url: "/files/demo.wav", asset_id: 3 }],
      }),
    );
  });
  expect(flash()?.textContent).toContain("音频已生成");
  const tools = find('[data-slot="result-actions"]')!;
  expect(tools).not.toBeNull();
  expect(tools.classList.contains("absolute")).toBe(false);
  expect(tools.querySelectorAll("button").length).toBe(2);
  await dom.click(find('[aria-label="播放音频"]'));
  expect(play).toHaveBeenCalledTimes(1);
  expect(ref).not.toHaveBeenCalled();
  await dom.click(find('[aria-label="用作参考"]'));
  expect(play).toHaveBeenCalledTimes(1);
  expect(ref).toHaveBeenCalledTimes(1);
  await dom.act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(flash()).toBeNull();
});

test("取消时会跳过记录中已完成但缓存仍处于生成中的任务", async () => {
  const { RecordView } = await import("@/components/conversation/record-view");
  const cancel = spyOn(gateway, "cancelTasks").mockResolvedValue([]);
  useTasksStore.setState({ tasks: { "1": makeTask() } });
  useModelsStore.setState({ load: async () => {} });
  const data = record({ count: 2, tasks: [imageResult(), makeTask({ id: 2 })] });
  try {
    page = await dom.mount(<RecordView record={data} conversationId="c" onUseAsRef={() => {}} />);
    const button = [...page.container.querySelectorAll("button")].find(
      (b) => b.textContent === "取消",
    );
    await dom.click(button);
    expect(cancel).toHaveBeenCalledWith([2]);
  } finally {
    cancel.mockRestore();
  }
});

test("同一任务的缩略图和原图都失败，不能宣告图片已就绪", async () => {
  const { ResultCell } = await import("@/components/conversation/result-cell");
  page = await dom.mount(
    <ResultCell
      record={record()}
      index={0}
      onPreview={() => {}}
      onRetry={() => {}}
      onUseAsRef={() => {}}
    />,
  );
  await dom.act(async () => {
    useTasksStore.getState().upsert(imageResult());
  });
  await dom.act(async () => {
    page!.container.querySelectorAll("img").forEach((img) => img.dispatchEvent(new Event("error")));
  });
  expect(flash()).toBeNull();
});

test("失败任务复制编号失败能重试，恢复后显示可读的成功状态", async () => {
  const { TaskIdTag } = await import("@/components/task-id-tag");
  const copy = mock(async (_text: string) => {}).mockRejectedValueOnce(new Error("offline"));
  Object.defineProperty(dom.win.navigator, "clipboard", {
    configurable: true,
    value: { writeText: copy },
  });
  try {
    page = await dom.mount(<TaskIdTag id="a42" />);
    const button = page.container.querySelector("button")!;
    await dom.click(button);
    expect(button.getAttribute("aria-label")).toContain("复制失败");
    await dom.click(button);
    expect(copy).toHaveBeenLastCalledWith("a42");
    expect(button.getAttribute("aria-label")).toContain("已复制");
  } finally {
    Reflect.deleteProperty(dom.win.navigator, "clipboard");
  }
});
