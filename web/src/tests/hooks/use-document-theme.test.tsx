import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { useState } from "react";

import { useDocumentThemeClass } from "@/hooks/use-document-theme";
import { installDom, type DomEnv } from "@/tests/helpers/dom";

let dom: DomEnv;
beforeAll(async () => {
  dom = await installDom();
});
afterAll(() => dom.restore());

function Consumer({ name }: { name: string }) {
  useDocumentThemeClass(name);
  return <div>{name}</div>;
}

describe("useDocumentThemeClass", () => {
  test("在多个页面共用同一主题类时使用引用计数，全部卸载后才移除", async () => {
    function Harness() {
      const [a, setA] = useState(true);
      const [b, setB] = useState(false);
      return (
        <>
          <button type="button" data-testid="toggle-a" onClick={() => setA((v) => !v)}>
            A
          </button>
          <button type="button" data-testid="toggle-b" onClick={() => setB((v) => !v)}>
            B
          </button>
          {a && <Consumer name="home-theme" />}
          {b && <Consumer name="home-theme" />}
        </>
      );
    }

    const { unmount } = await dom.mount(<Harness />);
    const root = dom.win.document.documentElement;
    expect(root.classList.contains("home-theme")).toBe(true);

    // 第二个消费者挂载后，第一个消费者卸载不会提前移除主题类
    await dom.click(dom.win.document.querySelector('[data-testid="toggle-b"]'));
    await dom.click(dom.win.document.querySelector('[data-testid="toggle-a"]'));
    expect(root.classList.contains("home-theme")).toBe(true);

    // 最后一个消费者卸载后才移除
    await dom.click(dom.win.document.querySelector('[data-testid="toggle-b"]'));
    expect(root.classList.contains("home-theme")).toBe(false);

    await unmount();
  });
});
