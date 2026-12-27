import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";

import type { useVirtualHumans as HookType } from "@/hooks/use-virtual-humans";
import { installDom, type DomEnv } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

/** 真人库备案状态：有图片审核中时轮询；某次轮询失败不能让界面清空，也不能就此停止轮询 */

let dom: DomEnv;
let useVirtualHumans: typeof HookType;
beforeAll(async () => {
  dom = await installDom();
  useVirtualHumans = (await import("@/hooks/use-virtual-humans")).useVirtualHumans;
});
afterAll(() => dom.restore());

const listing = (status: "pending" | "active") => ({
  items: [
    {
      id: 1,
      name: "林夏",
      images: [{ id: 5, asset_id: "9", status, phase: "", filings: [] }],
    },
  ],
  filing_ready: true,
  filing_channels: [],
});

test("轮询失败后保留已有备案数据并继续轮询，直到恢复", async () => {
  const get = spyOn(service, "get");
  get
    .mockResolvedValueOnce(listing("pending"))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(listing("active"));
  const timers: Array<() => void> = [];
  const setTimeoutSpy = spyOn(window, "setTimeout").mockImplementation(((
    callback: () => void,
    delay?: number,
  ) => {
    if (delay === 3000) timers.push(callback);
    return timers.length as never;
  }) as never);
  function Probe() {
    const { humans, error } = useVirtualHumans(true);
    return <span>{`${humans?.[0]?.images[0]?.status ?? "none"}|${error}`}</span>;
  }
  const mounted = await dom.mount(<Probe />);
  try {
    await dom.flush();
    expect(mounted.container.textContent).toBe("pending|false");
    expect(timers).toHaveLength(1);

    await dom.act(async () => timers.shift()!());
    await dom.flush();
    expect(mounted.container.textContent).toBe("pending|false");
    expect(timers).toHaveLength(1);

    await dom.act(async () => timers.shift()!());
    await dom.flush();
    expect(mounted.container.textContent).toBe("active|false");
  } finally {
    await mounted.unmount();
    setTimeoutSpy.mockRestore();
    get.mockRestore();
  }
});

test("迟到的列表不能覆盖刚刚在真人详情里更新的内容或恢复已移除的人物", async () => {
  let resolveOld!: (value: unknown) => void;
  const get = spyOn(service, "get")
    .mockResolvedValueOnce(listing("active"))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValue({ items: [] });
  function Probe() {
    const { humans, reload, drop } = useVirtualHumans();
    return (
      <>
        <button onClick={reload}>刷新</button>
        <button onClick={() => drop(humans![0]!.id)}>移除</button>
        <output>{humans?.length}</output>
      </>
    );
  }
  const view = await dom.mount(<Probe />);
  try {
    const [reload, drop] = view.container.querySelectorAll("button");
    await dom.click(reload);
    await dom.click(drop);
    await dom.act(async () => resolveOld(listing("active")));
    expect(view.container.querySelector("output")?.textContent).toBe("0");
  } finally {
    await view.unmount();
    get.mockRestore();
  }
});
