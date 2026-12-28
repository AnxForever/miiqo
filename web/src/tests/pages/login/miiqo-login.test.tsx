import { afterAll, afterEach, beforeAll, expect, spyOn, test } from "bun:test";
import { RouterProvider } from "react-router";
import type { StoreApi } from "zustand";

import type { ModelInfo } from "@/api/model/type";
import type { router as appRouter } from "@/router";
import { useScene } from "@/components/miiqo/scene";
import { useComposerStore } from "@/store/composer";
import { useConversationRecordsStore } from "@/store/conversation-records";
import { useConversationsStore } from "@/store/conversations";
import { useCreditsStore } from "@/store/credits";
import { useDialogStore } from "@/store/dialog";
import { useMeStore } from "@/store/me";
import { useComposerModelsStore } from "@/store/models";
import { useTasksStore } from "@/store/tasks";
import { installDom, type DomEnv } from "@/tests/helpers/dom";
import { defaultCapabilities } from "@/utils/admin/model-template";
import { ApiError } from "@/utils/requests/request";
import service from "@/utils/requests/service";
import { getRole, getToken, setToken } from "@/utils/storage/token";

let dom: DomEnv;
let router: typeof appRouter;
let unmount: (() => Promise<void>) | undefined;
let runtime: ReturnType<typeof spyOn>;
let get: ReturnType<typeof spyOn>;
let post: ReturnType<typeof spyOn>;

/** 真实路由还会挂载全局弹窗和侧栏。隔离上个测试留下的弹窗、任务和本次登录加载的数据。 */
const restoreStores: Array<() => void> = [];
function isolateStore<T>(store: StoreApi<T>) {
  const previous = store.getState();
  restoreStores.push(() => store.setState(previous, true));
  store.setState(store.getInitialState(), true);
}

beforeAll(async () => {
  dom = await installDom();
  dom.win.HTMLCanvasElement.prototype.getContext = () => null;
  dom.win.scrollTo = () => {};
  runtime = spyOn(await import("@/components/ws-runtime"), "WsRuntime").mockReturnValue(null);
  router = (await import("@/router")).router;
});

afterAll(() => {
  router.dispose();
  runtime.mockRestore();
  dom.restore();
});

afterEach(async () => {
  try {
    await unmount?.();
  } finally {
    unmount = undefined;
    get.mockRestore();
    post.mockRestore();
    for (const restore of restoreStores.splice(0)) restore();
    localStorage.clear();
    sessionStorage.clear();
  }
});

function visibleModels(kind: string): ModelInfo[] {
  if (kind === "video") {
    return [
      {
        key: "muse-video",
        label: "Muse Video 2",
        kind,
        pricing: { billing: "per_second", per_second: 4 },
        capabilities: defaultCapabilities("video"),
      },
    ];
  }
  if (kind !== "image") return [];
  const image = defaultCapabilities("image");
  const { count } = image.params!;
  const size = {
    type: "enum",
    open: true,
    label: "分辨率",
    options: ["1024x1024", "1536x1024", "2048x2048", "4096x4096", "3840x2160", "2160x3840"],
    default: "1024x1024",
  } as const;
  return [
    ...["2", "2.5", "2.6"].map((version): ModelInfo => ({
      key: "gpt-image-" + version,
      label: "GPT Image " + version,
      kind,
      capabilities: { ...image, params: { size: { ...size, options: [...size.options] }, count } },
      pricing: { billing: "per_call", unit: 2 },
    })),
    {
      key: "muse-image",
      label: "Muse Image 2",
      kind,
      capabilities: image,
      pricing: { billing: "per_call", unit: 1 },
    },
  ];
}

/** 挂载真实路由与表单，接口只返回本地数据。 */
async function open(
  path: string,
  {
    register = false,
    verify = false,
    emailLogin = false,
    emailEntry = false,
    authReady = Promise.resolve(),
    googleClient = "",
    showOnLogin = false,
  } = {},
) {
  isolateStore(useScene);
  isolateStore(useDialogStore);
  isolateStore(useTasksStore);
  isolateStore(useComposerStore);
  isolateStore(useMeStore);
  isolateStore(useConversationsStore);
  isolateStore(useConversationRecordsStore);
  isolateStore(useComposerModelsStore);
  isolateStore(useCreditsStore);
  get = spyOn(service, "get").mockImplementation(async (url, params) => {
    if (url === "/preview-models") return visibleModels(String(params?.kind));
    if (url === "/conversations/estimate/records") {
      return {
        items: [
          {
            id: "previous",
            conversation_id: "estimate",
            kind: "image",
            model_id: "gpt-image-2.6",
            prompt: "海面",
            input: { count: 2, size: "1024x1024" },
            count: 2,
            tasks: [null, null],
            quote_credits: 99,
            created_at: "2026-12-27T10:00:00Z",
          },
        ],
        next: null,
      };
    }
    if (url === "/models" || url === "/conversations") return [];
    if (url === "/me")
      return { id: 1, username: "miiqo", role: "user", created_at: "2026-12-26T09:00:00Z" };
    if (url === "/credits") return { balance: 12, frozen: 6, available: 6 };
    if (url === "/auth/config") {
      await authReady;
      return {
        register_enabled: register,
        email_verify_required: verify,
        email_login_enabled: emailLogin,
        email_entry_enabled: emailEntry,
        google_client_id: googleClient,
      };
    }
    if (url === "/showcase")
      return {
        settings: { show_on_login: showOnLogin, clip_seconds: 5 },
        items: [{ id: 1, prompt: "云上列车", video_url: "/sample.mp4" }],
      };
    return { items: [] };
  });
  post = spyOn(service, "post").mockResolvedValue({
    token: "test-session",
    role: "user",
    expire_at: Math.floor(Date.now() / 1000) + 600,
  });
  await router.navigate(path, { replace: true });
  ({ unmount } = await dom.mount(<RouterProvider router={router} />));
}

const field = (selector: string) => document.querySelector(selector);
const button = (label: string) =>
  [...document.querySelectorAll("button")].find((item) => item.textContent === label);
const submit = () => dom.click(field('[role="dialog"] button[type="submit"]'));

