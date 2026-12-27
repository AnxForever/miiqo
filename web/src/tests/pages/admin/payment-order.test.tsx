import { expect, mock, spyOn, test } from "bun:test";
import i18n from "i18next";
import type { PaymentOrderDetail, PaymentChannel } from "@/api/admin/payment/type";
import { installStaticMotionDom } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

const order: PaymentOrderDetail = {
  order_no: "MQ-20261227-0753",
  user_id: 7,
  username: "禾",
  product_name: "日落计划",
  amount_fen: 5200,
  credits: 5800,
  method: "wechat",
  provider: "epay",
  provider_name: "测试渠道",
  channel_version: 1,
  status: "pending",
  paid_amount_fen: 0,
  provider_trade_no: "tx-123",
  late_paid: false,
  close_reason: "",
  abnormal_reason: "",
  fail_reason: "",
  created_at: "2026-12-27T08:00:00Z",
  expires_at: "2026-12-27T08:15:00Z",
  paid_at: null,
  credited_at: null,
  closed_at: null,
  notifications: [],
};
const channel = {
  provider: "epay",
  name: "测试渠道",
  can_query: true,
  can_close_upstream: false,
} as PaymentChannel;
const button = (label: string, root: ParentNode = document) =>
  [...root.querySelectorAll("button")].find((el) => el.textContent?.trim() === label)!;
async function sheet(detail: PaymentOrderDetail = order) {
  const dom = await installStaticMotionDom();
  const { OrderSheet } = await import("@/pages/admin/payment/order-sheet");
  const get = spyOn(service, "get").mockResolvedValue(detail);
  const post = spyOn(service, "post").mockRejectedValue(new Error("unexpected request"));
  const changed = mock(() => {});
  const view = await dom.mount(
    <OrderSheet
      orderNo={detail.order_no}
      open
      channels={[channel]}
      onClose={() => {}}
      onChanged={changed}
    />,
  );
  return {
    dom,
    get,
    post,
    changed,
    async end() {
      await view.unmount();
      get.mockRestore();
      post.mockRestore();
      dom.restore();
    },
  };
}

test("查单互斥，详情刷新失败仍展示已入账结果，重试仅重读详情", async () => {
  const { dom, get, post, changed, end } = await sheet();
  const done = Promise.withResolvers<{ order_no: string; status: string }>();
  post.mockReturnValue(done.promise);
  try {
    const query = button("查单");
    const close = button("关单");
    await dom.act(async () => {
      query.click();
      query.click();
      close.click();
    });
    expect(post).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    get.mockRejectedValueOnce(new Error("offline"));
    await dom.act(async () => {
      done.resolve({ order_no: order.order_no, status: "credited" });
    });
    expect(changed).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("已入账");
    expect(button("查单").disabled).toBe(true);
    expect(button("关单").disabled).toBe(true);
    get.mockResolvedValueOnce({
      ...order,
      status: "credited",
      paid_amount_fen: 5200,
      notifications: null,
    });
    await dom.click(button("重新读取详情"));
    expect(get).toHaveBeenCalledTimes(3);
    expect(post).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain("重新读取详情");
  } finally {
    await end();
  }
});

test("关单二次确认，取消、失败重试、渠道已付款时入账并刷新", async () => {
  const { dom, get, post, changed, end } = await sheet();
  try {
    const dialog = () => document.querySelector('[role="alertdialog"]')!;
    const open = button("关单");
    await dom.act(async () => {
      open.click();
      open.click();
    });
    expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);
    expect(dialog().textContent).toContain(order.order_no);
    expect(dialog().textContent).toContain("测试渠道");
    await dom.click(button("取消", dialog()));
    expect(post).not.toHaveBeenCalled();
    await dom.click(open);
    post.mockRejectedValueOnce(new Error("offline"));
    await dom.click(button("关单", dialog()));
    expect(dialog().textContent).toContain("offline");
    const done = Promise.withResolvers<{ order_no: string; status: string }>();
    post.mockReturnValue(done.promise);
    const confirm = button("关单", dialog());
    await dom.act(async () => {
      confirm.click();
      confirm.click();
    });
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1][0]).toBe("/admin/payment/orders/" + order.order_no + "/close");
    get.mockResolvedValueOnce({ ...order, status: "credited", paid_amount_fen: 5200 });
    await dom.act(async () => {
      done.resolve({ order_no: order.order_no, status: "credited" });
    });
    expect(changed).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
    expect(button("关单").disabled).toBe(true);
  } finally {
    await end();
  }
});

test("渠道通知可分别展开并复制完整事件键和业务字段，空记录有明确提示", async () => {
  const eventKey = "event-" + "AB".repeat(70);
  const note = {
    id: 42,
    provider: "epay",
    order_no: order.order_no,
    result: "duplicate",
    event_key: eventKey,
    received_at: order.created_at,
    payload: { trace: "value-" + "B".repeat(250) },
  };
  const { dom, end } = await sheet({
    ...order,
    notifications: [note, { ...note, id: 39, event_key: "", result: "unpaid", payload: null }],
  });
  const writeText = mock(async (_value: string) => {});
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  try {
    const entries = document.querySelectorAll('section[aria-label="渠道通知记录"] details');
    expect(entries).toHaveLength(2);
    expect(entries[0].querySelector("summary")?.textContent).toContain("重复通知");
    await dom.click(entries[0].querySelector("summary"));
    await dom.flush();
    expect(entries[0].hasAttribute("open")).toBe(true);
    expect(entries[0].textContent).toContain(eventKey);
    await dom.click(entries[0].querySelector('[aria-label="复制事件键"]'));
    expect(writeText).toHaveBeenCalledWith(eventKey);
    await dom.click(entries[0].querySelector('[aria-label="复制通知内容"]'));
    expect(writeText).toHaveBeenCalledWith(JSON.stringify(note.payload, null, 2));
    await dom.click(entries[1].querySelector("summary"));
    await dom.flush();
    expect(entries[1].textContent).toContain("没有附带业务字段");
    await dom.act(async () => {
      await i18n.changeLanguage("en-US");
    });
    expect(document.querySelector('[aria-label="Copy order number"]')).not.toBeNull();
    expect(entries[0].hasAttribute("open")).toBe(true);
    expect(entries[1].textContent).toContain("No payload");
  } finally {
    await dom.act(async () => {
      await i18n.changeLanguage("zh-CN");
    });
    await end();
  }
});
