import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openStore } from "../src/store/store.ts";
import { withEngine, type Env } from "./engine-helpers.ts";
import { DECLS, type FakeGoOptions } from "./fake-go.ts";

const lesson = {
  nodeId: "board",
  method: "同机位对照，用演员站位交代关系",
  when: "两个瞬间并排比较",
  observation: "两格相纸的人脸一样大",
  boundary: "需要新空间信息时调整机位",
};
const base = "她滑到左边停下。";
const variation = "她滑到左边，再挪一指宽。";
const board = {
  id: "board",
  data: {
    kind: "storyboard",
    label: "照相亭原版",
    storyboard: {
      shots: [
        {
          id: "1",
          scene: "灰幕",
          shot: "中近景",
          camera: "固定",
          action: base,
          dialogue: "",
          duration: 6,
        },
      ],
    },
  },
};
const call = (id: string, name: string, args: unknown) => ({ tools: [{ id, name, args }] });
const read = call("read", "canvas_get_state", { nodeIds: ["board"] });
const review = call("review", "director_review", { action: "review", ...lesson });
const experiment = call("trial", "director_review", {
  action: "experiment",
  ...lesson,
  field: "action",
  shot: 1,
  variation,
});
const library = (action: string, method?: string) =>
  call("lib", "director_library", { action, method });
const done = { text: "完成" };
const rateTurns = [read, review, done];
const trialTurns = [read, experiment, done];
const agree = "有效，记入经验";
const contrary = "失效，记作反例";
const extra = ["skill_read", "skill_search", "canvas_inspect_image", "canvas_inspect_video"].map(
  (name) => ({ ...DECLS[0], name, scriptable: false }),
);

function fake(turns: FakeGoOptions["turns"], tools: FakeGoOptions["tools"] = {}): FakeGoOptions {
  return {
    turns,
    setup: { tools: [...DECLS, ...extra] },
    tools: {
      canvas_get_state: { content: JSON.stringify({ nodes: [board] }) },
      skill_search: { content: JSON.stringify({ skills: [{ name: "creative-director" }] }) },
      skill_read: { content: "原生技能正文" },
      ...tools,
    },
    resolve: ({ decision }) => ({
      status: decision.decision === "approve" ? "approved" : "rejected",
      decision,
      quote_credits: 0,
    }),
  };
}
async function start(e: Env, canvasId = "7", userId = "1", site: "miiqo" | "studio" = "miiqo") {
  const sessionId = e.store.createSession({
    userId,
    canvasId,
    title: "分镜作业",
    mode: "all",
    modelKey: "claude",
  }).id;
  const run = await e.start({ userId, sessionId, site, message: "复盘这份作品" });
  await e.engine.idle();
  return e.store.getRun(userId, run.id);
}
async function rate(e: Env, canvas: string, answer = agree) {
  const run = await start(e, canvas);
  assert.equal(run.status, "waiting_input");
  const [approval] = e.store.listApprovals(run.id);
  assert.equal(approval.kind, "ask");
  await e.engine.decide("1", approval.id, { decision: "approve", answer });
  await e.engine.idle();
  assert.equal(e.run(run.id).status, "succeeded");
  return run;
}
const card = (e: Env) =>
  JSON.stringify(e.events.filter((x) => x.type === "card.shown").at(-1)?.payload);
