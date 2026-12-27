import type { TopBar as TopBarType } from "@/pages/marketing/detail/top-bar";
import type { AssetList as AssetListType } from "@/pages/marketing/detail/asset-list";
import type {
  ReverseInspector as ReverseInspectorType,
  ScriptInspector as ScriptInspectorType,
} from "@/pages/marketing/detail/inspector";
import type { Stage as StageType } from "@/pages/marketing/detail/stage";
import type { useMarketingStore as useMarketingStoreType } from "@/store/marketing";
import type { useWorkbenchStore as useWorkbenchStoreType } from "@/store/marketing-workbench";
import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";

import type { Project, Round, Script } from "@/api/marketing/type";
import type { MarketingActions } from "@/pages/marketing/detail/use-actions";
import service from "@/utils/requests/service";
import { installDom, type DomEnv } from "../../helpers/dom";
import { project, round, script, step } from "./fixtures";

/**
 * 营销创作台（/marketing/:id）各栏的渲染与联动：
 * 顶栏的主题切换在模块加载时就读 window，所以先装 jsdom 再动态引入组件。
 */

let env: DomEnv;
let get: ReturnType<typeof spyOn>;
let post: ReturnType<typeof spyOn>;
let TopBar: typeof TopBarType;
let AssetList: typeof AssetListType;
let ReverseInspector: typeof ReverseInspectorType;
let ScriptInspector: typeof ScriptInspectorType;
let Stage: typeof StageType;
let useMarketingStore: typeof useMarketingStoreType;
let useWorkbenchStore: typeof useWorkbenchStoreType;

beforeAll(async () => {
  env = await installDom();
  env.win.Element.prototype.getAnimations = () => [];
  get = spyOn(service, "get").mockImplementation(async (url) => {
    if (url === "/models") return [];
    if (url === "/marketing/options") return { platforms: [], angles: [] };
    throw new Error("未设置测试数据 " + url);
  });
  post = spyOn(service, "post").mockResolvedValue({
    credits: 17,
    steps: [{ step: "follow", credits: 7 }],
  });
  ({ TopBar } = await import("@/pages/marketing/detail/top-bar"));
  ({ AssetList } = await import("@/pages/marketing/detail/asset-list"));
  ({ ReverseInspector, ScriptInspector } = await import("@/pages/marketing/detail/inspector"));
  ({ Stage } = await import("@/pages/marketing/detail/stage"));
  ({ useMarketingStore } = await import("@/store/marketing"));
  ({ useWorkbenchStore } = await import("@/store/marketing-workbench"));
});

afterAll(() => {
  get.mockRestore();
  post.mockRestore();
  env.restore();
});

const actions = { busy: {}, narrations: {} } as unknown as MarketingActions;

/** 把项目放进缓存、设好选中项：创作台各栏都从 store 读当前轮次 */
const prepare = (r: Round, selection: string | null): Project => {
  const p = { ...project, rounds: [r] };
  useMarketingStore.getState().setProject(p);
  useWorkbenchStore.getState().reset();
  useWorkbenchStore.setState({ roundId: r.id, selection });
  return p;
};
/** 真实挂载后取 HTML：zustand 在服务端渲染时只读初始状态，所以不用 renderToStaticMarkup */
const mount = async (
  r: Round,
  selection: string | null,
  node: (p: Project) => React.ReactElement,
) => {
  const { container, unmount } = await env.mount(
    <MemoryRouter>{node(prepare(r, selection))}</MemoryRouter>,
  );
  const html = container.innerHTML;
  await unmount();
  return html;
};

/** 只读取胡萝卜标志所在的金额，避免把别处的数字当成报价。 */
function creditAmounts(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  return Array.from(
    template.content.querySelectorAll('svg.lucide-carrot[data-slot="credit-mark"]'),
    (mark) => mark.parentElement?.textContent?.trim(),
  );
}

