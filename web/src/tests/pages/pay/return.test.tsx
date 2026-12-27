import { expect, spyOn, test } from "bun:test";
import { MemoryRouter } from "react-router";
import { installDom } from "@/tests/helpers/dom";
import { setToken, removeToken } from "@/utils/storage/token";
import * as api from "@/api/payment";
import { useCreditsStore } from "@/store/credits";
import type { OrderDto } from "@/api/payment/type";
import PayReturn from "@/pages/pay/return";

test("支付回跳在断网时给出重试，确认到账后才刷新余额", async () => {
  const dom = await installDom();
  setToken("test-session", Math.floor(Date.now() / 1000) + 600);
  const order = { orderNo: "VC1", credits: 250, status: "pending" } as OrderDto;
  const get = spyOn(api, "getPaymentOrder")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(order)
    .mockResolvedValueOnce({ ...order, status: "credited" });
  const check = spyOn(api, "checkPaymentOrder").mockResolvedValue(order);
  const refresh = spyOn(useCreditsStore.getState(), "refresh").mockResolvedValue(undefined);
  const view = await dom.mount(
    <MemoryRouter initialEntries={["/pay/return?order_no=VC1"]}>
      <PayReturn />
    </MemoryRouter>,
  );
  try {
    expect(view.container.textContent).toContain("暂时无法查询");
    expect(check).not.toHaveBeenCalled();
    const retry = () => dom.click(view.container.querySelector("button"));
    await retry();
    expect(view.container.textContent).toContain("正在确认付款结果");
    expect(refresh).not.toHaveBeenCalled();
    await retry();
    expect(check).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(view.container.textContent).toContain("250 根胡萝卜");
    expect(view.container.querySelector("a")?.getAttribute("href")).toBe("/");
  } finally {
    await view.unmount();
    get.mockRestore();
    check.mockRestore();
    refresh.mockRestore();
    removeToken();
    dom.restore();
  }
});

test("未登录时只保留校验过的订单号作为登录后目的地", async () => {
  const dom = await installDom();
  const get = spyOn(api, "getPaymentOrder").mockRejectedValue(new Error("应先登录"));
  const view = await dom.mount(
    <MemoryRouter initialEntries={["/pay/return?order_no=VC1&other=abc"]}>
      <PayReturn />
    </MemoryRouter>,
  );
  try {
    expect(get).not.toHaveBeenCalled();
    const href = view.container.querySelector("a")?.getAttribute("href");
    expect(decodeURIComponent(href ?? "")).toBe("/login?next=/pay/return?order_no=VC1");
  } finally {
    await view.unmount();
    get.mockRestore();
    dom.restore();
  }
});
