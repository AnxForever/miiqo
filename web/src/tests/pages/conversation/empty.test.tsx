import { expect, spyOn, test } from "bun:test";
import { MemoryRouter, Route, Routes } from "react-router";
import i18n from "i18next";
import { installDom } from "@/tests/helpers/dom";
import { useComposerStore } from "@/store/composer";
import { useComposerModelsStore } from "@/store/models";
import { useConversationRecordsStore } from "@/store/conversation-records";
import service from "@/utils/requests/service";
import ConversationPage from "@/pages/conversation";

test("空对话的示例按媒体类型追加并聚焦，保留模型、参考与草稿，超限不写入", async () => {
  const dom = await installDom();
  const original = useComposerStore.getState();
  const records = useConversationRecordsStore.getState();
  const models = useComposerModelsStore.getState();
  const lang = i18n.language;
  const scroll = spyOn(dom.win, "scrollTo").mockImplementation(() => {});
  const get = spyOn(service, "get").mockImplementation(async (url) => {
    if (url === "/preview-models" || url === "/conversations") return [] as never;
    return { items: [], available: 10, next: null } as never;
  });
  const submit = spyOn(service, "post").mockRejectedValue(new Error("不可提交"));
  useComposerStore.setState({ text: "原作开场", mode: "video", modelByMode: { video: "film" } });
  const page = await dom.mount(
    <MemoryRouter initialEntries={["/conversations/one"]}>
      <Routes>
        <Route path="/conversations/:id" element={<ConversationPage />} />
      </Routes>
    </MemoryRouter>,
  );
  try {
    const button = () =>
      page.container.querySelector<HTMLButtonElement>('[data-slot="empty-mark"] button');
    expect(scroll).not.toHaveBeenCalled();
    expect(page.container.textContent).toContain("电车");
    await dom.click(button());
    const editor = page.container.querySelector("textarea")!;
    expect(editor.value).toStartWith("原作开场\n\n");
    expect(editor.value).toContain("镜头");
    expect(document.activeElement).toBe(editor);
    expect(editor.selectionStart).toBe(editor.value.length);
    expect(button()?.disabled).toBe(true);
    expect(useComposerStore.getState().refs).toBe(original.refs);
    expect(useComposerStore.getState().modelByMode.video).toBe("film");
    await dom.act(() => useComposerStore.getState().setMode("audio"));
    expect(page.container.textContent).toContain("车铃");
    await dom.click(button());
    expect(editor.value).toContain("车铃");
    await dom.act(() => useComposerStore.getState().setText("山".repeat(3999)));
    expect(button()?.disabled).toBe(true);
    expect(editor.value.length).toBe(3999);
    await dom.act(async () => {
      await i18n.changeLanguage("en-US");
    });
    expect(page.container.textContent).not.toContain("从一个镜头开始");
    expect(submit).not.toHaveBeenCalled();
  } finally {
    await dom.flush();
    await page.unmount();
    await i18n.changeLanguage(lang);
    useComposerStore.setState(original, true);
    useConversationRecordsStore.setState(records, true);
    useComposerModelsStore.setState(models, true);
    get.mockRestore();
    submit.mockRestore();
    scroll.mockRestore();
    dom.restore();
  }
});