async function chooseOption(trigger: Element | null, label: string) {
  await env.click(trigger);
  const option = [...document.querySelectorAll('[role="listbox"] [role="option"]')].find(
    (item) => item.textContent === label,
  );
  expect(option).toBeDefined();
  await env.act(() => {
    option?.dispatchEvent(new env.win.PointerEvent("pointerdown", { bubbles: true }));
  });
  await env.click(option);
  await env.flush();
}

const topBar = (r: Round, available: number | null = 1000) =>
  mount(r, null, (p) => (
    <TopBar
      project={p}
      round={r}
      available={available}
      actions={actions}
      composerOpen={false}
      onRound={() => undefined}
      onEditFacts={() => undefined}
      onComposer={() => undefined}
    />
  ));
const assetList = (r: Round, selection: string | null = null) =>
  mount(r, selection, (p) => (
    <AssetList project={p} round={r} actions={actions} onEditFacts={() => undefined} />
  ));
const reverseInspector = (r: Round) =>
  mount(r, "ref", (p) => (
    <ReverseInspector project={p} round={r} available={1000} actions={actions} />
  ));
const scriptInspector = (r: Round, s: Script) =>
  mount(r, s.id, (p) => (
    <ScriptInspector project={p} round={r} script={s} available={1000} actions={actions} />
  ));
const stage = (r: Round, selection: string | null) =>
  mount(r, selection, (p) => <Stage project={p} available={1000} actions={actions} />);

test("营销入口：预估积分未返回时标志旁显示占位符", async () => {
  const { MarketingComposer } = await import("@/components/marketing/marketing-composer");
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <MarketingComposer />
    </MemoryRouter>,
  );
  expect(creditAmounts(html)).toEqual(["–"]);
});

describe("创作台：顶栏", () => {
  test("轮次切换、本轮参数、环节进度、全部出片、再写一轮", async () => {
    const out = await topBar(round());
    expect(out).toContain("第 2 轮");
    expect(out).toContain("本轮设置");
    expect(out).toContain("全部出片");
    expect(creditAmounts(out)).toContain("240");
    expect(out).toContain("再写一轮");
  });

  test("窄屏按轮次 ID 切换，能从本轮设置打开模型和输出规格", async () => {
    const r = round();
    const p = prepare(r, "x1");
    const previous = round({ id: "previous", no: 1 });
    const picked: string[] = [];
    const { container, unmount } = await env.mount(
      <MemoryRouter>
        <TopBar
          project={{ ...p, rounds: [r, previous] }}
          round={r}
          available={1000}
          actions={actions}
          composerOpen={false}
          onRound={(id) => picked.push(id)}
          onEditFacts={() => undefined}
          onComposer={() => undefined}
        />
      </MemoryRouter>,
    );
    try {
      const rounds = container.querySelector('[role="combobox"][aria-label="轮次"]');
      expect(rounds?.textContent).toContain("第 2 轮");
      await chooseOption(rounds, "第 1 轮");
      expect(picked).toEqual([previous.id]);
      const trigger = container.querySelector('button[aria-label="本轮设置"]');
      expect(trigger).toBeTruthy();
      await env.click(trigger);
      const menu = document.querySelector('[data-slot="popover-content"]');
      expect(menu?.textContent).toContain("9:16 · 720P · 15s");
      expect(menu?.textContent).toContain("中文旁白");
      expect(menu?.textContent).toContain("抖音");
      expect(menu?.textContent).toContain("参考 10s");
      expect(menu?.textContent).toContain("事实卡");
    } finally {
      await unmount();
    }
  });

  test("写脚本中：阶段说明与取消", async () => {
    const out = await topBar(round({ status: "scripting", scripts: [], reverse: null }));
    expect(out).toContain("正在写跟拍版和改编版");
    expect(out).toContain("取消");
  });
});