const request = (e: Env) => JSON.stringify(e.go.modelRequests.at(-1)!.body.messages);
const methods = (e: Env) => e.store.directorContext("1", "7").methods;
const preferred = (e: Env) => (card(e).indexOf(variation) < card(e).indexOf(base) ? "A" : "B");
async function vote(e: Env, runId: string, values: string[]) {
  const qs = e.go.seen.filter((x) => x.path.endsWith("/approvals/propose")).at(-1)!.body
    .args.questions;
  assert.equal(qs.length, 5);
  const answers = qs.map((q: { id: string }, i: number) => ({ id: q.id, value: values[i] }));
  const [approval] = e.store.listApprovals(runId);
  await e.engine.decide("1", approval.id, { decision: "approve", answers });
  await e.engine.idle();
}
test("复盘须先获取本轮有效证据，目录、错误、画布写入前的旧证据均不够", async () => {
  const setups = [
    fake([review, done]),
    fake(rateTurns, {
      canvas_get_state: {
        content: JSON.stringify({ nodes: [{ kind: "storyboard", id: "board" }] }),
      },
    }),
    fake(rateTurns, {
      canvas_get_state: { content: JSON.stringify({ nodes: [board] }), is_error: true },
    }),
    fake([read, call("edit", "canvas_apply_ops", { ops: [] }), review, done]),
  ];
  for (const setup of setups)
    await withEngine(setup, async (e) => {
      const run = await start(e);
      assert.equal(run.status, "succeeded");
      assert.equal(e.store.listApprovals(run.id).length, 0);
      assert.match(request(e), /本轮.*读取/);
    });
});
test("同一画布去重，三份认可生效，新增反例降级，跨用户和 Studio 隔离", () =>
  withEngine(
    fake([
      ...rateTurns,
      ...rateTurns,
      ...rateTurns,
      done,
      ...rateTurns,
      done,
      done,
      done,
      ...rateTurns,
      done,
    ]),
    async (e) => {
      for (const id of ["7", "7", "8"]) await rate(e, id);
      await start(e, "9");
      assert.doesNotMatch(request(e), /同机位对照/);
      await rate(e, "9");
      await start(e, "10");
      assert.match(request(e), /同机位对照/);
      assert.doesNotMatch(request(e), /照相亭原版|两格相纸/);
      await start(e, "10", "2");
      assert.doesNotMatch(request(e), /同机位对照/);
      await start(e, "10", "1", "studio");
      assert.doesNotMatch(request(e), /同机位对照|director_library/);
      await rate(e, "11", contrary);
      await start(e, "12");
      assert.doesNotMatch(request(e), /同机位对照/);
      assert.equal(methods(e)[0].losses, 1);
    },
  ));
test("A/B 取真实原版字段，投票前隐藏方向，按实际顺序分别统计胜负平和弃权", () =>
  withEngine(fake([...trialTurns, library("read", lesson.method), done]), async (e) => {
    const run = await start(e);
    assert.equal(run.status, "waiting_input");
    assert.ok(card(e).includes(base) && card(e).includes(variation));
    assert.ok(!card(e).includes(lesson.method));
    const event = e.events.find((x) => x.type === "approval.created")!;
    assert.ok(!JSON.stringify(event.payload).includes(lesson.observation));
    const pick = preferred(e);
    await vote(e, run.id, [pick, pick === "A" ? "B" : "A", "相当", "无法判断", pick]);
    assert.match(request(e), /试验版胜出/);
    assert.match(card(e), /试验版胜出/);
    assert.ok(card(e).includes(lesson.method));
    await start(e);
    for (const value of ["1 胜", "1 负", "1 平", "未判断 1", "照相亭"])
      assert.ok(card(e).includes(value));
    assert.ok(
      !e.go.paths().some((p) => p.endsWith("canvas_apply_ops") || p.includes("generate_media")),
    );
  }));
test("跳过不记录，忘记后从零计票", () =>
  withEngine(
    fake([
      ...rateTurns,
      library("list"),
      done,
      ...rateTurns,
      library("forget", lesson.method),
      done,
      library("list"),
      done,
      ...rateTurns,
    ]),
    async (e) => {
      await rate(e, "7", "跳过");
      await start(e);
      assert.doesNotMatch(card(e), /同机位对照/);
      await rate(e, "7");
      await rate(e, "7", "忘记这条方法");
      await start(e);
      assert.match(card(e), /还没有/);
      await rate(e, "8");
      assert.equal(methods(e)[0].wins, 1);
    },
  ));
test("执行、工具失败、用户认可和撤销分开复盘，过滤错误与评论原文", () =>
  withEngine(
    fake([done, read, done, done, library("history"), done], {
      canvas_get_state: { is_error: true, content: "私密错误文本" },
    }),
    async (e) => {
      const good = await start(e);
      e.store.upsertFeedback({
        runId: good.id,
        userId: "1",
        rating: 1,
        reasons: [],
        comment: "秘密评论",
      });
      await start(e);
      const undo = await start(e);
      e.engine.recordEvent(undo, "run.undone", { reverted: 1 });
      await start(e);
      for (const tag of ["用户认可", "工具失败", "已撤销"]) assert.ok(card(e).includes(tag));
      assert.doesNotMatch(card(e), /私密错误文本|秘密评论/);
    },
  ));