async function fillLogin() {
  await dom.type(field("#username"), "miiqo");
  await dom.type(field("#password"), "example1");
}

test("首页保留草稿，登录失败可重试，登录后直接进入创作页", async () => {
  await open("/");
  expect(document.querySelectorAll('[role="dialog"]').length).toBe(0);
  const generate = field('[data-slot="composer"] button[type="submit"]') as HTMLButtonElement;
  expect(generate.getAttribute("aria-label")).toBe("生成");
  expect(
    generate.previousElementSibling?.querySelector('[data-slot="credit-mark"]')?.parentElement
      ?.textContent,
  ).toBe("2");
  expect(generate.getAttribute("aria-description")).toContain("2");
  expect(generate.textContent).toBe("");
  expect(generate.disabled).toBe(true);
  await dom.type(field("[data-miiqo-prompt]"), "   ");
  expect(generate.disabled).toBe(true);
  await dom.type(field("[data-miiqo-prompt]"), "雨后海边");
  expect(generate.disabled).toBe(true);
  await dom.click(generate);
  await dom.act(() => {
    generate.form?.requestSubmit();
  });
  expect(post).not.toHaveBeenCalled();
  expect(field('[role="dialog"]')).toBeNull();
  expect(field('[data-slot="guest-balance"]')?.textContent).toBe("0");
  expect(field('a[href="/privacy.html"]')?.textContent).toBe("隐私政策");
  expect(field('a[href="/terms.html"]')?.textContent).toBe("服务条款");
  expect(field('[data-slot="composer"] [role="status"]')?.textContent).toContain("可用 0");
  await dom.click(field(".mq-login"));
  expect(field('[data-slot="auth-draft"]')).toBeNull();
  expect(field('[role="dialog"] a[href="/privacy.html"]')?.getAttribute("target")).toBe("_blank");
  expect(field('[role="dialog"] a[href="/terms.html"]')?.getAttribute("target")).toBe("_blank");
  expect(field('[role="dialog"]')?.textContent).not.toContain("雨后海边");
  expect(field('[role="dialog"] button[type="submit"]')?.textContent).toContain("登录并继续创作");
  await fillLogin();
  post.mockRejectedValueOnce(new ApiError("用户名或密码错误", 20003, 401));
  await submit();
  expect(getToken()).toBeNull();
  expect(field('[role="alert"]')?.textContent).toBe("用户名或密码错误");
  expect(field('[data-slot="auth-director"]')?.getAttribute("data-pose")).toBe("fail");
  await dom.type(field("#password"), "example2");
  await submit();
  expect(getRole()).toBe("user");
  expect(router.state.location.pathname).toBe("/");
  expect(document.querySelectorAll(".mq-login").length).toBe(0);
  expect(document.querySelector<HTMLTextAreaElement>("[data-miiqo-prompt]")?.value).toBe(
    "雨后海边",
  );
});

test("游客和登录后共用系列、具体型号、有效尺寸和按张预估，登录后再确认生成", async () => {
  await open("/");
  const trigger = () => field('[data-slot="composer"] [data-control="model"]');
  const estimate = () => field('[data-slot="composer"] .mq-cost')?.textContent;
  const generate = () =>
    document.querySelector<HTMLButtonElement>('[data-slot="composer"] button[type="submit"]')!;
  expect(trigger()?.textContent).toContain("GPT Image 2.6");
  expect(trigger()?.querySelector('[aria-label="OpenAI"]')).not.toBeNull();
  await dom.click(trigger());
  expect(button("GPT Image")).toBeDefined();
  expect(button("Muse Image")).toBeDefined();
  await dom.click(field('[data-model="gpt-image-2.6"]'));
  expect(trigger()?.textContent).toContain("GPT Image 2.6");
  expect(estimate()).toBe("2");
  await dom.click(field('[data-control="format"]'));
  await dom.click(button("16:9"));
  expect(field('[data-control="format"]')?.textContent).toContain("4K");
  expect(useComposerStore.getState().paramsByModel["gpt-image-2.6"].size).toBe("3840x2160");
  await dom.click(button("1:1"));
  await dom.click(button("2K"));
  expect(useComposerStore.getState().paramsByModel["gpt-image-2.6"].size).toBe("2048x2048");
  await dom.click(field('[data-control="format"]'));
  await dom.click(field('[data-control="count"]'));
  const secondChoice = [...document.querySelectorAll('[role="menuitemradio"]')].find(
    (item) => item.textContent?.trim() === "2 张",
  );
  expect(secondChoice).toBeDefined();
  await dom.click(secondChoice);
  expect(estimate()).toBe("4");
  await dom.type(field("[data-miiqo-prompt]"), "海岸线");
  expect(generate().disabled).toBe(true);
  expect(get.mock.calls.some(([path]) => ["/models", "/credits", "/me"].includes(path))).toBe(
    false,
  );
  await dom.click(field(".mq-login"));
  await fillLogin();
  await submit();
  expect(trigger()?.textContent).toContain("GPT Image 2.6");
  expect(field('[data-control="format"]')?.textContent).toContain("2K");
  expect(field('[data-control="count"]')?.textContent).toContain("2 张");
  expect(estimate()).toBe("4");
  expect(generate().disabled).toBe(false);
  expect(post).toHaveBeenCalledTimes(1);
  post.mockRejectedValueOnce(new ApiError("Model offline", 10001, 400));
  await dom.click(generate());
  expect(post.mock.calls[1][0]).toBe("/conversations/new/records");
  expect(post.mock.calls[1][1]).toMatchObject({
    model_id: "gpt-image-2.6",
    kind: "image",
    count: 2,
    input: { size: "2048x2048", count: 2, prompt: "海岸线" },
  });
  expect(useComposerStore.getState().text).toBe("海岸线");
  await dom.click(trigger());
  await dom.click(button("Muse Image"));
  expect(trigger()?.textContent).toContain("Muse Image 2");
  expect(trigger()?.querySelector('[aria-label="Muse"]')).not.toBeNull();
});