describe("创作台：左栏", () => {
  test("原片 + 每份脚本一行，选中项标记；商品信息区", async () => {
    const out = await assetList(round(), "x1");
    expect(out).toContain("原片");
    expect(out).toContain("参考拆解 · 1 个镜头 · 10s");
    expect(out).toContain("跟拍 · 早上喷的香，中午就散了？");
    expect(out).toContain('aria-current="true"');
    expect(out).toContain("商品信息");
  });

  test("写脚本中按计划份数画骨架", async () => {
    const out = await assetList(
      round({ status: "scripting", scripts: [], planCount: 3, reverse: null }),
    );
    expect(out.split("animate-pulse").length - 1).toBeGreaterThanOrEqual(3);
  });

  test("没写出来的环节显示虚线行和重试；轮次警告", async () => {
    const out = await assetList(
      round({
        warnings: ["拆解未包含声音，台词按画面推断"],
        steps: [
          step("facts", "succeeded"),
          step("reverse", "succeeded"),
          step("follow", "failed", "校验不过"),
        ],
        scripts: [],
      }),
    );
    expect(out).toContain("跟拍版没写出来");
    expect(out).toContain("校验不过");
    expect(out).toContain('aria-label="重试"');
    expect(out).toContain("拆解未包含声音，台词按画面推断");
  });
});

describe("创作台：检查器", () => {
  test("原片：参考拆解全部字段与重写跟拍版", async () => {
    const out = await reverseInspector(round());
    expect(out).toContain("参考拆解");
    expect(out).toContain("1 个镜头");
    expect(out).toContain("方法：daihuo-fanpai v2");
    expect(out).toContain("前 2 秒手背干纹特写");
    expect(out).toContain("第三方品牌 1");
    expect(out).toContain("原片背书 1");
    expect(out).toContain("前 3 秒");
    expect(out).toContain("主体 + 动作");
    expect(out).toContain("台词");
    expect(out).toContain("商品怎么出现");
    expect(out).toContain("原片背书：全网销量第一");
    expect(out).toContain("按拆解重写跟拍版");
    expect(creditAmounts(out)).toEqual(["7"]);
  });

  test("选择商品出现方式时保存对应的枚举值，不跳转镜头", async () => {
    const r = round();
    const p = prepare(r, "ref");
    const seeks: number[] = [];
    const saved: string[] = [];
    useWorkbenchStore.getState().setControls({
      seek: (time) => seeks.push(time),
      toggle: () => undefined,
      pause: () => undefined,
      fullscreen: () => undefined,
    });
    const { container, unmount } = await env.mount(
      <MemoryRouter>
        <ReverseInspector
          project={p}
          round={r}
          available={1000}
          actions={{
            ...actions,
            saveReverse: async (_round, reverse) => {
              saved.push(reverse.shots[0].productRole);
            },
          }}
        />
      </MemoryRouter>,
    );
    try {
      const trigger = container.querySelector(
        '[role="combobox"][aria-label="镜头 1 商品怎么出现"]',
      );
      expect(trigger?.textContent).toContain("不出现");
      await chooseOption(trigger, "动态出镜");
      expect(saved).toEqual(["dynamic"]);
      expect(seeks).toEqual([]);
      await env.click(container.querySelector('[data-shot="0"]'));
      expect(seeks).toEqual([0]);
    } finally {
      await unmount();
    }
  });

  test("拆解失败：原因和重试拆解", async () => {
    const out = await reverseInspector(
      round({
        reverse: null,
        steps: [
          step("facts", "succeeded"),
          step("reverse", "failed", "看视频模型返回的分镜不完整"),
        ],
      }),
    );
    expect(out).toContain("参考片拆解失败：看视频模型返回的分镜不完整");
    expect(out).toContain("重试拆解");
  });

  test("脚本：脚本 / 提示词两个标签页、镜头（参考 n）、已修改、方法、配乐音色、出片积分", async () => {
    const r = round();
    const out = await scriptInspector(r, r.scripts[0]);
    expect(out).toContain("提示词");
    expect(out).not.toContain("镜头对照");
    expect(out).toContain("参考 1");
    expect(out).toContain("已修改");
    expect(out).toContain("方法：daihuo-fanpai v2");
    expect(out).toContain("轻快鼓点 · 年轻女声");
    expect(creditAmounts(out)).toEqual(["120"]);
  });

  test("旁白有问题：问题标签、原因、出片禁用", async () => {
    const s = script({
      kind: "create",
      angle: "pain",
      flags: [{ shot: 0, type: "claim", text: "全网销量第一" }],
    });
    const r = round({ refVideo: null, reverse: null, scripts: [s] });
    const out = await scriptInspector(r, s);
    expect(out).toContain("背书无依据「全网销量第一」");
    expect(out).toMatch(/<button[^>]*disabled[^>]*title="旁白有问题[^"]*"[^>]*>[^]*?出片/);
  });
});

