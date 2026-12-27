import { expect, mock, spyOn, test } from "bun:test";

import { installDom } from "@/tests/helpers/dom";
import { ApiError } from "@/utils/requests/request";
import service from "@/utils/requests/service";

test("节点评论可提及当前成员，提交失败后重试使用相同请求", async () => {
  const dom = await installDom();
  const { CanvasCommentThread } = await import("@/pages/canvas/collaboration-comments");
  const comment = {
    id: "comment",
    authorId: "abc1",
    authorUsername: "小林",
    body: "验收镜头",
    mentions: ["abc2"],
  };
  const get = spyOn(service, "get").mockResolvedValue({
    comments: [{ ...comment, id: "older", authorId: "abc3", authorUsername: undefined }],
    members: ["abc1", "abc2"],
    usernames: { abc1: "小林", abc2: "小周", abc3: "小何" },
  });
  const post = spyOn(service, "post")
    .mockRejectedValueOnce(new ApiError("连接中断", "HTTP_503", 503))
    .mockResolvedValue(comment);
  const adapter = createCanvasCollaborationAdapters({ canvasId: "c1", getEpoch: () => 3 }).comments;
  const view = await dom.mount(
    <CanvasCommentThread canvasId="c1" nodeId="n1" epoch={3} adapter={adapter} />,
  );
  try {
    await dom.type(view.container.querySelector("textarea"), "验收镜头");
    expect(view.container.querySelector("article")?.textContent).toContain("小何");
    await dom.click(view.container.querySelector('[aria-label="提及小周"]'));
    const submit = view.container.querySelector('button[type="submit"]');
    await dom.click(submit);
    expect(view.container.querySelector('[role="alert"]')?.textContent).toContain("连接中断");
    await dom.click(submit);
    expect(post.mock.calls).toHaveLength(2);
    expect(post.mock.calls[0]?.[1]).toEqual(post.mock.calls[1]?.[1]);
    expect(post.mock.calls[1]?.[1]).toMatchObject({
      body: "验收镜头",
      mentions: ["abc2"],
      nodeId: "n1",
      epoch: 3,
    });
    expect(view.container.textContent).toContain("验收镜头");
    expect(view.container.querySelector("article")?.textContent).toContain("小林");
    expect(view.container.querySelector("article")?.textContent).toContain("@小周");
    expect(view.container.textContent).not.toMatch(/abc[123]/);
  } finally {
    await view.unmount();
    post.mockRestore();
    get.mockRestore();
    dom.restore();
  }
});

test("旧轮询不能覆盖刚确认的评论，撤权会中止在途提交", async () => {
  const dom = await installDom();
  const { CanvasCommentThread } = await import("@/pages/canvas/collaboration-comments");
  const empty = { comments: [], members: [] };
  const poll = Promise.withResolvers<typeof empty>();
  const pending = Promise.withResolvers<unknown>();
  const get = spyOn(service, "get")
    .mockResolvedValueOnce(empty)
    .mockReturnValueOnce(poll.promise)
    .mockRejectedValue(new ApiError("已撤权", "HTTP_403", 403));
  const post = spyOn(service, "post")
    .mockResolvedValueOnce({ id: "ok", authorId: "abc1", body: "刚确认" })
    .mockReturnValueOnce(pending.promise);
  const adapter = createCanvasCollaborationAdapters({ canvasId: "c1", getEpoch: () => 3 }).comments;
  const view = await dom.mount(
    <CanvasCommentThread canvasId="c1" nodeId="n1" epoch={3} adapter={adapter} />,
  );
  const foreground = () =>
    dom.act(async () => {
      dom.win.document.dispatchEvent(new dom.win.Event("visibilitychange"));
    });
  const submit = () => dom.click(view.container.querySelector('button[type="submit"]'));
  const typeComment = (value: string) => dom.type(view.container.querySelector("textarea"), value);
  try {
    await foreground();
    expect(get.mock.calls).toHaveLength(2);
    await typeComment("刚确认");
    await submit();
    await dom.act(async () => poll.resolve(empty));
    expect(view.container.textContent).toContain("刚确认");
    await typeComment("在途评论");
    await submit();
    await foreground();
    expect(post.mock.calls[1]?.[2]?.signal?.aborted).toBe(true);
    await dom.act(async () => pending.resolve({ id: "pending", body: "在途评论" }));
    expect(view.container.textContent).toContain("讨论已不可访问");
    expect(view.container.textContent).not.toContain("刚确认");
    expect(view.container.textContent).not.toContain("在途评论");
  } finally {
    await view.unmount();
    get.mockRestore();
    post.mockRestore();
    dom.restore();
  }
});