test("已登录对话底栏在空草稿、切换参数和清空后都预报下一次费用", async () => {
  setToken("test-session", Math.floor(Date.now() / 1000) + 600);
  await open("/conversations/estimate");
  const deadline = Date.now() + 2000;
  while (!field('[data-slot="regenerate-cost"]') && Date.now() < deadline) await dom.flush(20);
  expect(router.state.location.pathname).toBe("/conversations/estimate");
  expect(get.mock.calls.map(([url]) => url)).toContain("/conversations/estimate/records");
  expect(field('[data-slot="conversation-record"]')?.textContent).toContain("海面");
  expect(
    field('[data-slot="conversation-record"] [data-slot="regenerate-cost"]')?.textContent,
  ).toBe("4");
  const dock = '[data-slot="composer"][data-placement="dock"]';
  const generate = () =>
    document.querySelector<HTMLButtonElement>(dock + ' button[type="submit"]')!;
  const amount = () =>
    field(dock + ' [data-slot="composer-tools"] [data-slot="credit-mark"]')?.parentElement
      ?.textContent;
  const composer = useComposerStore.getState();
  expect(amount()).toBe("2");
  expect(generate().disabled).toBe(true);
  await dom.act(() => composer.setParam("gpt-image-2.6", "count", 4));
  expect(amount()).toBe("8");
  await dom.type(field(dock + " textarea"), "雨后的湖面");
  expect(generate().disabled).toBe(true);
  expect(amount()).toBe("8");
  await dom.act(() => composer.setParam("gpt-image-2.6", "count", 2));
  expect(generate().disabled).toBe(false);
  expect(amount()).toBe("4");
  await dom.act(() => composer.clearDraft());
  expect(amount()).toBe("4");
  expect(generate().disabled).toBe(true);
  await dom.act(() => composer.setMode("video"));
  expect(amount()).toBe("20");
  await dom.act(() => composer.setParam("muse-video", "duration", 8));
  expect(amount()).toBe("32");
  expect(generate().getAttribute("aria-description")).toContain("32");
  await dom.act(() => composer.setMode("audio"));
  expect(amount()).toBeUndefined();
  expect(post).not.toHaveBeenCalled();
});

test("公开模型加载失败可重试，空列表保留草稿并隐藏报价", async () => {
  await open("/");
  await dom.type(field("[data-miiqo-prompt]"), "云海");
  get.mockRejectedValueOnce(new ApiError("Unavailable", "HTTP_503", 503));
  await dom.act(() => useComposerStore.getState().setMode("audio"));
  expect(button("重新加载模型")).toBeDefined();
  await dom.click(button("重新加载模型"));
  expect(button("暂无可用模型")).toBeDefined();
  expect(field(".mq-cost")).toBeNull();
  expect(useComposerStore.getState().text).toBe("云海");
});