describe("创作台：提示词转写", () => {
  test.each([
    { label: "转写为 H3", credits: 5, adapted: false },
    { label: "重新转写", credits: 9, adapted: true },
    { label: "转写为 H3", credits: 0, adapted: false },
  ])("$label 报价为 $credits 时只显示正数金额", async ({ label, credits, adapted }) => {
    const { PromptPanel } = await import("@/pages/marketing/detail/prompt-panel");
    const r = round();
    get.mockResolvedValueOnce({
      format: "h3",
      prompt: "原稿",
      adaptation: adapted
        ? { prompt: "转写稿", stale: false, edited: false, updated_at: "1" }
        : null,
      adapt_credits: credits,
    });
    const { container, unmount } = await env.mount(
      <PromptPanel projectId={project.id} round={r} script={r.scripts[0]} />,
    );
    try {
      if (!adapted) await env.click(container.querySelectorAll('[role="tab"]')[1]);
      expect(container.textContent).toContain(label);
      expect(creditAmounts(container.innerHTML)).toEqual(credits > 0 ? [String(credits)] : []);
    } finally {
      await unmount();
    }
  });
});

describe("创作台：舞台", () => {
  test("未出片的脚本：标题和出片按钮", async () => {
    const out = await stage(round(), "x1");
    expect(out).toContain("跟拍 · 早上喷的香，中午就散了？");
    expect(creditAmounts(out)).toEqual(["120"]);
  });

  test("出片中：进度未知时保留米可兔与状态文字，列表和播放器都不虚报零", async () => {
    const r = round({ scripts: [script({ status: "rendering" })] });
    const out = await stage(r, "x1");
    expect(out).toContain('data-slot="marketing-rendering"');
    expect(out).not.toContain('role="progressbar"');
    expect(out).toContain('data-phase="running"');
    expect(out).toContain("出片中");
    expect(out).not.toContain("0%");
    expect(await assetList(r)).not.toContain("0%");
  });

  test("进度能区分真实零、排队和保存，旧成片不掩盖新任务失败", async () => {
    const task = {
      id: "10",
      taskRef: "M10",
      status: "running",
      progress: 0,
      outputs: [],
      errorMessage: "",
    };
    const rendering = (status: string) =>
      round({ scripts: [script({ status: "rendering", takes: [{ ...task, status }] })] });
    expect(await stage(rendering("running"), "x1")).toContain('aria-valuenow="0"');
    expect(await stage(rendering("pending"), "x1")).toContain('data-phase="queued"');
    expect(await stage(rendering("finalizing"), "x1")).toContain('data-phase="finalizing"');
    const earlier = {
      ...task,
      id: "9",
      status: "succeeded",
      outputs: [{ url: "/old.mp4", posterUrl: "/old.webp" }],
    };
    const r = round({
      scripts: [script({ status: "failed", takes: [earlier, { ...task, status: "failed" }] })],
    });
    const out = await stage(r, "x1");
    expect(out).toContain("出片失败");
    expect(out).toContain('src="/old.webp"');
    expect(out).toContain('aria-label="播放视频"');
  });

  test("失败的轮次：原因、积分已退回、重试；取消的轮次写已取消", async () => {
    const failed = await stage(
      round({
        status: "failed",
        error: "商品事实卡生成失败",
        steps: [step("facts", "failed", "文本模型两次输出都不合格")],
        scripts: [],
      }),
      null,
    );
    expect(failed).toContain("商品事实卡生成失败");
    expect(failed).toContain("胡萝卜已退回");
    expect(failed).toContain("重试");
    expect(await stage(round({ status: "canceled", scripts: [] }), null)).toContain("已取消");
  });

  test("选中原片：可播放；不再有单看 / 对比原片切换", async () => {
    const out = await stage(round(), "ref");
    expect(out).toContain('aria-label="播放视频"');
    expect(out).not.toContain("对比原片");
  });
});

