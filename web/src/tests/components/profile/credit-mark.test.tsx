import { afterAll, beforeAll, expect, test } from "bun:test";
import { MemoryRouter } from "react-router";

import { CreditsTab } from "@/pages/profile/credits-tab";
import { OverviewTab } from "@/pages/profile/overview-tab";
import { useCreditsStore } from "@/store/credits";
import instance from "@/utils/requests/request";

import { installDom, type DomEnv } from "../../helpers/dom";

const mark = 'svg.lucide-carrot[data-slot="credit-mark"]';
const credits = { available: 1234567890, balance: 1234567890, frozen: 0 };
const ledgerIcons = {
  freeze: "snowflake",
  settle: "receipt",
  refund: "undo-2",
  admin_adjust: "shield",
  initial: "gift",
  recharge: "wallet",
};
const items = Object.keys(ledgerIcons).map((type, index) => ({
  id: index + 1,
  type,
  amount: 10,
  created_at: "2026-10-09T00:00:00Z",
}));
const summary = {
  tz: "Asia/Shanghai",
  start: "2026-10-08T00:00:00+08:00",
  end: "2026-10-09T00:00:00+08:00",
  as_of: "2026-10-08T16:00:00Z",
  total_credits: 0,
  years: [],
  buckets: [],
};
const responses: Record<string, unknown> = {
  "/credits": credits,
  "/me/credits/ledger": { items, total: items.length, page: 1, page_size: 20 },
  "/me/stats": { spent_credits: 9876543210 },
  "/me/period-summary": summary,
  "/me/period-usage": { summary, total_credits: 0, categories: [], models: [] },
};

let dom: DomEnv;
const originalAdapter = instance.defaults.adapter;
const originalCredits = useCreditsStore.getState().credits;

beforeAll(async () => {
  dom = await installDom();
  instance.defaults.adapter = async (config) => ({
    data: { code: 0, msg: "ok", data: responses[config.url!] },
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  });
});

afterAll(() => {
  instance.defaults.adapter = originalAdapter;
  useCreditsStore.setState({ credits: originalCredits });
  dom.restore();
});

test("可用、余额和冻结各标记一次，长数字独占一行，流水沿用各自的类型图标", async () => {
  const { container, unmount } = await dom.mount(
    <MemoryRouter>
      <CreditsTab />
    </MemoryRouter>,
  );
  try {
    const marks = [...container.querySelectorAll(mark)];
    expect(marks.map((icon) => icon.parentElement?.textContent)).toEqual(["可用", "余额", "冻结"]);
    const amounts = container.querySelectorAll("number-flow-react");
    expect(amounts).toHaveLength(3);
    expect(amounts[0]).toHaveProperty("data.value", credits.available);
    expect(amounts[2]).toHaveProperty("data.value", 0);
    for (const amount of amounts) {
      expect(amount.parentElement?.querySelector(mark)).toBeNull();
      expect(amount.parentElement?.classList.contains("overflow-x-auto")).toBe(true);
    }
    const rows = container.querySelectorAll("li");
    expect(rows).toHaveLength(items.length);
    Object.values(ledgerIcons).forEach((icon, index) => {
      expect(rows[index].querySelector(".lucide-" + icon)).not.toBeNull();
    });
  } finally {
    await unmount();
  }
});

test("概览的四张统计卡只在累计消耗积分标题显示标记", async () => {
  const { container, unmount } = await dom.mount(
    <MemoryRouter>
      <OverviewTab />
    </MemoryRouter>,
  );
  try {
    const stats = container.firstElementChild!.firstElementChild!;
    const marks = stats.querySelectorAll(mark);
    expect(marks).toHaveLength(1);
    expect(marks[0].getAttribute("aria-hidden")).toBe("true");
    expect(marks[0].parentElement?.textContent).toBe("累计消耗胡萝卜");
    const amount = marks[0].parentElement?.nextElementSibling;
    expect(amount?.querySelector("number-flow-react")).toHaveProperty("data.value", 9876543210);
    expect(amount?.classList.contains("overflow-x-auto")).toBe(true);
  } finally {
    await unmount();
  }
});
