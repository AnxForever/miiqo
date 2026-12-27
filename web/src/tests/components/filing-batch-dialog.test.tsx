import { afterAll, afterEach, beforeAll, expect, mock, spyOn, test } from "bun:test";
import i18n from "i18next";
import { mapAsset } from "@/api/asset";
import { FilingBatchDialog } from "@/components/virtual-human/filing-batch-dialog";
import { EnrollDialog } from "@/components/virtual-human/enroll-dialog";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

let dom: DomEnv;
const assets = [1, 2].map((id) =>
  mapAsset({ id, kind: "image", file_name: "shot" + id + ".webp", url: "/files/" + id + ".webp" }),
);
const ready = assets.map((a) => ({ asset_id: a.id, name: a.fileName, state: "ready" }));
const done = {
  id: "new",
  items: [
    { ...ready[0], image_id: "ok", channel: "na", state: "queued" },
    { ...ready[0], image_id: "ok", channel: "sea", state: "queued" },
    { ...ready[1], state: "skipped", reason: "already_pending" },
  ],
};
const channels = [
  { key: "ark", site: "cn-beijing" },
  { key: "sea", site: "ap-southeast-1" },
];
const close = mock(() => {});
const accepted = mock(() => {});
const post = spyOn(service, "post");
const find = (text: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
const double = (button: HTMLButtonElement) =>
  dom.act(async () => {
    button.click();
    button.click();
  });
let mounted: Awaited<ReturnType<DomEnv["mount"]>> | undefined;

beforeAll(async () => {
  dom = await installStaticMotionDom();
});
afterEach(async () => {
  await mounted?.unmount();
  mounted?.container.remove();
  mounted = undefined;
  accepted.mockClear();
  close.mockClear();
  post.mockReset();
  await i18n.changeLanguage("zh-CN");
});
afterAll(() => {
  post.mockRestore();
  dom.restore();
});
const start = () =>
  dom.mount(
    <FilingBatchDialog
      assets={assets}
      humans={[]}
      channels={channels}
      onAccepted={accepted}
      onClose={close}
      onDone={() => {}}
    />,
  );

test("预检和提交分别防连点，结果未知原样复用请求，两个渠道只算一张图", async () => {
  post
    .mockResolvedValueOnce(ready)
    .mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValueOnce(done);
  mounted = await start();
  await double(find("检查并预览")!);
  expect(post).toHaveBeenCalledTimes(1);
  await double(find("提交 2 张")!);
  expect(post).toHaveBeenCalledTimes(2);
  expect(
    document.querySelector<HTMLInputElement>('input[aria-label="第 1 张图的真人名称"]')?.disabled,
  ).toBe(true);
  expect(post.mock.calls[1]?.[1]).toMatchObject({ request_key: expect.any(String) });
  await dom.click(find("确认提交结果"));
  expect(post.mock.calls[1]?.[1]).toEqual(post.mock.calls[2]?.[1]);
  expect(accepted).toHaveBeenCalledTimes(1);
  expect(document.body.textContent).toContain("1 张已加入备案队列");
  expect(document.body.textContent).toContain("这张图片正在备案");
});

test("修改选图、名称和渠道会重新预检，取消所有图片禁止空提交", async () => {
  await i18n.changeLanguage("en-US");
  post.mockResolvedValue(ready);
  mounted = await start();
  const box = (name: string) =>
    document.querySelector<HTMLInputElement>('input[aria-label="' + name + '"]')!;
  await dom.click(find("Check images"));
  expect(find("Submit 2 images")).toBeDefined();
  await dom.type(box("Name for image 1"), "Spring");
  expect(find("Submit 2 images")).toBeUndefined();
  await dom.click(box("Include shot1.webp"));
  await dom.click(box("Include shot2.webp"));
  expect(find("Check images")?.disabled).toBe(true);
  await dom.click(box("Include shot1.webp"));
  expect(find("Check images")?.disabled).toBe(false);
  expect(document.body.textContent).not.toMatch(/[\u4e00-\u9fff]/);
});

test("预检缺行或顺序不符不能错误提交，重试保留设置", async () => {
  post.mockResolvedValueOnce(ready.slice().reverse()).mockResolvedValueOnce(ready);
  mounted = await start();
  await dom.click(find("检查并预览"));
  expect(document.querySelector('[role="alert"]')).not.toBeNull();
  expect(find("提交 2 张")).toBeUndefined();
  await dom.click(find("检查并预览"));
  expect(find("提交 2 张")).toBeDefined();
});

test("单图加入锁住当前表单和关闭入口，失败时保留英文名称再次提交", async () => {
  await i18n.changeLanguage("en-US");
  let fail!: () => void;
  post
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = () => reject(new Error("offline"));
        }),
    )
    .mockResolvedValueOnce({ id: "human", name: "Iris", status: "pending", images: [] });
  mounted = await dom.mount(
    <EnrollDialog
      asset={assets[0]!}
      channels={channels}
      humans={[]}
      onClose={close}
      onDone={accepted}
    />,
  );
  const name = document.querySelector<HTMLInputElement>('input[aria-label="Person name"]')!;
  expect(name).not.toBeNull();
  await dom.type(name, "Iris");
  await double(find("Add and submit")!);
  expect(post).toHaveBeenCalledTimes(1);
  expect(name.disabled).toBe(true);
  await dom.click(document.querySelector('button[aria-label="Close"]'));
  expect(close).not.toHaveBeenCalled();
  await dom.act(async () => fail());
  expect(name.value).toBe("Iris");
  await dom.click(find("Add and submit"));
  expect(accepted).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
});

