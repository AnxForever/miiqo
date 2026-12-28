import { afterAll, afterEach, beforeAll, expect, spyOn, test } from "bun:test";
import * as settings from "@/api/admin/settings";
import type { RelayPriceReport } from "@/api/admin/settings/type";
import { RelayPriceSync } from "@/pages/admin/settings/relay-price-sync";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";

const report: RelayPriceReport = {
  enabled: true,
  interval_minutes: 5,
  checked_at: "2026-12-27T03:02:01Z",
  trigger: "auto",
  items: [
    {
      key: "gpt-image-2",
      label: "GPT Image 2",
      billing: "per_call",
      source: "image.example.com",
      before: 2,
      amount: 2,
      status: "unchanged",
    },
    {
      key: "step-5",
      label: "Step 5",
      billing: "token",
      source: "",
      before: 0,
      amount: 0,
      input: 1,
      output: 3,
      status: "manual",
    },
  ],
};
const read = spyOn(settings, "getRelayPriceReport").mockResolvedValue(report);
const sync = spyOn(settings, "syncRelayPrices").mockResolvedValue({
  ...report,
  trigger: "manual",
  items: [{ ...report.items[0]!, amount: 7, status: "updated" }],
});
let dom: DomEnv;
let view: Awaited<ReturnType<DomEnv["mount"]>>;

beforeAll(async () => {
  dom = await installStaticMotionDom();
});
afterEach(async () => {
  await view.unmount();
  view.container.remove();
  sync.mockClear();
});
afterAll(() => {
  read.mockRestore();
  sync.mockRestore();
  dom.restore();
});

test("打开只读报告，点击后显示新价及旧价", async () => {
  view = await dom.mount(<RelayPriceSync />);
  expect(view.container.textContent).toContain("Step 5");
  expect(view.container.textContent).toContain("image.example.com");
  expect(sync).not.toHaveBeenCalled();
  await dom.click(view.container.querySelector("button"));
  expect(sync).toHaveBeenCalledTimes(1);
  const row = view.container.querySelector("li");
  expect(row?.textContent).toContain("2");
  expect(row?.textContent).toContain("7");
});

test("请求失败仍展示原报告并可再次同步", async () => {
  sync.mockRejectedValueOnce(new Error("offline"));
  view = await dom.mount(<RelayPriceSync />);
  await dom.click(view.container.querySelector("button"));
  expect(view.container.textContent).toContain("Step 5");
  expect(view.container.querySelector("button")?.disabled).toBe(false);
  expect(view.container.querySelector('[role="alert"]')).not.toBeNull();
});

test("非米可部署不展示同步操作", async () => {
  read.mockResolvedValueOnce({ ...report, enabled: false });
  view = await dom.mount(<RelayPriceSync />);
  expect(view.container.querySelector("button")).toBeNull();
});