test.each([true, false])("评论轮询与旧页同时返回时保持连续顺序，存在交集 %s", async (overlap) => {
  const dom = await installDom();
  const { CanvasCommentThread } = await import("@/pages/canvas/collaboration-comments");
  const page = (ids: string[], before?: string) => ({
    comments: ids.map((id) => ({ id, authorId: "abc1", body: id, createdAt: "" })),
    members: ["abc1"],
    before,
  });
  const older = Promise.withResolvers<ReturnType<typeof page>>();
  const get = spyOn(service, "get")
    .mockResolvedValueOnce(page(["第三条", "第二条"], "第二条"))
    .mockReturnValueOnce(older.promise)
    .mockResolvedValueOnce(
      overlap ? page(["第四条", "第三条"], "第三条") : page(["第六条", "第五条"], "第五条"),
    )
    .mockResolvedValueOnce(page(["第四条", "第三条", "第二条", "第一条"]));
  const adapter = createCanvasCollaborationAdapters({ canvasId: "c1", getEpoch: () => 3 }).comments;
  const view = await dom.mount(
    <CanvasCommentThread canvasId="c1" nodeId="n1" epoch={3} adapter={adapter} />,
  );
  const loadOlder = () =>
    dom.click(
      [...view.container.querySelectorAll("button")].find((button) =>
        button.textContent?.includes("加载更早的评论"),
      ),
    );
  const comments = () =>
    [...view.container.querySelectorAll("article p")].map((note) => note.textContent);
  try {
    await loadOlder();
    expect(get.mock.calls[1]?.[1]).toMatchObject({ before: "第二条" });
    await dom.act(async () => document.dispatchEvent(new Event("visibilitychange")));
    await dom.act(async () => older.resolve(page(["第一条"])));
    if (overlap) {
      expect(comments()).toEqual(["第四条", "第三条", "第二条", "第一条"]);
    } else {
      expect(comments()).toEqual(["第六条", "第五条"]);
      await loadOlder();
      expect(get.mock.calls[3]?.[1]).toMatchObject({ before: "第五条" });
      expect(comments()).toEqual(["第六条", "第五条", "第四条", "第三条", "第二条", "第一条"]);
    }
  } finally {
    await view.unmount();
    get.mockRestore();
    dom.restore();
  }
});
import { createCanvasCollaborationAdapters } from "@/hooks/use-canvas-collaboration-adapters";

