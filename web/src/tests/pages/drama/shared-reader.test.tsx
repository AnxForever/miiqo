import { expect, spyOn, test } from "bun:test";
import i18n from "i18next";
import { MemoryRouter, Route, Routes } from "react-router";
import { dramaSharing } from "@/api/drama/share";
import type { SharedWorkspace } from "@/api/drama/shared-workspace";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SharedWorkspaceContext } from "@/hooks/use-shared-workspace";
import { installDom, installStaticMotionDom } from "@/tests/helpers/dom";
import { DramaWorkspaceContext } from "@/pages/drama/workspace/context";

import type { DramaWorkspace } from "@/pages/drama/workspace/use-workspace";
import { stageHints } from "@/utils/drama/stages";
import service from "@/utils/requests/service";

test("共享短剧无法加载时返回原共享范围，可原地重试", async () => {
  const dom = await installDom();
  const { default: DramaWorkspacePage } = await import("@/pages/drama/workspace");
  const get = spyOn(service, "get").mockRejectedValue(new Error("offline"));
  const page = await dom.mount(
    <MemoryRouter initialEntries={["/drama/one/reader"]}>
      <Routes>
        <Route path="/drama/:id/reader" element={<DramaWorkspacePage viewer />} />
      </Routes>
    </MemoryRouter>,
  );
  try {
    expect(page.container.querySelector("a")?.getAttribute("href")).toBe(
      "/canvases?scope=shared-drama",
    );
    expect(page.container.querySelector('[data-slot="empty-mark"] img')).not.toBeNull();
    await dom.click(page.container.querySelector("button"));
    expect(get.mock.calls.filter(([url]) => url === "/dramas/one/reader/workspace")).toHaveLength(
      2,
    );
  } finally {
    await page.unmount();
    get.mockRestore();
    dom.restore();
  }
});

test("退出共享先说明后果，取消保留短剧，确认后才移除访问权限", async () => {
  const dom = await installStaticMotionDom();
  const { Topbar } = await import("@/pages/drama/workspace/topbar");
  const remove = spyOn(dramaSharing, "remove").mockResolvedValue(undefined);
  const lang = i18n.language;
  const ctx = {
    drama: { id: "one", title: "天亮前" },
    save: "saved",
    jobs: [],
  } as unknown as DramaWorkspace;
  const page = await dom.mount(
    <MemoryRouter initialEntries={["/drama/one/reader"]}>
      <Routes>
        <Route
          path="/drama/:id/reader"
          element={
            <TooltipProvider>
              <SharedWorkspaceContext.Provider value={{} as SharedWorkspace}>
                <DramaWorkspaceContext.Provider value={ctx}>
                  <Topbar
                    stage="overview"
                    hints={stageHints([], [])}
                    onStage={() => {}}
                    onSettings={() => {}}
                    onGo={() => {}}
                    onPalette={() => {}}
                  />
                </DramaWorkspaceContext.Provider>
              </SharedWorkspaceContext.Provider>
            </TooltipProvider>
          }
        />
        <Route path="/canvases" element={<p>共享作品</p>} />
      </Routes>
    </MemoryRouter>,
  );
  const button = (text: string) =>
    [...document.querySelectorAll("button")].find((el) => el.textContent?.trim() === text);
  try {
    await dom.click(button("退出共享"));
    expect(remove).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("失去查看权限");
    await dom.click(button("取消"));
    expect(page.container.textContent).toContain("天亮前");
    await dom.act(async () => {
      await i18n.changeLanguage("en-US");
    });
    expect(page.container.textContent).toContain("View only");
    await dom.click(button("Leave share"));
    await dom.click(document.querySelector('[data-slot="alert-dialog-action"]'));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith("one", "me", true);
    expect(page.container.textContent).toBe("共享作品");
  } finally {
    await page.unmount();
    await i18n.changeLanguage(lang);
    remove.mockRestore();
    dom.restore();
  }
});

test("编辑剧名时 Esc 撤销输入，中文选词确认不触发保存", async () => {
  const dom = await installStaticMotionDom();
  const { Topbar } = await import("@/pages/drama/workspace/topbar");
  const updates: string[] = [];
  const ctx = {
    drama: {
      id: "one",
      title: "天亮前",
      episodes: [],
      activeJobs: [],
      styleKey: "anime_90s",
      textModel: "",
      ratio: "16:9",
    },
    save: "saved",
    jobs: [],
    reportSave: () => {},
    patch: async (change: { title: string }) => {
      updates.push(change.title);
      return 1;
    },
  } as unknown as DramaWorkspace;
  const get = spyOn(service, "get").mockImplementation(async (url) =>
    url === "/models" ? ([] as never) : ({ items: [], total_credits: 0, styles: [] } as never),
  );
  const page = await dom.mount(
    <MemoryRouter>
      <TooltipProvider>
        <DramaWorkspaceContext.Provider value={ctx}>
          <Topbar
            stage="final"
            hints={stageHints([], [])}
            onStage={() => {}}
            onPalette={() => {}}
            onGo={() => {}}
            onSettings={() => {}}
          />
        </DramaWorkspaceContext.Provider>
      </TooltipProvider>
    </MemoryRouter>,
  );
  try {
    const field = page.container.querySelector<HTMLInputElement>('input[aria-label="项目名"]')!;
    field.focus();
    await dom.type(field, "海岸");
    const press = (key: string, isComposing = false) =>
      dom.act(() => {
        field.dispatchEvent(
          new dom.win.KeyboardEvent("keydown", { key, isComposing, bubbles: true }),
        );
      });
    await press("Enter", true);
    expect(updates).toEqual([]);
    await press("Escape");
    expect(field.value).toBe("天亮前");
    expect(updates).toEqual([]);
    field.focus();
    await dom.type(field, "海上");
    await press("Enter");
    expect(updates).toEqual(["海上"]);
  } finally {
    await page.unmount();
    get.mockRestore();
    dom.restore();
  }
});