test("游客在工具栏添加和移除参考图，只有选图后才显示预览行", async () => {
  await open("/");
  const composer = field('[data-slot="composer"]')!;
  const add = composer.querySelector<HTMLButtonElement>(
    '[data-slot="composer-tools"] [aria-label="添加参考素材"]',
  );
  expect(add).not.toBeNull();
  expect(add?.disabled).toBe(false);
  expect(composer.querySelector(".mq-refs")).toBeNull();
  const input = composer.querySelector<HTMLInputElement>('input[type="file"]')!;
  expect(input.accept).toBe("image/*");
  let opened = false;
  input.addEventListener("click", () => {
    opened = true;
  });
  await dom.click(add);
  expect(opened).toBe(true);
  await dom.type(field("[data-miiqo-prompt]"), "海边");
  Object.defineProperty(input, "files", {
    value: [new File(["demo"], "sea.png", { type: "image/png" })],
  });
  await dom.act(() => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(composer.querySelector('.mq-refs img[alt="sea.png"]')).not.toBeNull();
  expect(composer.querySelectorAll('input[type="file"]')).toHaveLength(1);
  expect(useComposerStore.getState().refs[0]?.status).toBe("local");
  await dom.click(field('[aria-label="移除 sea.png"]'));
  expect(composer.querySelector(".mq-refs")).toBeNull();
  expect(composer.contains(add)).toBe(true);
  expect(useComposerStore.getState().text).toBe("海边");
  expect(post).not.toHaveBeenCalled();
});

test("游客生成键旁按时长更新胡萝卜报价，切换模式不会访问私有模型接口", async () => {
  await open("/");
  const amount = () =>
    field('[data-slot="composer-tools"] .mq-cost [data-slot="credit-mark"]')?.parentElement
      ?.textContent;
  await dom.click(field('[data-control="mode"]'));
  const video = [...document.querySelectorAll('[role="menuitemradio"]')].find((item) =>
    item.textContent?.startsWith("视频生成"),
  );
  expect(video).toBeDefined();
  await dom.click(video);
  expect(field('[data-control="mode"]')?.getAttribute("aria-expanded")).not.toBe("true");
  expect(amount()).toBe("20");
  expect(get.mock.calls.some(([path]) => path === "/preview-models")).toBe(true);
  await dom.click(field('.mq-param[aria-label^="视频时长"]'));
  const eight = Array.from(document.querySelectorAll('[role="menuitemradio"]')).find(
    (item) => item.textContent?.trim() === "8 秒",
  );
  await dom.click(eight);
  expect(amount()).toBe("32");
  await dom.click(field('[data-control="mode"]'));
  const image = [...document.querySelectorAll('[role="menuitemradio"]')].find((item) =>
    item.textContent?.startsWith("图片生成"),
  );
  expect(image).toBeDefined();
  await dom.click(image);
  expect(field('[data-control="mode"]')?.getAttribute("aria-expanded")).not.toBe("true");
  expect(amount()).toBe("2");
  expect(get.mock.calls.some(([path]) => path === "/models")).toBe(false);
});

test("受保护链接经登录页注册后回到原地址，保留查询串和锚点", async () => {
  const path = "/cli/authorize?code=A%2BB&from=web#confirm";
  await open(path, { register: true });
  expect(router.state.location.pathname).toBe("/login");
  expect(new URLSearchParams(router.state.location.search).get("next")).toBe(path);
  await dom.click(button("注册"));
  expect(document.querySelectorAll("#reg-username")).toHaveLength(0);
  await dom.type(field("#reg-email"), "test@example.com");
  await dom.type(field("#reg-password"), "example1");
  await dom.type(field("#reg-confirm"), "example1");
  await submit();
  expect(getToken()).toBe("test-session");
  expect(window.location.pathname + window.location.search + window.location.hash).toBe(path);
});

test("邮箱注册自动分配独立账号，注册成功进入自己的资料页", async () => {
  await open("/?tab=register", { register: true, verify: true });
  expect(document.querySelectorAll("#reg-username")).toHaveLength(0);
  await dom.type(field("#reg-email"), "director@example.com");
  await dom.type(field("#reg-code"), "038617");
  await dom.type(field("#reg-password"), "example1");
  await dom.type(field("#reg-confirm"), "example1");
  await submit();
  const request = post.mock.calls.find(([url]) => url === "/auth/register")?.[1];
  expect(request).toMatchObject({ email: "director@example.com", code: "038617" });
  expect(request.username).toMatch(/^miiqo_[0-9a-f]{16}$/);
  expect(router.state.location.pathname).toBe("/profile");
  expect(router.state.location.search).toBe("?tab=profile");
});

test("从生成框注册后继续编辑原草稿，等待本人确认生成", async () => {
  await open("/", { register: true });
  await dom.type(field("[data-miiqo-prompt]"), "海岸上的晚霞");
  await dom.click(field(".mq-login"));
  await dom.click(button("注册"));
  expect(field('[role="dialog"]')?.textContent).not.toContain("海岸上的晚霞");
  expect(field('[role="dialog"] button[type="submit"]')?.textContent).toContain("注册并继续创作");
  await dom.type(field("#reg-email"), "sky@example.com");
  await dom.type(field("#reg-password"), "example1");
  await dom.type(field("#reg-confirm"), "example1");
  await submit();
  expect(router.state.location.pathname).toBe("/");
  expect(document.querySelector<HTMLTextAreaElement>("[data-miiqo-prompt]")?.value).toBe(
    "海岸上的晚霞",
  );
  expect(post.mock.calls.map(([path]) => path)).toEqual(["/auth/register"]);
});

test("关闭注册和精选作品时，即使有作品数据也只展示登录入口，仍可找回密码", async () => {
  await open("/?tab=register");
  expect(document.body.textContent).toContain("暂未开放注册");
  expect(document.querySelectorAll("#reg-email")).toHaveLength(0);
  expect(document.querySelectorAll(".mq-showcase").length).toBe(0);
  await dom.click(button("忘记密码？"));
  expect(field("#forgot-email")).not.toBeNull();
});

test("找回密码直达入口显示找回表单，开启精选时提供作品入口", async () => {
  await open("/?tab=forgot", { showOnLogin: true });
  expect(field(".mq-showcase")).not.toBeNull();
  expect(field("#forgot-email")).not.toBeNull();
});

test("登录页末尾有斜杠时仍自动打开登录表单", async () => {
  await open("/login/");
  expect(field("#username")).not.toBeNull();
});

test("已登录访问登录页时忽略再次指向登录页的 next", async () => {
  setToken("test-session", Math.floor(Date.now() / 1000) + 600);
  await open("/login?next=" + encodeURIComponent("/LOGIN/?next=/cli/authorize"));
  expect(router.state.location.pathname).toBe("/");
  expect(field("[data-miiqo-prompt]")).not.toBeNull();
});

test("登录态写入中断时撤回已写入的令牌，留在表单允许重试", async () => {
  await open("/login");
  await fillLogin();
  const storage = dom.win.Storage.prototype;
  const write = storage.setItem;
  const save = spyOn(storage, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (key === "video_design_token_expire_at") throw new Error("quota");
    write.call(this, key, value);
  });
  try {
    await submit();
    expect(getToken()).toBeNull();
    expect(field('[role="alert"]')?.textContent).toBe("请求失败");
    expect(field("#password")?.hasAttribute("disabled")).toBe(false);
  } finally {
    save.mockRestore();
  }
});

test("访客可以发现工作区，切换创作方式不请求私有数据，登录后展示原版输入卡片和导航", async () => {
  await open("/");
  for (const url of ["/canvases?scope=all", "/assets", "/drama", "/marketing"]) {
    expect(field('a[href="' + url + '"]')).not.toBeNull();
  }
  const tabs = () => Array.from(document.querySelectorAll('[role="tab"]'));
  expect(tabs().map((node) => node.textContent)).toEqual(["生成", "画布", "短剧", "营销"]);
  await dom.type(field("[data-miiqo-prompt]"), "傍晚的海岸线");
  await dom.click(tabs()[1]);
  expect(tabs()[1].getAttribute("aria-selected")).toBe("true");
  expect(
    get.mock.calls.some(([path]) =>
      ["/canvas", "/models", "/me", "/credits", "/conversations"].includes(path),
    ),
  ).toBe(false);
  await dom.click(tabs()[0]);
  expect(document.querySelector<HTMLTextAreaElement>("[data-miiqo-prompt]")?.value).toBe(
    "傍晚的海岸线",
  );
  await dom.click(field(".mq-login"));
  await fillLogin();
  await submit();
  expect(field('[data-slot="composer"][data-placement="page"]')).not.toBeNull();
  expect(field('[data-slot="sidebar"]')?.getAttribute("data-state")).toBe("expanded");
  expect(document.body.textContent).toContain("对话");
  expect(post).toHaveBeenCalledTimes(1);
});