describe("创作台：播放器", () => {
  const done = () =>
    script({
      status: "done",
      shots: [
        { ...script().shots[0], start: 0, end: 4, refShot: 1, narration: "第一句旁白" },
        { ...script().shots[0], start: 4, end: 10, refShot: 1, narration: "第二句旁白" },
      ],
      takes: [
        {
          id: "t1",
          taskRef: "T1",
          status: "succeeded",
          progress: 100,
          outputs: [{ url: "https://x/out.mp4", posterUrl: "" }],
          errorMessage: "",
        },
      ],
    });

  test("选择旧版本时封面、缩略图和两个下载入口指向同一条，失效封面回落", async () => {
    const s = done();
    s.takes[0].outputs[0] = { url: "/files/11", posterUrl: "/first.webp" };
    s.takes.push({
      ...s.takes[0],
      id: "t2",
      outputs: [{ url: "/second.mp4", posterUrl: "/second.webp" }],
    });
    const r = round({ scripts: [s] });
    const p = prepare(r, s.id);
    const downloads: string[][] = [];
    const controls = {
      ...actions,
      download: async (url: string, name: string) => {
        downloads.push([url, name]);
      },
    };
    const { container, unmount } = await env.mount(
      <MemoryRouter>
        <Stage project={p} available={1000} actions={controls} />
        <AssetList project={p} round={r} actions={controls} onEditFacts={() => undefined} />
        <ScriptInspector project={p} round={r} script={s} available={1000} actions={controls} />
      </MemoryRouter>,
    );
    try {
      const main = container.querySelector('[data-slot="marketing-stage"]')!;
      expect(main.querySelector("img")?.getAttribute("src")).toBe("/second.webp");
      await env.click(
        [...main.querySelectorAll("button")].find((b) => b.textContent === "第 1 条"),
      );
      expect(main.querySelector("img")?.getAttribute("src")).toBe("/first.webp");
      expect(container.querySelector('[aria-current="true"] img')?.getAttribute("src")).toBe(
        "/first.webp",
      );
      await env.click(main.querySelector('[aria-label="下载第 1 条成片"]'));
      await env.click(container.querySelector('button[aria-haspopup="menu"]'));
      await env.click(
        [...document.querySelectorAll('[role="menuitem"]')].find((el) =>
          el.textContent?.includes("下载"),
        ),
      );
      expect(downloads.length).toBe(2);
      expect(downloads[0]).toEqual(downloads[1]);
      expect(downloads[0][0]).toBe("/files/11");
      expect(downloads[0][1]).toMatch(/-1\.mp4$/);
      await env.act(async () => {
        main.querySelector("img")!.dispatchEvent(new window.Event("error"));
      });
      expect(main.querySelector("img")?.getAttribute("src")).toContain("v=poster");
    } finally {
      await unmount();
    }
  });

  test("切换轮次或成片清空上个播放器状态与待跳转", () => {
    const state = useWorkbenchStore.getState();
    state.setClock(3, true);
    state.setRound("r2", "x2");
    expect(useWorkbenchStore.getState().playing).toBeFalse();
    state.select("ref", 4);
    state.setTake(0);
    expect(useWorkbenchStore.getState().pendingSeek).toBeNull();
  });
  const renderStage = async () => {
    const s = done();
    const r = round({ scripts: [s] });
    const p = prepare(r, s.id);
    const { container, unmount } = await env.mount(
      <MemoryRouter>
        <Stage project={p} available={1000} actions={actions} />
      </MemoryRouter>,
    );
    const html = container.innerHTML;
    await unmount();
    return html;
  };

  test("已出片：用共享的视频播放器（停在封面、带播放键）；下面不再有时间轴", async () => {
    const html = await renderStage();
    expect(html.split('aria-label="播放视频"').length - 1).toBe(1);
    // 自写的走带条已去掉，播放 / 进度 / 静音都在共享播放器里
    expect(html).not.toContain("上一镜");
    expect(html).not.toContain('data-slot="marketing-timeline"');
    expect(html).not.toContain("镜 1 · 原片 1");
    expect(html).not.toContain("第二句旁白");
  });
});