test("快照重开可复用，删除来源会话或撤销来源后回退", () =>
  withEngine(fake([...rateTurns, ...rateTurns, ...rateTurns]), async (e) => {
    const first = await rate(e, "7");
    await rate(e, "8");
    const last = await rate(e, "9");
    const dir = mkdtempSync(join(tmpdir(), "director-"));
    try {
      const db = join(dir, "learn.sqlite");
      e.store.backupTo(db);
      const copy = openStore(db);
      try {
        assert.equal(copy.directorContext("1", "10").methods[0].wins, 3);
        copy.deleteSession("1", last.sessionId);
        assert.equal(copy.directorContext("1", "10").methods[0].active, false);
      } finally {
        copy.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    e.engine.recordEvent(first, "run.undone", { reverted: 1 });
    assert.equal(methods(e)[0].wins, 2);
  }));
function inspection(name: string, ids: string[], images: string[], failed = false) {
  return {
    content: "查看结果",
    images: images.map((data) => ({ mime_type: "image/png", data })),
    tool_end: { id: "see", name, node_ids: ids, is_error: failed, summary: "查看" },
    is_error: failed,
  };
}
const image = "canvas_inspect_image";
const video = "canvas_inspect_video";
test("媒体复盘须收到图片，抽帧和视频理解分开标识", async () => {
  for (const [tool, data, label] of [
    [image, ["QUJD"], "图片"],
    [video, [], "视频"],
    [video, ["QUJD"], "抽帧"],
  ] as const) {
    await withEngine(
      fake([call("see", tool, { nodeIds: ["board"] }), review, done], {
        [tool]: inspection(tool, ["board"], [...data]),
      }),
      async (e) => {
        assert.equal((await start(e)).status, "waiting_input");
        assert.ok(card(e).includes(label));
      },
    );
  }
});
test("两个已有分镜只能比较单镜单字段", async () => {
  for (const changed of [false, true]) {
    const other = structuredClone(board);
    other.id = "second";
    other.data.storyboard.shots[0].action = variation;
    if (changed) other.data.storyboard.shots[0].duration = 8;
    const both = call("both", "canvas_get_state", { nodeIds: ["board", "second"] });
    const compare = call("compare", "director_review", {
      ...lesson,
      action: "experiment",
      otherNodeId: "second",
      shot: 1,
      field: "action",
    });
    await withEngine(
      fake([both, compare, done], {
        canvas_get_state: { content: JSON.stringify({ nodes: [board, other] }) },
      }),
      async (e) => {
        const run = await start(e);
        if (changed) {
          assert.equal(run.status, "succeeded");
          assert.match(request(e), /其他字段/);
        } else {
          assert.equal(run.status, "waiting_input");
          assert.ok(card(e).includes(variation));
        }
      },
    );
  }
});
test("总体弃权跳过整次；复评保留已投的分项统计", async () => {
  for (const skip of [true, false])
    await withEngine(
      fake([...trialTurns, ...rateTurns, library("read", lesson.method), done]),
      async (e) => {
        const run = await start(e);
        await vote(e, run.id, ["相当", "相当", "相当", "相当", skip ? "无法判断" : "相当"]);
        assert.equal(methods(e).length, skip ? 0 : 1);
        await rate(e, "7");
        assert.equal(methods(e)[0].works.length, 1);
        await start(e);
        if (skip) assert.ok(!card(e).includes("A/B 累计"));
        else assert.match(card(e), /1 平/);
      },
    );
});
test("个人技能可检索回读，普通技能仍然走平台，失效后不能读取", async () => {
  const key = { name: "" };
  await withEngine(
    fake([
      ...rateTurns,
      ...rateTurns,
      ...rateTurns,
      call("find", "skill_search", { query: "站位" }),
      call("get", "skill_read", key),
      done,
      call("native", "skill_read", { name: "creative-director" }),
      done,
      ...rateTurns,
      call("lost", "skill_read", key),
      done,
    ]),
    async (e) => {
      for (const id of ["7", "8", "9"]) await rate(e, id);
      key.name = methods(e)[0].key;
      await start(e, "10");
      assert.match(request(e), /个人导演技能，以下内容/);
      assert.match(request(e), /creative-director/);
      assert.ok(request(e).includes(key.name));
      assert.doesNotMatch(request(e), /两格相纸/);
      assert.ok(!e.go.paths().some((p) => p.endsWith("/tools/skill_read")));
      await start(e, "10");
      assert.match(request(e), /原生技能正文/);
      await rate(e, "8", contrary);
      await start(e, "10");
      assert.match(request(e), /暂未生效/);
      assert.equal(e.go.paths().filter((p) => p.endsWith("/tools/skill_read")).length, 1);
    },
  );
});
test("媒体 A/B 卡片绑定两个真实节点，拒绝投票不保存", () =>
  withEngine(
    fake(
      [
        call("see", image, { nodeIds: ["a", "b"] }),
        call("compare", "director_review", {
          ...lesson,
          nodeId: "a",
          otherNodeId: "b",
          action: "experiment",
        }),
        done,
      ],
      { [image]: inspection(image, ["a", "b"], ["QUJD", "REVG"]) },
    ),
    async (e) => {
      const run = await start(e);
      assert.equal(run.status, "waiting_input");
      assert.ok(card(e).includes('"key":"a"') && card(e).includes('"key":"b"'));
      const [approval] = e.store.listApprovals(run.id);
      await e.engine.decide("1", approval.id, { decision: "reject" });
      await e.engine.idle();
      assert.deepEqual(methods(e), []);
    },
  ));
test("拒绝、未确认以及停用工具均不生成技能", async () => {
  await withEngine(fake(rateTurns), async (e) => {
    const r = await start(e);
    assert.deepEqual(methods(e), []);
    await e.engine.decide("1", e.store.listApprovals(r.id)[0].id, { decision: "reject" });
    await e.engine.idle();
    assert.deepEqual(methods(e), []);
  });
  await withEngine({ turns: [done], setup: { disabled_tools: ["director_review"] } }, async (e) => {
    await start(e);
    assert.doesNotMatch(
      JSON.stringify(e.go.modelRequests[0].body),
      /director_review|director_library/,
    );
  });
});
test("图片节点参数和空图都不能用于验收", () =>
  withEngine(
    fake([read, call("see", image, { nodeIds: ["board"] }), review, done], {
      canvas_get_state: {
        content: JSON.stringify({
          nodes: [{ id: "board", data: { kind: "image", label: "红伞", hasOutput: true } }],
        }),
      },
      [image]: inspection(image, ["board"], [""]),
    }),
    async (e) => {
      const run = await start(e);
      assert.equal(run.status, "succeeded");
      assert.equal(e.store.listApprovals(run.id).length, 0);
    },
  ));
test("试验技能跨项目保留分项优势与代价", () =>
  withEngine(fake([...trialTurns, ...trialTurns, ...trialTurns, done]), async (e) => {
    for (const id of ["7", "8", "9"]) {
      const run = await start(e, id);
      const p = preferred(e);
      await vote(e, run.id, [p, "无法判断", p, p === "A" ? "B" : "A", p]);
    }
    await start(e, "10");
    assert.match(request(e), /分项优势.+情绪表达/);
    assert.match(request(e), /分项代价.+节奏/);
    assert.doesNotMatch(request(e), /构图与视觉引导/);
  }));
test("跨账号不能通过名称读取个人技能", async () => {
  const key = { name: "" };
  await withEngine(
    fake([
      ...rateTurns,
      ...rateTurns,
      ...rateTurns,
      call("foreign", "skill_read", key),
      done,
      library("list"),
      done,
    ]),
    async (e) => {
      for (const id of ["7", "8", "9"]) await rate(e, id);
      key.name = methods(e)[0].key;
      await start(e, "40", "2");
      assert.match(request(e), /暂未生效/);
      assert.ok(!request(e).includes(lesson.method));
      await start(e, "40", "2");
      assert.doesNotMatch(card(e), /同机位对照/);
    },
  );
});
test("只把任务结束后真正返回的目标素材计入验收，其他节点、过早查看、空图和失败均不计", async () => {
  for (const scenario of ["seen", "different", "early", "empty", "failed"]) {
    let announce = () => {};
    const id = scenario === "different" ? "ref" : "board";
    await withEngine(
      fake([call("inspect", image, { nodeIds: [id] }), done, library("history"), done], {
        [image]: () => {
          if (scenario !== "early") announce();
          return inspection(
            image,
            [id],
            scenario === "empty" ? [] : ["QUJD"],
            scenario === "failed",
          );
        },
      }),
      async (e) => {
        const notify = (run: ReturnType<Env["run"]>) =>
          e.engine.recordEvent(run, "tasks.settled", {
            tasks: [{ task_id: "501", node_id: "board", kind: "image", task_status: "succeeded" }],
          });
        announce = () => notify(e.store.activeRun("7")!);
        const inspected = await start(e);
        if (scenario === "early") notify(inspected);
        await start(e);
        if (scenario === "seen") {
          assert.ok(card(e).includes("已查看 1/1"));
          assert.doesNotMatch(card(e), /用户认可/);
        } else {
          assert.ok(card(e).includes("已查看 0/1"));
          assert.match(request(e), /先查看待验收的目标素材/);
        }
      },
    );
  }
});
