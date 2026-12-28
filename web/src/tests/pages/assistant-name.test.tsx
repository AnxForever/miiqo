import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ASSISTANT_NAME } from "@/constants/agent";
import { AssistantTrigger } from "@/pages/admin/assistant/assistant-trigger";
import { AgentLauncher } from "@/pages/canvas/chrome/agent-launcher";

/**
 * 画布和后台是同一个助手「Miiqo Agent」：入口按钮、面板的无障碍名称都叫 Miiqo Agent，
 * 不再分别叫「Agent」「画布 Agent」「后台助手」「助手」
 */
describe("助手统一叫 Miiqo Agent", () => {
  test("名字常量", () => {
    expect(ASSISTANT_NAME).toBe("Miiqo Agent");
  });

  test("画布右下角入口显示 Miiqo Agent", () => {
    const html = renderToStaticMarkup(
      <AgentLauncher open={false} available running={false} onToggle={() => {}} />,
    );
    expect(html).toContain(">Miiqo Agent<");
    expect(html).toContain('aria-label="Miiqo Agent"');
    expect(html).not.toContain(">Agent<");
  });

  test("后台顶栏入口显示 Miiqo Agent", () => {
    const html = renderToStaticMarkup(<AssistantTrigger />);
    expect(html).toContain('data-slot="logo"');
    expect(html).toContain('aria-controls="admin-assistant"');
    expect(html).not.toContain("<kbd");
    expect(html).toContain(">Miiqo Agent<");
    expect(html).toContain('aria-label="Miiqo Agent"');
  });
});

test("助手入口与皮肤统一品牌，英文界面展示本地化名称", async () => {
  const i18n = (await import("i18next")).default;
  const locale = i18n.language;
  try {
    await i18n.changeLanguage("en-US");
    const html = renderToStaticMarkup(
      <AgentLauncher open={false} available running={false} onToggle={() => {}} />,
    );
    expect(html).toContain('aria-label="Miiqo Agent"');
    expect(html).toContain("miiqo.png");
  } finally {
    await i18n.changeLanguage(locale);
  }
});