test("引用真人图片按所选模型渠道展示不可用原因，只能确认该渠道有记录的图片", async () => {
  await i18n.changeLanguage("en-US");
  const { HumanPickerDialog } = await import("@/components/virtual-human/human-picker-dialog");
  const get = spyOn(service, "get").mockResolvedValue({
    filing_ready: true,
    filing_channels: channels,
    items: ["Mira", "June"].map((name, n) => ({
      id: String(n + 10),
      name,
      status: "active",
      images: [
        {
          id: String(n + 1),
          asset: { id: n + 11, kind: "image", file_name: name + ".png", url: "/example.png" },
          status: "active",
          filings: [
            { channel: "ark", site: "cn-beijing", status: "active" },
            { channel: "sea", site: "ap-southeast-1", status: n ? "active" : "failed" },
          ],
        },
      ],
    })),
  });
  const confirm = mock((_images: unknown) => {});
  try {
    mounted = await dom.mount(
      <HumanPickerDialog open channel="sea" pickImage onConfirm={confirm} onOpenChange={close} />,
    );
    const people = [
      ...document.querySelectorAll<HTMLButtonElement>('ul[aria-label="People"] button'),
    ];
    expect(people).toHaveLength(2);
    expect(people[0]?.disabled).toBe(true);
    expect(people[0]?.textContent).toContain("Failed");
    await dom.click(people[1]);
    expect(find("Use image")?.disabled).toBe(false);
    expect(document.querySelectorAll('[aria-label="June.png"]')).toHaveLength(0);
    await dom.click(find("Use image"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]?.[0]).toMatchObject([{ id: "12" }]);
  } finally {
    get.mockRestore();
  }
});

test("多张可用照片在确认按钮上方单独选图，切换人物时清除上一张选择", async () => {
  const { HumanPickerDialog } = await import("@/components/virtual-human/human-picker-dialog");
  const get = spyOn(service, "get").mockResolvedValue({
    filing_ready: true,
    filing_channels: channels,
    items: ["Mira", "June"].map((name, n) => ({
      id: String(n + 30),
      name,
      status: "active",
      images: [0, 1].map((j) => ({
        id: String(n * 2 + j),
        asset: {
          id: n * 2 + j + 1,
          kind: "image",
          file_name: name + j + ".png",
          url: "/local.png",
        },
        status: "active",
        filings: [{ channel: "ark", site: "cn-beijing", status: "active" }],
      })),
    })),
  });
  const confirm = mock((_images: unknown) => {});
  try {
    mounted = await dom.mount(
      <HumanPickerDialog open pickImage channel="ark" onConfirm={confirm} onOpenChange={close} />,
    );
    const people = [
      ...document.querySelectorAll<HTMLButtonElement>('ul[aria-label="真人"] button'),
    ];
    await dom.click(people[0]);
    expect(find("引入")?.disabled).toBe(true);
    const picker = document.querySelector('[data-slot="filed-images"]');
    expect(picker?.textContent).toContain("Mira");
    await dom.click(picker?.querySelector('[aria-label="Mira1.png"]'));
    expect(find("引入")?.disabled).toBe(false);
    await dom.click(people[1]);
    expect(find("引入")?.disabled).toBe(true);
    await dom.click(document.querySelector('[aria-label="June0.png"]'));
    await dom.click(find("引入"));
    expect(confirm.mock.calls[0]?.[0]).toMatchObject([{ id: "3" }]);
  } finally {
    get.mockRestore();
  }
});

test("预检后当前渠道被撤掉时必须重新检查，不提交旧渠道", async () => {
  const { useState } = await import("react");
  post.mockResolvedValue(ready);
  function Harness() {
    const [options, setOptions] = useState(channels);
    return (
      <>
        <button id="update-options" onClick={() => setOptions([channels[1]!])}>
          更新渠道
        </button>
        <FilingBatchDialog
          assets={assets}
          humans={[]}
          channels={options}
          onClose={close}
          onDone={() => {}}
        />
      </>
    );
  }
  mounted = await dom.mount(<Harness />);
  await dom.click(find("检查并预览"));
  expect(find("提交 2 张")).toBeDefined();
  await dom.click(document.getElementById("update-options"));
  expect(find("提交 2 张")).toBeUndefined();
  await dom.click(find("检查并预览"));
  expect(post.mock.calls[1]?.[0]).toContain("/preview");
  expect(post.mock.calls[1]?.[1]).toMatchObject({ channels: ["sea"] });
});