describe("创作台：联动", () => {
  test("读详情时重复加载只接收最后一份响应，卸载后不会重新写入项目", async () => {
    const { useMarketingProject } = await import("@/hooks/use-marketing-project");
    let finish!: (value: unknown) => void;
    let completeLate!: (value: unknown) => void;
    const data = { ...project, rounds: [] };
    get
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValueOnce({ ...data, title: "最新" })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            completeLate = resolve;
          }),
      );
    function Detail() {
      const { project, reload } = useMarketingProject(data.id);
      return <button onClick={() => void reload()}>{project?.title}</button>;
    }
    const { container, unmount } = await env.mount(<Detail />);
    try {
      await env.click(container.querySelector("button"));
      await env.act(async () => finish({ ...data, title: "旧响应" }));
      expect(container.textContent).toBe("最新");
      await env.click(container.querySelector("button"));
    } finally {
      await unmount();
    }
    await env.act(async () => completeLate({ ...data, title: "已离开" }));
    expect(useMarketingStore.getState().projects[data.id].title).toBe("最新");
  });

  test("下载重复点击只请求一次，空内容报错，重试不提交出片", async () => {
    const { useMarketingActions } = await import("@/pages/marketing/detail/use-actions");
    const { toast } = await import("sonner");
    let finish!: (value: Response) => void;
    const fetcher = spyOn(globalThis, "fetch")
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValueOnce(new Response("", { status: 403 }));
    const error = spyOn(toast, "error").mockReturnValue("test");
    const prior = post.mock.calls.length;
    function Buttons() {
      const actions = useMarketingActions(project);
      return <button onClick={() => void actions.download("/files/preview", "a.mp4")}>下载</button>;
    }
    const { container, unmount } = await env.mount(<Buttons />);
    try {
      const button = container.querySelector("button")!;
      await env.act(async () => {
        button.click();
        button.click();
      });
      expect(fetcher.mock.calls).toHaveLength(1);
      await env.act(async () => finish(new Response("")));
      expect(error.mock.calls).toHaveLength(1);
      const action = error.mock.calls[0][1]?.action;
      if (!action || typeof action !== "object" || !("onClick" in action))
        throw new Error("missing retry action");
      await env.act(async () => action.onClick({} as React.MouseEvent<HTMLButtonElement>));
      expect(fetcher.mock.calls).toHaveLength(2);
      expect(post.mock.calls.length).toBe(prior);
    } finally {
      await unmount();
      fetcher.mockRestore();
      error.mockRestore();
    }
  });
  test("连续改两句时用新的版本号接力保存，失败的修改切回后还在且能重试", async () => {
    const { useMarketingActions } = await import("@/pages/marketing/detail/use-actions");
    const s = script({
      shots: [script().shots[0], { ...script().shots[0], start: 3, end: 5, narration: "原句" }],
    });
    const r = round({ scripts: [s] });
    const p = prepare(r, s.id);
    function Editor() {
      const current = useMarketingStore((state) => state.projects[p.id]);
      const actions = useMarketingActions(current);
      const round = current.rounds[0];
      const active = useWorkbenchStore((state) => state.selection);
      return active === s.id ? (
        <ScriptInspector
          project={current}
          round={round}
          script={round.scripts[0]}
          available={1000}
          actions={actions}
        />
      ) : null;
    }
    let resolveFirst!: (value: unknown) => void;
    const put = spyOn(service, "put")
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockRejectedValueOnce(new Error("offline"));
    const { container, unmount } = await env.mount(
      <MemoryRouter>
        <Editor />
      </MemoryRouter>,
    );
    const input = (index: number) => container.querySelectorAll("input")[index];
    const edit = async (index: number, value: string) => {
      const el = input(index);
      await env.act(async () => el.focus());
      await env.type(el, value);
      await env.act(async () => {
        el.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, isComposing: true }),
        );
      });
      expect(document.activeElement === el).toBeTrue();
      expect(el.parentElement?.querySelector('[data-slot="writing-light"]')).toBeTruthy();
      await env.act(async () => el.blur());
    };
    try {
      await edit(0, "新的开场");
      await edit(1, "新的结尾");
      expect(put.mock.calls).toHaveLength(1);
      expect(input(0).value).toBe("新的开场");
      await env.act(async () =>
        resolveFirst({
          ...s,
          round_id: r.id,
          revision: 2,
          shots: [{ ...s.shots[0], narration: "新的开场" }, s.shots[1]],
        }),
      );
      expect(put.mock.calls[1]?.[1]).toEqual({ narrations: ["新的开场", "新的结尾"], revision: 2 });
      await env.act(async () => useWorkbenchStore.getState().select("ref"));
      await env.act(async () => useWorkbenchStore.getState().select(s.id));
      expect(input(1).value).toBe("新的结尾");
      put.mockResolvedValueOnce({
        ...s,
        round_id: r.id,
        revision: 3,
        shots: [
          { ...s.shots[0], narration: "新的开场" },
          { ...s.shots[1], narration: "新的结尾" },
        ],
      });
      await env.click(
        [...container.querySelectorAll("button")].find((el) => el.textContent === "重试"),
      );
      expect(put.mock.calls).toHaveLength(3);
      expect(useMarketingStore.getState().projects[p.id].rounds[0].scripts[0].revision).toBe(3);
    } finally {
      put.mockRestore();
      await unmount();
    }
  });

  test("提示词草稿在脚本之间隔离，切回能继续编辑", async () => {
    const { PromptPanel } = await import("@/pages/marketing/detail/prompt-panel");
    const r = round();
    prepare(r, "x1");
    const data = { format: "generic", prompt: "服务端原稿" };
    get.mockResolvedValueOnce(data).mockResolvedValueOnce(data).mockResolvedValueOnce(data);
    function Editor() {
      const id = useWorkbenchStore((state) => state.selection);
      return (
        <PromptPanel
          key={id}
          projectId={project.id}
          script={r.scripts.find((s) => s.id === id)!}
          round={r}
        />
      );
    }
    const { container, unmount } = await env.mount(<Editor />);
    const field = () => container.querySelector("textarea")!;
    try {
      await env.type(field(), "先留在这里的草稿");
      expect(field().parentElement?.querySelector('[data-slot="writing-light"]')).toBeTruthy();
      await env.act(async () => useWorkbenchStore.getState().select("x2"));
      expect(field().value).toBe("服务端原稿");
      await env.act(async () => useWorkbenchStore.getState().select("x1"));
      expect(field().value).toBe("先留在这里的草稿");
    } finally {
      await unmount();
    }
  });

  test("窄屏切面板保留播放器，键盘和输入法不误触播放或换片", async () => {
    const r = round();
    prepare(r, "x2");
    const { default: Detail } = await import("@/pages/marketing/detail");
    const { container, unmount } = await env.mount(
      <MemoryRouter initialEntries={["/marketing/p1"]}>
        <Routes>
          <Route path="/marketing/:id" element={<Detail />} />
        </Routes>
      </MemoryRouter>,
    );
    try {
      const stage = container.querySelector('[data-slot="marketing-stage"]');
      expect(stage).toBeTruthy();
      const tabs = container.querySelector('[role="tablist"][aria-label="工作区"]');
      expect(tabs).toBeTruthy();
      const first = tabs!.querySelector("button")!;
      await env.click(first);
      expect(container.querySelector('[data-slot="marketing-stage"]')).toBe(stage);
      const key = (target: EventTarget, key: string, options: KeyboardEventInit = {}) =>
        target.dispatchEvent(
          new KeyboardEvent("keydown", { key, cancelable: true, bubbles: true, ...options }),
        );
      await env.act(async () => {
        expect(key(first, " ")).toBeTrue();
        expect(key(document, "ArrowUp", { isComposing: true })).toBeTrue();
        expect(key(document, "ArrowUp", { ctrlKey: true })).toBeTrue();
      });
      expect(useWorkbenchStore.getState().selection).toBe("x2");
      const item = [
        ...container.querySelectorAll('[data-slot="marketing-asset-list"] button'),
      ].find((el) => el.textContent?.includes("早上喷"));
      await env.click(item);
      expect(useWorkbenchStore.getState().selection).toBe("x1");
      expect(tabs!.querySelector('[aria-selected="true"]')?.textContent).toContain("脚本");
      await env.act(async () => {
        key(tabs!.querySelector('[aria-selected="true"]')!, "Home");
      });
      expect(document.activeElement).toBe(first);
      expect(first.getAttribute("aria-selected")).toBe("true");
    } finally {
      await unmount();
    }
  });
  test("点左栏一项：选中项切过去", async () => {
    const r = round();
    const p = prepare(r, "x1");
    const { container, unmount } = await env.mount(
      <MemoryRouter>
        <AssetList project={p} round={r} actions={actions} onEditFacts={() => undefined} />
      </MemoryRouter>,
    );
    const buttons = [...container.querySelectorAll("button")];
    await env.click(buttons.find((b) => b.textContent?.includes("原片")));
    expect(useWorkbenchStore.getState().selection).toBe("ref");
    await unmount();
  });

  test("点检查器里的镜头：通过舞台注册的控制跳到那一镜；点在输入框里不跳", async () => {
    const done = script({
      id: "x2",
      kind: "create",
      angle: "pain",
      status: "done",
      shots: [
        { ...script().shots[0], start: 0, end: 3 },
        { ...script().shots[0], start: 3, end: 8, narration: "第二镜" },
      ],
    });
    const r = round({ scripts: [done] });
    const p = prepare(r, "x2");
    const seeks: number[] = [];
    useWorkbenchStore.getState().setControls({
      seek: (t) => seeks.push(t),
      toggle: () => undefined,
      pause: () => undefined,
      fullscreen: () => undefined,
    });
    const { container, unmount } = await env.mount(
      <MemoryRouter>
        <ScriptInspector project={p} round={r} script={done} available={1000} actions={actions} />
      </MemoryRouter>,
    );
    await env.click(container.querySelector('[data-shot="1"]'));
    expect(seeks).toEqual([3]);
    await env.click(container.querySelector('[data-shot="0"] input'));
    expect(seeks).toEqual([3]);
    await env.click(container.querySelector('[data-shot="0"] button[aria-label="播放第 1 镜"]'));
    expect(seeks).toEqual([3, 0]);
    await unmount();
  });

  test("播放到第二镜：检查器高亮第二镜", async () => {
    const r = round();
    const s = script({
      shots: [
        { ...script().shots[0], start: 0, end: 3 },
        { ...script().shots[0], start: 3, end: 8 },
      ],
    });
    const p = prepare({ ...r, scripts: [s] }, s.id);
    const { container, unmount } = await env.mount(
      <MemoryRouter>
        <ScriptInspector project={p} round={r} script={s} available={1000} actions={actions} />
      </MemoryRouter>,
    );
    await env.act(async () => useWorkbenchStore.getState().setClock(4, true));
    expect(container.querySelector('[data-shot="1"]')?.hasAttribute("data-current")).toBe(true);
    expect(container.querySelector('[data-shot="0"]')?.hasAttribute("data-current")).toBe(false);
    await unmount();
  });
});
