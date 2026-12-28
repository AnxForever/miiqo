import { afterAll, beforeAll, expect, mock, spyOn, test } from "bun:test";

import i18n from "i18next";
import { FolderNameDialog } from "@/components/assets/folder-name-dialog";
import { FolderPickerDialog } from "@/components/assets/folder-picker-dialog";
import { installDom, type DomEnv } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

let dom: DomEnv;
beforeAll(async () => {
  dom = await installDom();
});
afterAll(() => dom.restore());

const button = (label: string) =>
  [...dom.win.document.querySelectorAll("button")].find((node) => node.textContent === label);

test("入库时可以提交可选名称", async () => {
  const read = spyOn(service, "get").mockResolvedValue({ items: [] });
  const confirm = mock(async () => {});
  const { unmount } = await dom.mount(
    <FolderPickerDialog
      open
      onOpenChange={() => {}}
      title="加入资产库"
      confirmLabel="加入"
      assetName="original.png"
      onConfirm={confirm}
    />,
  );
  try {
    const name = dom.win.document.querySelector('input[placeholder="original.png"]')!;
    await dom.type(name, " 角色定稿 ");
    await dom.click(button("加入"));
    expect(confirm).toHaveBeenCalledWith(null, "角色定稿");
  } finally {
    await unmount();
    read.mockRestore();
  }
});

test("重命名会填入现有名称，提交失败时保留新名称供重试", async () => {
  const close = mock(() => {});
  const save = mock(async () => {
    throw new Error("保存失败");
  });
  const { unmount } = await dom.mount(
    <FolderNameDialog
      open
      mode="rename"
      target="asset"
      initial="original.png"
      onClose={close}
      onSubmit={save}
    />,
  );
  try {
    const name = dom.win.document.querySelector<HTMLInputElement>('input[aria-label="素材名称"]')!;
    expect(name.value).toBe("original.png");
    await dom.type(name, " 定稿 ");
    await dom.click(button("保存"));
    expect(save).toHaveBeenCalledWith("定稿");
    expect(name.value).toBe(" 定稿 ");
    expect(close).not.toHaveBeenCalled();
  } finally {
    await unmount();
  }
});

