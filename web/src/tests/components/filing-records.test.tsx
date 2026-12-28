import { afterAll, afterEach, beforeAll, expect, mock, spyOn, test } from "bun:test";
import i18n from "i18next";
import type { FilingBatch } from "@/api/virtual-human/filing-batch";
import { FilingRecordsBody, FilingResultRows } from "@/components/virtual-human/filing-records";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

let dom: DomEnv;
let mounted: Awaited<ReturnType<DomEnv["mount"]>> | undefined;
const get = spyOn(service, "get");
const post = spyOn(service, "post");
const batch = (id: string): FilingBatch => ({
  id,
  mode: "each",
  created_at: "2026-12-21T10:15:00Z",
  paused: false,
  items: [
    {
      asset_id: id,
      image_id: "photo-" + id,
      human_id: "person",
      name: "Frame " + id,
      state: "failed",
      can_retry: true,
    },
  ],
});
const find = (label: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
const row = (id: string) =>
  document.querySelector<HTMLButtonElement>('[data-batch-id="' + id + '"]');

beforeAll(async () => {
  dom = await installStaticMotionDom();
});
afterEach(async () => {
  await mounted?.unmount();
  mounted?.container.remove();
  mounted = undefined;
  get.mockReset();
  post.mockReset();
  await i18n.changeLanguage("zh-CN");
});
afterAll(() => {
  get.mockRestore();
  post.mockRestore();
  dom.restore();
});

test("记录翻页失败重试同一页，返回时保留先前批次和键盘焦点", async () => {
  await i18n.changeLanguage("en-US");
  const first = batch("1"),
    second = batch("2");
  get
    .mockResolvedValueOnce({ items: [first], before: "cursor" })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ items: [first, second] })
    .mockResolvedValueOnce(second);
  mounted = await dom.mount(<FilingRecordsBody open embedded />);
  await dom.click(find("Load more"));
  const error = document.querySelector('[role="alert"]')!;
  expect(error).not.toBeNull();
  expect(
    Boolean(row("1")!.compareDocumentPosition(error) & dom.win.Node.DOCUMENT_POSITION_FOLLOWING),
  ).toBe(true);
  await dom.click(find("Try again"));
  expect(get.mock.calls[2]?.[1]).toMatchObject({ before: "cursor" });
  expect(document.querySelectorAll("[data-batch-id]")).toHaveLength(2);
  await dom.click(row("2"));
  expect(find("Retry 1 item")).toBeDefined();
  await dom.click(find("Back to history"));
  expect(document.activeElement === row("2")).toBe(true);
  expect(row("1")).not.toBeNull();
  expect(get).toHaveBeenCalledTimes(4);
});

test("记录详情读取失败可重试目标批次，详情保留查询原图换图后的记录", async () => {
  const item = batch("5");
  item.items[0]!.current_asset_id = "20";
  get
    .mockResolvedValueOnce({ items: [item] })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(item);
  mounted = await dom.mount(<FilingRecordsBody open embedded assetIds={new Set(["20"])} />);
  expect(row("5")).not.toBeNull();
  await dom.click(row("5"));
  await dom.click(find("重新加载"));
  expect(get.mock.calls[2]?.[0]).toBe("/virtual-human-filings/batches/5");
  expect(document.body.textContent).toContain("已换图");
});

test("双击只重试一次，旧的批次进度不能覆盖操作结果", async () => {
  const old = batch("7");
  let late!: (value: FilingBatch) => void;
  get.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        late = resolve;
      }),
  );
  post.mockResolvedValueOnce({
    ...old,
    items: [{ ...old.items[0], state: "active", can_retry: false }],
  });
  mounted = await dom.mount(<FilingRecordsBody open embedded seed={old} />);
  const retry = find("重试 1 项")!;
  await dom.act(async () => {
    retry.click();
    retry.click();
  });
  expect(post).toHaveBeenCalledTimes(1);
  await dom.act(async () => late(old));
  expect(mounted.container.textContent).toContain("1 项可用");
  expect(find("重试 1 项")).toBeUndefined();
});

test("同图不同渠道合用一个缩略图和查看入口，筛选仅保留需要处理的渠道", async () => {
  await i18n.changeLanguage("en-US");
  const seed = batch("41");
  const row = seed.items[0]!;
  seed.items = [
    { ...row, state: "active", channel: "cn", can_retry: false },
    {
      ...row,
      state: "failed",
      phase: "submission_failed",
      channel: "sea",
      can_retry: false,
      can_replace: true,
      updated_at: seed.created_at,
      elapsed_ms: 2300,
      events: [
        { created_at: seed.created_at, phase: "processing", attempt: 2, request_id: "ref-test" },
      ],
    },
  ];
  const open = mock(() => {});
  mounted = await dom.mount(<FilingResultRows batch={seed} onHuman={open} />);
  expect(document.querySelectorAll('[data-slot="filing-image"]')).toHaveLength(1);
  expect(
    [...document.querySelectorAll("button")].filter((b) => b.textContent === "View person"),
  ).toHaveLength(1);
  await dom.click(find("Needs attention"));
  expect(mounted.container.textContent).toContain("Submission failed");
  expect(mounted.container.textContent).not.toContain("Available");
  expect(mounted.container.textContent).toContain("ref-test");
  expect(mounted.container.textContent).not.toMatch(/[\u4e00-\u9fff]/);
  await dom.click(find("Replace image"));
  expect(open).toHaveBeenCalledWith("person", "photo-41");
});