test("登录后余额和预估积分都使用胡萝卜，余额不足时仍禁止提交", async () => {
  setToken("test-session", Math.floor(Date.now() / 1000) + 600);
  await open("/");
  const model = {
    key: "image-test",
    kind: "image",
    label: "测试模型",
    capabilities: defaultCapabilities("image"),
    pricing: { billing: "per_call", unit: 8 },
  } as const;
  await dom.act(() => {
    useComposerStore.setState({ mode: "image", text: "云边的兔子" });
    useComposerModelsStore.setState({
      byKind: { image: { status: "ready", models: [model], loadedAt: Date.now() } },
    });
  });

  const balance = field('[data-slot="site-header"] button[aria-label^="胡萝卜"]');
  const estimate = field('[data-slot="composer-tools"] .mq-cost');
  expect(balance?.querySelector("svg.lucide-carrot")?.getAttribute("aria-hidden")).toBe("true");
  expect(estimate?.querySelector("svg.lucide-carrot")?.getAttribute("aria-hidden")).toBe("true");
  expect(estimate?.textContent).toBe("8");
  expect(estimate?.getAttribute("title")).toContain("可用 6");
  expect(field('[data-slot="composer"] button[type="submit"]')?.hasAttribute("disabled")).toBe(
    true,
  );
  expect(balance?.querySelector("number-flow-react")).toHaveProperty("data.value", 6);

  await dom.click(balance);
  const details = field('[data-slot="popover-content"]');
  expect(details?.querySelector("svg.lucide-carrot")).toBeTruthy();
  expect(details?.textContent).toContain("总余额12");
  expect(details?.textContent).toContain("生成中冻结6");
});

test("选择短剧后登录仍在短剧工作区，从侧栏回创作可看到生成框", async () => {
  await open("/");
  await dom.click(button("短剧"));
  await dom.click(field(".mq-create"));
  await fillLogin();
  await submit();
  expect(field('[data-slot="drama-tab"]')).not.toBeNull();
  expect(field('[data-slot="drama-tab"] a[href="/drama"]')).not.toBeNull();
  await dom.click(field('[data-slot="sidebar-menu"] a[href="/"]'));
  expect(field("[data-miiqo-prompt]")).not.toBeNull();
});
test("从受保护页面取消登录后回到公开首页，随后创作不再带旧跳转", async () => {
  await open("/assets");
  await dom.click(field('[data-slot="dialog-close"]'));
  expect(router.state.location.pathname).toBe("/");
  expect(router.state.location.search).toBe("");
});