const keyDown = (el: Element, key: string) =>
  dom.act(async () => {
    el.dispatchEvent(
      new dom.win.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });

const radios = () => [...document.querySelectorAll<HTMLButtonElement>('button[role="radio"]')];

test("英文命名显示字符数和校验，失败保留输入，同一帧只提交一次", async () => {
  await i18n.changeLanguage("en-US");
  const close = mock(() => {});
  const save = mock(async (_name: string) => {}).mockRejectedValueOnce(new Error("offline"));
  const { unmount } = await dom.mount(
    <FolderNameDialog open mode="create" onClose={close} onSubmit={save} />,
  );
  try {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Folder name"]')!;
    expect(input).not.toBeNull();
    await dom.type(input, " 🐰" + "a".repeat(30));
    await dom.click(button("Create"));
    expect(document.body.textContent).toContain("31 / 30");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("30 characters");
    expect(save).not.toHaveBeenCalled();
    await dom.type(input, "  Cut 2  ");
    const submit = button("Create")!;
    await dom.act(async () => {
      submit.click();
      submit.click();
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    expect(input.value).toBe("  Cut 2  ");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Try again");
    await dom.click(button("Create"));
    expect(save).toHaveBeenLastCalledWith("Cut 2");
    expect(close).toHaveBeenCalledTimes(1);
  } finally {
    await unmount();
    await i18n.changeLanguage("zh-CN");
  }
});

test("移动时加载失败能重试，已删除的目录要重新选择，键盘移动焦点和选择一致", async () => {
  await i18n.changeLanguage("en-US");
  const get = spyOn(service, "get")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({
      items: [
        { id: "a", name: "Clips", item_count: 1 },
        { id: "b", name: "Stills", item_count: 2 },
      ],
    });
  const confirm = mock(async () => {});
  const { unmount } = await dom.mount(
    <FolderPickerDialog
      open
      onOpenChange={() => {}}
      title="Move to"
      confirmLabel="Move"
      initialFolderId="deleted"
      currentFolderId="a"
      onConfirm={confirm}
    />,
  );
  try {
    expect(button("Move")?.disabled).toBe(true);
    await dom.click(button("Retry"));
    expect(get).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Choose another");
    expect(button("Move")?.disabled).toBe(true);
    const [root, current, target] = radios();
    expect(root.tabIndex).toBe(0);
    expect(current.textContent).toContain("Current location");
    expect(target.textContent).toContain("2 items");
    await keyDown(root, "ArrowDown");
    expect(current.getAttribute("aria-checked")).toBe("true");
    expect(button("Move")?.disabled).toBe(true);
    await keyDown(current, "End");
    expect(document.activeElement).toBe(target);
    expect(target.tabIndex).toBe(0);
    expect(button("Move")?.disabled).toBe(false);
    confirm.mockRejectedValueOnce(new Error("offline"));
    await dom.click(button("Move"));
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Couldn’t move");
    expect(target.getAttribute("aria-checked")).toBe("true");
    confirm.mockClear();
    await dom.act(async () => {
      button("Move")!.click();
      button("Move")!.click();
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith("b", undefined);
  } finally {
    await unmount();
    get.mockRestore();
    await i18n.changeLanguage("zh-CN");
  }
});

test("就地创建期间阻止误移动、重复创建和关闭，确认时使用新位置", async () => {
  const get = spyOn(service, "get").mockResolvedValue({ items: [] });
  let finish!: () => void;
  const post = spyOn(service, "post").mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ id: "cut", name: "剪辑" });
      }),
  );
  const close = mock(() => {});
  const confirm = mock(async () => {});
  const { unmount } = await dom.mount(
    <FolderPickerDialog
      open
      onOpenChange={close}
      title="移动到"
      confirmLabel="移动"
      onConfirm={confirm}
    />,
  );
  try {
    await dom.click(button("新建文件夹"));
    expect(button("移动")?.disabled).toBe(true);
    const input = document.querySelector<HTMLInputElement>('input[aria-label="新文件夹名称"]')!;
    await dom.type(input, "剪辑");
    const create = button("创建")!;
    await dom.act(async () => {
      create.click();
      create.click();
    });
    expect(post).toHaveBeenCalledTimes(1);
    expect(radios()[0].disabled).toBe(true);
    expect(button("取消")?.disabled).toBe(true);
    expect(input.disabled).toBe(true);
    await keyDown(input, "Escape");
    await dom.click(button("移动"));
    expect(close).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    await dom.act(async () => finish());
    expect(radios()[1].getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(radios()[1]);
    await dom.click(button("移动"));
    expect(confirm).toHaveBeenCalledWith("cut", undefined);
    expect(close).toHaveBeenCalledWith(false);
  } finally {
    await unmount();
    get.mockRestore();
    post.mockRestore();
  }
});

test("新建草稿可以单独退出，保留入库名称和已选位置", async () => {
  const get = spyOn(service, "get").mockResolvedValue({ items: [{ id: "1", name: "角色图" }] });
  const close = mock(() => {});
  const confirm = mock(async () => {});
  const { unmount } = await dom.mount(
    <FolderPickerDialog
      open
      onOpenChange={close}
      title="加入资产库"
      confirmLabel="加入"
      assetName="shot.png"
      initialFolderId="1"
      onConfirm={confirm}
    />,
  );
  try {
    await dom.type(document.querySelector("input")!, "定稿");
    await dom.click(button("新建文件夹"));
    await keyDown(document.querySelector('input[aria-label="新文件夹名称"]')!, "Escape");
    expect(document.querySelector('input[aria-label="新文件夹名称"]')).toBeNull();
    expect(close).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button("新建文件夹")!);
    await dom.click(button("加入"));
    expect(confirm).toHaveBeenCalledWith("1", "定稿");
  } finally {
    await unmount();
    get.mockRestore();
  }
});

test("可选名称回车入库，输入法选词不提交，失败保持选中的目录并允许重试", async () => {
  const get = spyOn(service, "get").mockResolvedValue({ items: [{ id: "a", name: "海报" }] });
  const confirm = mock(async () => {}).mockRejectedValueOnce(new Error("offline"));
  const close = mock(() => {});
  const { unmount } = await dom.mount(
    <FolderPickerDialog
      open
      title="加入资产库"
      onOpenChange={close}
      assetName="海报.png"
      onConfirm={confirm}
    />,
  );
  try {
    await dom.click(radios()[1]);
    const field = document.querySelector("input")!;
    await dom.type(field, "冬天");
    await dom.act(async () => {
      field.dispatchEvent(
        new dom.win.KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }),
      );
    });
    expect(confirm).not.toHaveBeenCalled();
    await keyDown(field, "Enter");
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(field.value).toBe("冬天");
    expect(radios()[1].getAttribute("aria-checked")).toBe("true");
    expect(close).not.toHaveBeenCalled();
    await keyDown(field, "Enter");
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(confirm).toHaveBeenLastCalledWith("a", "冬天");
    expect(close).toHaveBeenCalledWith(false);
  } finally {
    await unmount();
    get.mockRestore();
  }
});
