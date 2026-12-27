import { expect, test } from "bun:test";

import { installDom } from "@/tests/helpers/dom";

test("胡萝卜商城标题和每档到账总数使用胡萝卜，切换大额档位时保留售价和支付方式", async () => {
  const dom = await installDom();
  const { PaymentStoreDialog } = await import("@/components/payment/payment-dialog");
  const { usePaymentStore } = await import("@/store/payment");
  const { useCreditsStore } = await import("@/store/credits");
  const payment = usePaymentStore.getState();
  const credits = useCreditsStore.getState();
  const mark = 'svg.lucide-carrot[data-slot="credit-mark"]';
  let view: Awaited<ReturnType<typeof dom.mount>> | undefined;
  try {
    usePaymentStore.setState({
      store: {
        enabled: true,
        products: [
          { id: 1, name: "基础", priceFen: 199, baseCredits: 199, bonusCredits: 0, badge: null },
          {
            id: 2,
            name: "大额",
            priceFen: 10000,
            baseCredits: 10000,
            bonusCredits: 999_990_000,
            badge: "热门",
          },
        ],
        methods: [
          { method: "wechat", available: true, reason: null },
          { method: "alipay", available: true, reason: null },
        ],
      },
      pay: { ...usePaymentStore.getInitialState().pay, productId: 1, method: "wechat" },
      loadStore: async () => {},
    });
    useCreditsStore.setState({ credits: null, refresh: async () => {} });
    view = await dom.mount(<PaymentStoreDialog open onClose={() => {}} onExited={() => {}} />);

    const title = document.querySelector('[data-slot="dialog-title"]');
    expect(title?.textContent).toBe("胡萝卜商城");
    expect(document.body.textContent).toContain("1 元 = 100 根胡萝卜");
    expect(document.body.textContent).not.toContain("POWER CARD");
    expect(document.querySelector('[data-slot="carrot-mascot"]')).not.toBeNull();
    const header = title?.parentElement?.parentElement;
    expect(header?.querySelector(mark)?.getAttribute("aria-hidden")).toBe("true");
    expect(header?.querySelector(".lucide-shopping-bag")).toBeNull();

    const cards = Array.from(document.querySelectorAll("button[aria-pressed]")).filter((button) =>
      button.textContent?.includes("到账"),
    );
    expect(cards).toHaveLength(2);
    for (const [i, total] of ["199", "1,000,000,000"].entries()) {
      expect(cards[i].querySelectorAll(mark)).toHaveLength(1);
      expect(cards[i].querySelector(mark)?.parentElement?.textContent).toContain(total);
      expect(cards[i].textContent).toContain(`到账 ${total} 根胡萝卜`);
    }
    expect(cards[0].textContent).toContain("¥1.99");
    await dom.click(cards[1]);
    expect(cards[1].getAttribute("aria-pressed")).toBe("true");
    expect(cards[1].textContent).toContain("+赠 999,990,000");
    const methods = document.querySelector('[role="group"][aria-label="支付方式"]');
    expect(methods?.textContent).toContain("微信支付");
    expect(methods?.textContent).toContain("支付宝");
    expect(methods?.querySelector(mark)).toBeNull();
    expect(methods?.previousElementSibling?.textContent).toBe("实付金额¥100");
  } finally {
    await view?.unmount();
    usePaymentStore.setState(payment, true);
    useCreditsStore.setState(credits, true);
    dom.restore();
  }
});