test("切换状态后迟到的旧列表不会覆盖新筛选", async () => {
  let late!: (value: unknown) => void;
  get
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = resolve;
        }),
    )
    .mockResolvedValueOnce({ items: [batch("12")] });
  mounted = await dom.mount(<FilingRecordsBody open embedded />);
  await dom.click(find("需处理"));
  await dom.act(async () => late({ items: [batch("11")] }));
  expect(row("12")).not.toBeNull();
  expect(row("11")).toBeNull();
});

test("手动刷新保留正在查看的诊断焦点，操作失败后先回读真实状态", async () => {
  const first = batch("1");
  first.items[0]!.diagnostic = { reference_id: "issue-1" };
  const updated = structuredClone(first);
  updated.items[0]!.name = "Updated";
  get
    .mockResolvedValueOnce({ items: [first] })
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce(updated)
    .mockResolvedValueOnce({
      ...updated,
      items: [{ ...updated.items[0], state: "active", can_retry: false }],
    });
  post.mockRejectedValueOnce(new Error("timeout"));
  mounted = await dom.mount(<FilingRecordsBody open embedded />);
  await dom.click(row("1"));
  const details = document.querySelector("summary")!;
  details.focus();
  await dom.click(find("刷新进度"));
  expect(document.activeElement === details).toBe(true);
  expect(document.body.textContent).toContain("Updated");
  await dom.click(find("重试 1 项"));
  expect(document.body.textContent).toContain("1 项可用");
  expect(find("重试 1 项")).toBeUndefined();
  expect(post).toHaveBeenCalledTimes(1);
});

test("需处理的图片都解决后可以直接回看结果，不留下空列表", async () => {
  const previous = batch("80");
  get.mockResolvedValueOnce(previous);
  post.mockResolvedValueOnce({
    ...previous,
    items: [{ ...previous.items[0], state: "active", can_retry: false }],
  });
  mounted = await dom.mount(<FilingRecordsBody open embedded seed={previous} />);
  await dom.click(find("需处理"));
  await dom.click(find("重试 1 项"));
  expect(document.body.textContent).toContain("需处理的项目都已解决");
  await dom.click(find("查看全部图片"));
  expect(document.querySelector('[data-slot="filing-image"]')?.textContent).toContain("Frame 80");
});

test("暂停、继续和恢复查询只对当前批次生效，导出同一份失败清单", async () => {
  const seed = batch("12");
  seed.items.push(
    { asset_id: "13", name: "Waiting", state: "queued" },
    { asset_id: "14", name: "Needs lookup", state: "processing", can_refresh: true },
  );
  const change = (paused: boolean) => ({
    ...seed,
    paused,
    items: seed.items.map((row) =>
      row.asset_id === "13" ? { ...row, state: paused ? "paused" : "queued" } : row,
    ),
  });
  get.mockResolvedValueOnce(seed).mockResolvedValueOnce("name\\tstate\\nClip\\tfailed");
  post
    .mockResolvedValueOnce(change(true))
    .mockResolvedValueOnce(change(false))
    .mockResolvedValueOnce({
      ...seed,
      items: seed.items.map((row) =>
        row.asset_id === "14" ? { ...row, state: "active", can_refresh: false } : row,
      ),
    });
  const save = spyOn(dom.win.HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    expect(this.download).toBe("备案失败-12.tsv");
    expect(this.href.startsWith("blob:")).toBe(true);
  });
  try {
    mounted = await dom.mount(<FilingRecordsBody open embedded seed={seed} />);
    await dom.click(find("暂停待提交项"));
    expect(find("继续提交")).toBeDefined();
    await dom.click(find("继续提交"));
    await dom.click(find("再次查询 1 项"));
    expect(find("再次查询 1 项")).toBeUndefined();
    expect(post.mock.calls.map((entry) => entry[0])).toEqual(
      ["pause", "resume", "refresh"].map(
        (name) => "/virtual-human-filings/batches/12/actions/" + name,
      ),
    );
    await dom.click(find("导出失败清单"));
    expect(get.mock.calls.at(-1)?.[0]).toBe("/virtual-human-filings/batches/12/export");
    expect(save).toHaveBeenCalledTimes(1);
  } finally {
    save.mockRestore();
  }
});

test("后台标签停止重复进度请求，回到前台仅刷新一次", async () => {
  let hidden = false;
  const original = Object.getOwnPropertyDescriptor(document, "hidden");
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  const timers: Array<() => void> = [];
  const timeout = spyOn(window, "setTimeout").mockImplementation(((cb: () => void, ms: number) => {
    if (ms === 5000) timers.push(cb);
    return timers.length;
  }) as never);
  const seed = batch("42");
  const current = {
    ...seed,
    items: [{ ...seed.items[0]!, state: "processing", can_retry: false }],
  };
  get
    .mockResolvedValueOnce(current)
    .mockResolvedValueOnce({ ...seed, items: [{ ...current.items[0], state: "active" }] });
  try {
    mounted = await dom.mount(<FilingRecordsBody open embedded seed={seed} />);
    expect(timers).toHaveLength(1);
    hidden = true;
    await dom.act(async () => timers.shift()!());
    expect(get).toHaveBeenCalledTimes(1);
    expect(timers).toHaveLength(0);
    hidden = false;
    await dom.act(async () => {
      document.dispatchEvent(new dom.win.Event("visibilitychange"));
      document.dispatchEvent(new dom.win.Event("visibilitychange"));
    });
    expect(get).toHaveBeenCalledTimes(2);
    expect(mounted.container.textContent).toContain("1 项可用");
    expect(timers).toHaveLength(0);
  } finally {
    timeout.mockRestore();
    if (original) Object.defineProperty(document, "hidden", original);
    else Reflect.deleteProperty(document, "hidden");
  }
});