test("回复保留草稿并选中作者，组词确认不发送，重复快捷键只提交一次", async () => {
  const dom = await installDom();
  const { CanvasCommentThread } = await import("@/pages/canvas/collaboration-comments");
  const comment = {
    id: "first",
    authorId: "lin",
    body: "这格再多留一秒",
    createdAt: "2026-12-15T09:30:00Z",
  };
  const page = {
    comments: [comment],
    members: ["lin", "xia"],
    usernames: { lin: "林禾", xia: "夏至" },
  };
  const received: unknown[] = [];
  const adapter = {
    list: async () => page,
    add: async (value: unknown) => {
      received.push(value);
      return { ...comment, id: "saved", authorId: "xia", body: "我已调整" };
    },
  };
  const view = await dom.mount(
    <CanvasCommentThread canvasId="c1" nodeId="shot" epoch={4} adapter={adapter} />,
  );
  try {
    const root = view.container;
    const input = root.querySelector("textarea")!;
    expect(root.querySelector("article time")?.getAttribute("datetime")).toBe(comment.createdAt);
    await dom.type(input, "我已调整");
    await dom.click(root.querySelector('button[aria-label="回复并提及林禾"]'));
    expect(document.activeElement === input).toBeTrue();
    expect(input.value).toBe("我已调整");
    expect(root.querySelector('[aria-label="提及林禾"]')?.getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(root.querySelector('[data-slot="writing-light"]')).toBeTruthy();
    const press = (composing = false) =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
          isComposing: composing,
        }),
      );
    await dom.act(async () => {
      press(true);
    });
    expect(received).toHaveLength(0);
    await dom.act(async () => {
      press();
      press();
    });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ nodeId: "shot", mentions: ["lin"], body: "我已调整" });
    expect(input.value).toBe("");
    expect(root.querySelector("article")?.textContent).toContain("我已调整");
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("历史中的提及会定位并高亮对应评论，加载失败保留未读，重试后只确认一次", async () => {
  const dom = await installDom();
  const { CanvasCommentThread } = await import("@/pages/canvas/collaboration-comments");
  let attempts = 0;
  let seen = 0;
  const note = (id: string) => ({ id, authorId: "lin", body: id, createdAt: "" });
  const adapter = {
    list: async (_node: string, before?: string) => {
      if (before && ++attempts === 1) throw new Error("offline");
      return {
        members: [],
        comments: before ? [note("旧评论"), note("提及我的评论")] : [note("新评论")],
        before: before ? undefined : "新评论",
      };
    },
    add: async () => note("test"),
  };
  const view = await dom.mount(
    <CanvasCommentThread
      canvasId="c1"
      nodeId="n1"
      epoch={3}
      adapter={adapter}
      mention={{
        id: "提及我的评论",
        nodeId: "n1",
        onSeen: () => {
          seen++;
        },
      }}
    />,
  );
  try {
    const root = view.container;
    expect(attempts).toBe(1);
    expect(seen).toBe(0);
    await dom.click(
      [...root.querySelectorAll("button")].find((b) => b.textContent?.includes("重试")),
    );
    expect(root.querySelector('article[aria-current="true"]')?.textContent).toContain(
      "提及我的评论",
    );
    expect(seen).toBe(1);
    await dom.act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(seen).toBe(1);
    expect(root.querySelectorAll("article")).toHaveLength(3);
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("成员搜索只展示匹配项，离开的提及对象需要移除后再发送", async () => {
  const dom = await installDom();
  const { CanvasCommentThread } = await import("@/pages/canvas/collaboration-comments");
  const usernames = Object.fromEntries(Array.from({ length: 15 }, (_, i) => ["u" + i, "同事" + i]));
  let members = Object.keys(usernames);
  const adapter = {
    list: async () => ({ comments: [], members, usernames }),
    add: async () => ({ id: "one", authorId: "u1", body: "ok", createdAt: "" }),
  };
  const view = await dom.mount(
    <CanvasCommentThread canvasId="c1" nodeId="n1" epoch={1} adapter={adapter} />,
  );
  try {
    const root = view.container;
    await dom.click(root.querySelector('[aria-expanded="false"]'));
    const search = root.querySelector<HTMLInputElement>('input[type="search"]');
    expect(search).toBeTruthy();
    await dom.type(search, "同事12");
    expect(root.querySelector('[aria-label="提及同事3"]')).toBeNull();
    await dom.click(root.querySelector('[aria-label="提及同事12"]'));
    await dom.type(root.querySelector("textarea"), "收到");
    members = members.filter((id) => id !== "u12");
    await dom.act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const send = root.querySelector<HTMLButtonElement>('[type="submit"]')!;
    expect(send.disabled).toBeTrue();
    expect(root.textContent).toContain("已离开");
    await dom.click(root.querySelector('[aria-label="移除提及同事12"]'));
    expect(send.disabled).toBeFalse();
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("换节点丢弃上一节点的发送与失败提示，切回前台后加载成功清除网络错误", async () => {
  const dom = await installDom();
  const { CanvasCommentThread } = await import("@/pages/canvas/collaboration-comments");
  const { useState } = await import("react");
  const note = (id: string) => ({ id, authorId: "lin", body: id, createdAt: "" });
  let first = true;
  const pending = Promise.withResolvers<ReturnType<typeof note>>();
  const adapter = {
    list: async (id: string) => {
      if (first) {
        first = false;
        throw Error("network");
      }
      return { comments: [note(id)], members: [] };
    },
    add: async () => pending.promise,
  };
  function Host() {
    const [node, setNode] = useState("A");
    return (
      <>
        <button id="next" onClick={() => setNode("B")}>
          切换
        </button>
        <CanvasCommentThread canvasId="c1" nodeId={node} epoch={1} adapter={adapter} />
      </>
    );
  }
  const view = await dom.mount(<Host />);
  try {
    const root = view.container;
    expect(root.querySelector("[role=alert]")).toBeTruthy();
    await dom.act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(root.querySelector("[role=alert]")).toBeNull();
    await dom.type(root.querySelector("textarea"), "A 的草稿");
    await dom.click(root.querySelector('[type="submit"]'));
    await dom.click(root.querySelector("#next"));
    await dom.act(async () => pending.resolve(note("旧响应")));
    expect(root.querySelector("textarea")?.value).toBe("");
    expect(root.querySelector("textarea")?.disabled).toBeFalse();
    expect(root.querySelector("article p")?.textContent).toBe("B");
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("发送中断后刷新保留收件人与正文，快捷键遵循已离开成员的限制", async () => {
  const dom = await installDom();
  const { CanvasCommentThread } = await import("@/pages/canvas/collaboration-comments");
  const sent: string[][] = [];
  let members = ["a", "b"];
  const adapter = {
    list: async () => ({
      comments: [{ id: "1", body: "收到", createdAt: "bad-date", authorId: "b" }],
      members,
      usernames: { a: "露露", b: "新月" },
    }),
    add: async (request: { mentions: string[] }) => {
      sent.push(request.mentions);
      throw Error("网络中断");
    },
  };
  const view = await dom.mount(
    <CanvasCommentThread nodeId="n" canvasId="c" epoch={2} adapter={adapter} />,
  );
  const refresh = () =>
    dom.act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  try {
    const input = view.container.querySelector("textarea")!;
    await dom.type(input, "先保留人物的背影");
    await dom.click(view.container.querySelector('[aria-label="提及露露"]'));
    await dom.click(view.container.querySelector('button[type="submit"]'));
    await refresh();
    expect(view.container.querySelector("[role=alert]")?.textContent).toContain("网络中断");
    expect(input.value).toBe("先保留人物的背影");
    await dom.click(view.container.querySelector('[aria-label="回复并提及新月"]'));
    await dom.click(view.container.querySelector("[type=submit]"));
    expect(sent).toEqual([["a"], ["a", "b"]]);
    members = ["a"];
    await refresh();
    await dom.act(async () => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Enter", metaKey: true }),
      );
    });
    expect(sent).toHaveLength(2);
    expect(view.container.querySelector('[aria-label="回复并提及新月"]')).toBeNull();
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("评论提及在后台暂缓已读，回到页面后只滚动到一次目标", async () => {
  const dom = await installDom();
  const { CanvasCommentThread } = await import("@/pages/canvas/collaboration-comments");
  const note = { id: "test-note", authorId: "a", body: "再留一点空镜", createdAt: "" };
  let seen = 0;
  const adapter = { list: async () => ({ comments: [note], members: [] }), add: async () => note };
  const visible = (show: boolean) =>
    Object.defineProperty(document, "visibilityState", {
      value: show ? "visible" : "hidden",
      configurable: true,
    });
  visible(false);
  const view = await dom.mount(
    <CanvasCommentThread
      canvasId="c"
      nodeId="n"
      epoch={3}
      adapter={adapter}
      mention={{
        id: note.id,
        nodeId: "n",
        onSeen: () => {
          seen++;
        },
      }}
    />,
  );
  try {
    expect(seen).toBe(0);
    const target = view.container.querySelector<HTMLElement>('article[aria-current="true"]')!;
    let scrolled = 0;
    target.scrollIntoView = () => {
      scrolled++;
    };
    visible(true);
    await dom.act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await dom.act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(seen).toBe(1);
    expect(scrolled).toBe(1);
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("提及查询遇到循环游标时停止翻页并保留未读", async () => {
  const dom = await installDom();
  const { CanvasCommentThread } = await import("@/pages/canvas/collaboration-comments");
  const seen = mock(() => {});
  const calls: string[] = [];
  const adapter = {
    list: async (_node: string, before?: string) => {
      calls.push(before ?? "start");
      if (calls.length > 3) throw new Error("cursor loop");
      const id = before === "a" ? "b" : "a";
      return {
        members: [],
        comments: [{ id, authorId: "u", body: id, createdAt: "" }],
        before: id,
      };
    },
    add: async () => {
      throw new Error("unused");
    },
  };
  const view = await dom.mount(
    <CanvasCommentThread
      canvasId="c1"
      epoch={3}
      nodeId="n1"
      adapter={adapter}
      mention={{ id: "lost", nodeId: "n1", onSeen: seen }}
    />,
  );
  try {
    expect(calls).toEqual(["start", "a", "b"]);
    expect(seen).not.toHaveBeenCalled();
    expect(view.container.querySelectorAll("article")).toHaveLength(2);
  } finally {
    await view.unmount();
    dom.restore();
  }
});