test("居中登录弹窗切换天色保留表单，密码输入、注册和找回分别触发对应动作", async () => {
  await open("/login", { register: true, verify: true });
  const stage = field('[data-slot="auth-stage"]');
  const dialog = stage?.closest('[data-slot="dialog-content"]');
  expect(dialog?.classList.contains("inset-0")).toBe(false);
  expect(dialog?.classList.contains("translate-none")).toBe(false);
  expect(dialog?.classList.contains("top-1/2")).toBe(true);
  expect(dialog?.classList.contains("left-1/2")).toBe(true);
  expect(stage?.querySelector('[data-slot="dialog-title"]')?.textContent).toBe("欢迎回来，导演");
  expect(stage?.querySelector('[data-slot="auth-film"]')).toBeNull();
  expect(!!stage?.querySelector('[data-slot="auth-director"]')?.closest("button")).toBe(false);
  const actor = () =>
    stage?.querySelector('[data-slot="auth-director"]')?.getAttribute("data-pose");
  const canvas = stage?.querySelector('[data-slot="auth-director"] canvas');
  expect(canvas?.getAttribute("aria-label")).toBe("Miiqo");
  expect(stage?.querySelector(".mq-entry-art img")).toBeNull();
  expect(actor()).toBe("take");
  await dom.act(() => document.querySelector<HTMLInputElement>("#username")?.focus());
  expect(actor()).toBe("look");
  await fillLogin();
  await dom.act(() => document.querySelector<HTMLInputElement>("#password")?.focus());
  expect(actor()).toBe("sleep");
  await dom.click(stage?.querySelector('button[aria-label="显示密码"]'));
  const controls = stage?.querySelector(".mq-entry-controls");
  expect(controls?.querySelectorAll("button").length).toBe(2);
  expect(controls?.querySelector('[aria-label="语言"]')).toBeTruthy();
  const scenes = controls?.querySelector('[aria-label="场景主题"]');
  await dom.click(scenes);
  const choices = [...document.querySelectorAll('[role="menuitemradio"]')];
  expect(choices.map((option) => option.textContent)).toEqual(["跟随时间", "晨光", "晚霞", "星空"]);
  await dom.click(choices[2]);
  expect(scenes?.getAttribute("aria-expanded")).not.toBe("true");
  expect(stage?.getAttribute("data-scene")).toBe("sunset");
  expect(document.querySelector<HTMLInputElement>("#password")?.type).toBe("text");
  expect(document.querySelector<HTMLInputElement>("#username")?.value).toBe("miiqo");
  expect(actor()).toBe("sleep");
  await dom.click(button("注册"));
  expect(actor()).toBe("wave");
  expect(stage?.querySelector('[data-slot="auth-director"] canvas') === canvas).toBe(true);
  await dom.act(() => document.querySelector<HTMLInputElement>("#reg-code")?.focus());
  expect(actor()).toBe("monitor");
  await dom.click(stage?.querySelector('button[role="tab"]'));
  await dom.click(button("忘记密码？"));
  expect(actor()).toBe("think");
  expect(stage?.querySelector('[data-slot="auth-director"] canvas') === canvas).toBe(true);
  expect(field('[data-slot="auth-draft"]')).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test("打开和关闭登录弹窗保留灵感广场筛选与输入框", async () => {
  await open("/", { register: true });
  const search = field('.mq-gallery input[type="search"]') as HTMLInputElement;
  expect(search).toBeTruthy();
  await dom.type(search, "miniature");
  await dom.click(field(".mq-login"));
  expect(field('[data-slot="auth-stage"]')).toBeTruthy();
  expect(field('.mq-gallery input[type="search"]') === search).toBe(true);
  await dom.click(field(".mq-entry-close"));
  expect(field('.mq-gallery input[type="search"]')).toHaveProperty("value", "miniature");
  expect(post).not.toHaveBeenCalled();
});

test("仅有参考素材时也可继续创作，登录框关闭后可继续编辑", async () => {
  await open("/");
  await dom.act(() =>
    useComposerStore
      .getState()
      .addRef({ kind: "image", id: "local", name: "rain.png", status: "local" }),
  );
  await dom.click(field(".mq-login"));
  expect(field('[data-slot="auth-draft"]')).toBeNull();
  expect(field('[role="dialog"] button[type="submit"]')?.textContent).toContain("登录并继续创作");
  await dom.click(field('[data-slot="dialog-close"]'));
  expect(useComposerStore.getState().refs[0]?.id).toBe("local");
  expect(post).not.toHaveBeenCalled();
});

test("侧栏我的作品进入混排视图，最近画布分组仍直达个人画布", async () => {
  setToken("test-session", Math.floor(Date.now() / 1000) + 600);
  await open("/");
  const all = field('[data-slot="sidebar-menu"] a[href="/canvases?scope=all"]');
  expect(all?.textContent).toContain("我的作品");
  expect(field('a[href="/canvases"]')).not.toBeNull();
  await dom.click(all);
  expect(router.state.location.pathname + router.state.location.search).toBe("/canvases?scope=all");
  expect(
    field('[data-slot="sidebar-menu"] a[href="/canvases?scope=all"]')?.hasAttribute("data-active"),
  ).toBe(true);
  expect(button("全部")?.getAttribute("aria-selected")).toBe("true");
  await dom.click(button("个人短剧"));
  expect(router.state.location.search).toBe("?scope=drama");
  expect(button("个人短剧")?.getAttribute("aria-selected")).toBe("true");
});

test("访客切换语言后菜单自动收起，当前提示词、模型和报价保留", async () => {
  const { i18n, switchLocale } = await import("@/i18n");
  const initial = i18n.language;
  await open("/");
  try {
    await dom.type(field("[data-miiqo-prompt]"), "清晨驶入海岸的列车");
    const model = () => field('[data-control="model"]')?.textContent;
    const quote = () => field(".mq-cost")?.textContent;
    const selected = model();
    const price = quote();
    const trigger = field('[aria-label="语言"]');
    await dom.click(trigger);
    const english = [...document.querySelectorAll('[role="menuitemradio"]')].find(
      (el) => el.textContent === "English",
    );
    expect(english).toBeDefined();
    await dom.click(english);
    expect(i18n.language).toBe("en-US");
    expect(trigger?.getAttribute("aria-expanded")).not.toBe("true");
    expect(model()).toBe(selected);
    expect(quote()).toBe(price);
    expect((field("[data-miiqo-prompt]") as HTMLTextAreaElement).value).toBe("清晨驶入海岸的列车");
  } finally {
    await dom.act(async () => {
      await switchLocale(initial === "en-US" ? "en-US" : "zh-CN", {
        loggedIn: () => false,
        saveToAccount: async () => {},
      });
    });
  }
});

test("验证码登录沿用已有邮箱，倒计时随地址切换，输错后可重试并继续创作", async () => {
  await open("/", { emailLogin: true });
  await dom.type(field("[data-miiqo-prompt]"), "雨中电车");
  await dom.click(field(".mq-login"));
  await dom.type(field("#username"), "Sky@example.com");
  await dom.click(button("邮箱验证码登录"));
  expect(field("#login-email")).toHaveProperty("value", "Sky@example.com");
  const director = field('[data-slot="auth-director"] canvas');
  expect(director).toBeTruthy();
  await dom.click(button("发送验证码"));
  expect(field("#login-code")?.getAttribute("autocomplete")).toBe("one-time-code");
  expect(field(".mq-auth-submit")?.textContent?.trim()).toBe("登录并继续创作");
  expect(!!field(".mq-auth-submit svg")).toBe(false);
  expect(post.mock.calls[0].slice(0, 2)).toEqual([
    "/auth/login/code",
    { email: "sky@example.com" },
  ]);
  expect(field(".mq-auth-send")).toHaveProperty("disabled", true);
  expect(document.activeElement?.id).toBe("login-code");
  expect(field('[data-slot="auth-director"] canvas') === director).toBe(true);
  await dom.click(button("使用密码登录"));
  await dom.click(button("邮箱验证码登录"));
  expect(field(".mq-auth-send")).toHaveProperty("disabled", true);
  expect(post).toHaveBeenCalledTimes(1);
  await dom.type(field("#login-code"), "88888");
  await dom.type(field("#login-email"), "another@example.com");
  expect(field("#login-code")).toBeNull();
  expect(button("发送验证码")).toHaveProperty("disabled", false);
  await dom.type(field("#login-email"), "sky@example.com");
  expect(field(".mq-auth-send")).toHaveProperty("disabled", true);
  await dom.type(field("#login-code"), "12-34 56");
  post.mockRejectedValueOnce(new ApiError("expired", 53003, 400));
  await submit();
  expect(field('[role="alert"]')?.textContent).toContain("验证码错误或已过期");
  expect(getToken()).toBeNull();
  await dom.type(field("#login-code"), "001278");
  await submit();
  expect(post.mock.calls.map(([path]) => path)).toEqual([
    "/auth/login/code",
    "/auth/login/email",
    "/auth/login/email",
  ]);
  expect(post.mock.calls[2][1]).toEqual({ email: "sky@example.com", code: "001278" });
  expect(getRole()).toBe("user");
  expect(document.querySelector<HTMLTextAreaElement>("[data-miiqo-prompt]")?.value).toBe(
    "雨中电车",
  );
});

test("验证码登录按配置提供，发送失败后可以返回密码登录", async () => {
  await open("/login", { emailLogin: true });
  await dom.click(button("邮箱验证码登录"));
  expect(button("发送验证码")).toHaveProperty("disabled", true);
  await dom.type(field("#login-email"), "sky@example.com");
  post.mockRejectedValueOnce(new ApiError("请稍后再试", 10003, 429));
  await dom.click(button("发送验证码"));
  expect(field('[role="alert"]')?.textContent).toContain("请稍后再试");
  expect(button("发送验证码")).toHaveProperty("disabled", false);
  await dom.click(button("使用密码登录"));
  expect(field("#username")).toHaveProperty("value", "sky@example.com");
  expect(field('[role="alert"]')).toBeNull();
  expect(field("#login-code")).toBeNull();
});

test("旧服务只开放注册验证码时保留密码登录", async () => {
  await open("/login", { register: true, verify: true });
  expect(button("邮箱验证码登录")).toBeUndefined();
  expect(document.querySelector('script[src*="accounts.google.com"]')).toBeNull();
  await fillLogin();
  await submit();
  expect(post.mock.calls.map(([path]) => path)).toEqual(["/auth/login"]);
});

test("Google 按钮按后端配置渲染，验证返回时沿用当前受保护的目标页面", async () => {
  const client = "test.apps.googleusercontent.com";
  let init:
    | { client_id: string; nonce: string; callback: (response: { credential: string }) => void }
    | undefined;
  const google = {
    accounts: {
      id: {
        initialize: (options: NonNullable<typeof init>) => {
          init = options;
        },
        renderButton: (el: HTMLElement) => {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = "使用 Google 登录";
          b.onclick = () => init?.callback({ credential: "example-id-token" });
          el.appendChild(b);
        },
      },
    },
  };
  Object.defineProperty(window, "google", { configurable: true, value: google });
  try {
    await open("/login?next=%2Fcanvases", { googleClient: client });
    expect(init?.client_id).toBe(client);
    expect(init?.nonce).toHaveLength(36);
    await dom.click(button("使用 Google 登录"));
    expect(post.mock.calls[0].slice(0, 2)).toEqual([
      "/auth/login/google",
      { credential: "example-id-token", nonce: init?.nonce },
    ]);
    expect(router.state.location.pathname).toBe("/canvases");
    expect(getRole()).toBe("user");
  } finally {
    Reflect.deleteProperty(window, "google");
  }
});

test("Google 服务未加载时可用密码与验证码登录，离开弹窗后忽略过期的回调", async () => {
  let late: ((r: { credential: string }) => void) | undefined;
  Object.defineProperty(window, "google", {
    configurable: true,
    value: {
      accounts: {
        id: {
          initialize: (args: { callback: typeof late }) => {
            late = args.callback;
          },
          renderButton: () => {},
        },
      },
    },
  });
  try {
    await open("/login", { googleClient: "test.apps.googleusercontent.com", emailLogin: true });
    expect(field("#username")).toBeTruthy();
    expect(button("邮箱验证码登录")).toBeDefined();
    expect(late).toBeFunction();
    await dom.click(field('[data-slot="dialog-close"]'));
    await dom.act(() => late?.({ credential: "ignored" }));
    expect(post).not.toHaveBeenCalled();
  } finally {
    Reflect.deleteProperty(window, "google");
  }
});

const entryOptions = { register: true, verify: true, emailLogin: true, emailEntry: true };
const existingSession = () => ({
  token: "existing",
  role: "user",
  expire_at: Math.floor(Date.now() / 1000) + 600,
});

test("首页和弹窗都能直接打开注册，切换保留邮箱且不会提前发码", async () => {
  await open("/", entryOptions);
  await dom.click(field(".mq-register"));
  expect(field(".mq-entry")?.getAttribute("data-mode")).toBe("register");
  const actor = field('[data-slot="auth-director"]');
  expect(actor?.getAttribute("data-pose")).toBe("wave");
  const canvas = actor?.querySelector("canvas");
  expect(canvas).toBeTruthy();
  expect(field(".mq-entry-title")?.textContent).toContain("加入 Miiqo");
  expect(field(".mq-auth-submit")?.textContent).toContain("获取注册验证码");
  await dom.type(field("#entry-email"), "hello@gmail.com");
  await dom.click(field(".mq-auth-modes [role=tab]:first-child"));
  expect(field(".mq-entry")?.getAttribute("data-mode")).toBe("login");
  expect(actor?.getAttribute("data-pose")).toBe("board");
  expect(field(".mq-auth-modes [role=tab]:last-child")?.textContent).toBe("注册");
  await dom.click(field(".mq-auth-modes [role=tab]:last-child"));
  expect(field('[data-slot="auth-director"] canvas') === canvas).toBe(true);
  expect(actor?.getAttribute("data-pose")).toBe("wave");
  expect(field("#entry-email")).toHaveProperty("value", "hello@gmail.com");
  expect(post).not.toHaveBeenCalled();
  await submit();
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/auth/email/code"]);
  expect(field("#entry-code")).toBeTruthy();
  expect(field(".mq-auth-modes [role=tab]:last-child")).toBeNull();
});

test("密码登录可直接进入邮箱注册，保留邮箱但不沿用登录密码", async () => {
  await open("/login", entryOptions);
  await dom.click(button("使用密码登录"));
  expect(field(".mq-auth-submit")?.textContent?.trim()).toBe("登录");
  expect(!!field(".mq-auth-submit svg")).toBe(false);
  await dom.type(field("#username"), "hello@gmail.com");
  await dom.type(field('input[autocomplete="current-password"]'), "example1");
  await dom.click(field(".mq-auth-modes [role=tab]:last-child"));
  expect(field(".mq-entry")?.getAttribute("data-mode")).toBe("register");
  expect(field("#entry-email")).toHaveProperty("value", "hello@gmail.com");
  await dom.click(button("使用密码登录"));
  expect(field('input[autocomplete="current-password"]')).toHaveProperty("value", "");
  expect(post).not.toHaveBeenCalled();
});

test("统一入口关闭注册后不显示注册按钮，访问注册链接时提示已关闭", async () => {
  await open("/login?tab=register", { ...entryOptions, register: false });
  expect(field(".mq-register")).toBeNull();
  expect(field(".mq-auth-modes [role=tab]:last-child")).toBeNull();
  expect(document.body.textContent).toContain("暂未开放注册");
});

test("统一入口只输入邮箱，六位码粘贴后老用户直接继续原来的创作", async () => {
  await open("/", entryOptions);
  await dom.type(field("[data-miiqo-prompt]"), "小兔的第一幕");
  await dom.click(field(".mq-login"));
  expect(field('[role="dialog"]')?.querySelectorAll("input:not([type=hidden])")).toHaveLength(1);
  expect(document.querySelectorAll("[role=dialog] [role=tab]")).toHaveLength(2);
  expect(field("#entry-email")).toBeTruthy();
  await dom.type(field("#entry-email"), "SKY@example.com");
  await submit();
  expect(post.mock.calls[0].slice(0, 2)).toEqual([
    "/auth/email/code",
    { email: "sky@example.com" },
  ]);
  expect(document.activeElement?.id).toBe("entry-code");
  expect(field("#entry-code")?.getAttribute("autocomplete")).toBe("one-time-code");
  post.mockResolvedValueOnce({ session: existingSession() });
  await dom.type(field("#entry-code"), "０１ ２-345");
  expect(post.mock.calls[1].slice(0, 2)).toEqual([
    "/auth/email/verify",
    { email: "sky@example.com", code: "012345" },
  ]);
  expect(post).toHaveBeenCalledTimes(2);
  expect(getToken()).toBe("existing");
  expect(field("[data-miiqo-prompt]")).toHaveProperty("value", "小兔的第一幕");
});

test("新用户先确认邮箱再创建，设置密码前没有会话，创建后回到访问目标", async () => {
  await open("/login?tab=register&next=%2Fcanvases", entryOptions);
  expect(field("#reg-email")).toBeNull();
  await dom.type(field("#entry-email"), "new@gmail.com");
  await submit();
  post.mockRejectedValueOnce(new ApiError("expired", 53003, 400));
  await dom.type(field("#entry-code"), "100000");
  expect(field("[role=alert]")?.textContent).toContain("验证码错误或已过期");
  post.mockResolvedValueOnce({ registration_ticket: "one-time-ticket" });
  await dom.type(field("#entry-code"), "012345");
  expect(field("#entry-code")).toBeNull();
  expect(getToken()).toBeNull();
  expect(field("#entry-secret")?.getAttribute("autocomplete")).toBe("new-password");
  expect(
    field('[role="dialog"]')?.querySelectorAll('input[autocomplete="new-password"]'),
  ).toHaveLength(1);
  await dom.type(field("#entry-secret"), "short");
  await submit();
  expect(post).toHaveBeenCalledTimes(3);
  expect(field('[role="alert"]')?.textContent).toContain("至少");
  await dom.type(field("#entry-secret"), "tangerine-308");
  await submit();
  expect(post.mock.calls[3][0]).toBe("/auth/register");
  expect(post.mock.calls[3][1]).toMatchObject({
    registration_ticket: "one-time-ticket",
    email: "new@gmail.com",
  });
  expect(post.mock.calls[3][1]).not.toHaveProperty("code");
  expect(getRole()).toBe("user");
  expect(router.state.location.pathname).toBe("/canvases");
});

test("改地址、返回密码和找回时保留邮箱，返回原邮箱能继续输入验证码", async () => {
  await open("/login", entryOptions);
  await dom.type(field("#entry-email"), "sky@example.com");
  await submit();
  await dom.type(field("#entry-code"), "123");
  await dom.click(button("修改邮箱"));
  expect(field("#entry-code")).toBeNull();
  await dom.type(field("#entry-email"), "second@example.com");
  await dom.click(button("使用密码登录"));
  expect(field("#username")).toHaveProperty("value", "second@example.com");
  await dom.click(button("忘记密码？"));
  expect(field("#forgot-email")).toHaveProperty("value", "second@example.com");
  const back = [...document.querySelectorAll("button")].find(
    (el) => el.textContent?.trim() === "返回登录",
  );
  expect(back).toBeDefined();
  await dom.click(back);
  expect(button("用邮箱继续")).toBeDefined();
  await dom.click(button("用邮箱继续"));
  await dom.type(field("#entry-email"), "sky@example.com");
  await submit();
  expect(field("#entry-code")).toHaveProperty("value", "");
  expect(post).toHaveBeenCalledTimes(1);
  expect(field(".mq-auth-send")).toHaveProperty("disabled", true);
});

test("直达注册页的新用户验证成功后只创建一次，无草稿时进入个人资料", async () => {
  await open("/login?tab=register", entryOptions);
  expect(field(".mq-auth-submit")?.textContent).toContain("获取注册验证码");
  await dom.type(field("#entry-email"), "artist@gmail.com");
  await submit();
  post.mockResolvedValueOnce({ registration_ticket: "one-use" });
  await dom.type(field("#entry-code"), "246810");
  await dom.click(button("修改邮箱"));
  await submit();
  expect(!!field("#entry-secret")).toBe(true);
  await dom.type(field("#entry-secret"), "sunset-2026");
  const form = field("[role=dialog] form") as HTMLFormElement;
  await dom.act(async () => {
    form.requestSubmit();
    form.requestSubmit();
  });
  expect(post.mock.calls.map(([path]) => path)).toEqual([
    "/auth/email/code",
    "/auth/email/verify",
    "/auth/register",
  ]);
  expect(router.state.location.pathname + router.state.location.search).toBe(
    "/profile?tab=profile",
  );
});

test.each([true, false])(
  "入口配置待定时登录可用且注册仅占位，返回后按开关展示（%s）",
  async (register) => {
    const gate = Promise.withResolvers<void>();
    await open("/", { ...entryOptions, register, authReady: gate.promise });
    const login = field(".mq-login");
    expect(login).toHaveProperty("disabled", false);
    expect(field(".mq-register")).toBeNull();
    expect(field(".mq-guest-auth > span[aria-hidden=true]")).toBeTruthy();
    expect(document.querySelectorAll(".mq-guest-auth button")).toHaveLength(1);
    await dom.click(login);
    expect(field('[data-slot="auth-stage"]')).toBeTruthy();
    await dom.act(async () => gate.resolve());
    expect(field(".mq-login") === login).toBe(true);
    expect(field(".mq-guest-auth > span[aria-hidden=true]")).toBeNull();
    expect(!!field(".mq-register")).toBe(register);
    expect(post).not.toHaveBeenCalled();
  },
);

test("入口配置返回前避免先弹密码框再丢掉用户已经输入的内容", async () => {
  const gate = Promise.withResolvers<void>();
  await open("/login", { ...entryOptions, authReady: gate.promise });
  expect(!!field("#username")).toBe(false);
  expect(!!field("#entry-email")).toBe(false);
  await dom.act(async () => gate.resolve());
  expect(!!field("#entry-email")).toBe(true);
});
test("入口配置失败时仍可使用用户名和密码", async () => {
  const gate = Promise.withResolvers<void>();
  await open("/login", { authReady: gate.promise });
  await dom.act(async () => gate.reject(new Error("offline")));
  await fillLogin();
  await submit();
  expect(getRole()).toBe("user");
});
