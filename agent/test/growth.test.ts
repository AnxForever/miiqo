import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS, migrate } from "../src/store/migrations.ts";
import { AgentStore } from "../src/store/store.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { codec } from "./engine-helpers.ts";
import { withHttp } from "./http-helpers.ts";
const enc = (n: string) => codec.encode(BigInt(n));
const path = (n = "7") => "/canvas/" + enc(n) + "/agent/growth";
const miiqo = { "x-agent-site": "miiqo" };
test("复盘按任务去重，只将节点最新一版与后续成功查看配对，允许下一轮补看", () =>
  withHttp({ turns: [] }, async (h, e) => {
    const ids = { userId: "1", canvasId: "7", sessionId: e.sessionId };
    const create = (endedAt: number, site = "miiqo") => {
      const run = e.store.createRun({ ...ids, mode: "all", status: "succeeded" });
      e.store.updateRunIf(run.id, ["succeeded"], { endedAt });
      e.store.appendEvent(e.sessionId, run.id, "message.user", { site, text: "私密消息" });
      return (type: string, payload: unknown) =>
        e.store.appendEvent(e.sessionId, run.id, type, payload);
    };
    const emit = create(1000);
    const video = { name: "canvas_inspect_video", inspected_nodes: ["shot"] };
    const image = { name: "canvas_inspect_image", inspected_nodes: ["shot"] };
    const task = {
      task_id: "1",
      kind: "image",
      node_id: "shot",
      task_status: "succeeded",
      label: "晚霞",
    };
    emit("tool.end", image);
    emit("tasks.settled", {
      tasks: [
        task,
        { ...task, task_id: "2" },
        { ...task, task_id: "3", kind: "video" },
        { ...task, task_id: "4", node_id: "rain", task_status: "failed", error: "私密错误" },
        { ...task, task_id: "5", node_id: "audio", kind: "audio" },
      ],
    });
    emit("tasks.settled", { tasks: [task] });
    emit("tool.end", { ...image, is_error: true });
    emit("tool.end", video);
    emit("tool.end", video);
    create(2000, "studio")("tool.end", image);
    const get = async () => (await h.call("GET", path(), undefined, miiqo)).body.data.recent;
    const before = await get();
    assert.equal(before.length, 1);
    const report = before[0];
    assert.equal(report.endedAt, 1000);
    assert.equal(report.visualTargets, 3);
    assert.equal(report.generated, 4);
    assert.equal(report.generationErrors, 1);
    assert.equal(report.inspected, 1);
    assert.deepEqual(
      report.outputs.map((o: { state: string }) => o.state),
      ["superseded", "pending", "viewed", "failed"],
    );
    assert.equal(report.outputs[2].label, "晚霞");
    assert.equal(report.outputs[2].nodeId, "shot");
    assert.ok(report.outputs[2].viewedAt >= report.outputs[2].settledAt);
    assert.doesNotMatch(JSON.stringify(report), /私密|task_id/);
    const next = create(3000);
    next("tool.end", image);
    const after = await get();
    assert.equal(after[1].inspected, 2);
    assert.equal(after[1].outputs[1].state, "viewed");
    assert.equal(after[1].outputs[0].state, "superseded");
    assert.equal(after[0].inspected, 0);
  }));

test("成长手册按用户和画布隔离，编辑立即作用于下轮，冲突不覆盖新值", () =>
  withHttp({ turns: [] }, async (h, e) => {
    const get = async (n = "7") => (await h.call("GET", path(n), undefined, miiqo)).body.data;
    const initial = await get();
    assert.deepEqual(initial?.preferences, []);
    const change = {
      action: "save",
      scope: "personal",
      topic: "camera",
      value: "尽量固定",
      revision: initial.revision,
    };
    const saved = await h.call("PUT", path(), change, miiqo);
    assert.equal(saved.status, 200);
    assert.equal(saved.body.data.preferences[0].source, "manual");
    assert.equal((await get("8")).preferences[0].value, "尽量固定");
    assert.equal(
      (await h.call("PUT", path(), { ...change, value: "很旧的值" }, miiqo)).status,
      409,
    );
    const revision = saved.body.data.revision;
    const updated = await h.call(
      "PUT",
      path(),
      { ...change, scope: "canvas", value: "本片手持", revision },
      miiqo,
    );
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.preferences.length, 2);
    assert.equal((await get("8")).preferences.length, 1);
    assert.equal(e.store.creativeContext("1", "7").preferences[0].value, "本片手持");
    const foreign = await h.call("GET", path(), undefined, { ...miiqo, "x-agent-user": "9" });
    assert.deepEqual(foreign.body.data.preferences, []);
    const del = await h.call(
      "PUT",
      path(),
      { action: "forget", scope: "canvas", topic: "camera", revision: updated.body.data.revision },
      miiqo,
    );
    assert.equal(del.status, 200);
    assert.deepEqual(e.store.creativeContext("1", "7").preferences, [
      { scope: "personal", topic: "camera", value: "尽量固定" },
    ]);
    assert.equal(e.go.modelRequests.length, 0);
  }));
test("旧审批来源可追溯，删除后不重放；复盘展示反例与遗忘", () =>
  withHttp({ turns: [] }, async (h, e) => {
    const ids = { userId: "1", canvasId: "7", sessionId: e.sessionId };
    const run = e.store.createRun({ ...ids, mode: "all", status: "succeeded" });
    for (const [i, decision] of [
      { creative_memory: { scope: "canvas", topic: "visual", value: "轻暖色" } },
      { creative_memory: { scope: "canvas", topic: "visual", value: "低饱和" } },
      {
        director_lesson: {
          kind: "review",
          method: "用留白交代关系",
          result: "loss",
          source: { title: "夜晚", basis: "script", nodeId: "node" },
          when: "收尾",
          observation: "余韵过长",
          boundary: "动作戏",
        },
      },
    ].entries()) {
      const approval = e.store.createApproval({
        ...ids,
        runId: run.id,
        kind: "ask",
        toolCallId: "c" + i,
        payload: {},
        quoteCredits: 0,
        status: "pending",
        expiresAt: Date.now() + 10000,
      });
      e.store.updateApprovalIf(approval.id, ["pending"], {
        status: "approved",
        decision,
        decidedAt: Date.now() - 10000 + i,
      });
    }
    const info = (await h.call("GET", path(), undefined, miiqo)).body.data;
    assert.equal(info?.preferences[0].value, "低饱和");
    assert.equal(info.preferences[0].source, "chat");
    assert.equal(info.methods[0].examples[0].observation, "余韵过长");
    assert.equal(info.methods[0].losses, 1);
    const cleared = await h.call(
      "PUT",
      path(),
      { action: "forget", scope: "canvas", topic: "visual", revision: info.revision },
      miiqo,
    );
    assert.deepEqual(cleared.body.data.preferences, []);
    const forgotten = await h.call(
      "PUT",
      path(),
      {
        action: "forget_method",
        method: info.methods[0].key,
        revision: cleared.body.data.revision,
      },
      miiqo,
    );
    assert.deepEqual(forgotten.body.data.methods, []);
    assert.deepEqual(e.store.directorContext("1", "7").methods, []);
  }));
test("拒绝错误站点、无权画布、非法主题、换行或超长偏好", () =>
  withHttp(
    {
      turns: [],
      checkCanvas: (b) =>
        b.canvas_id === "8" ? { error: { code: 30001, status: 404, msg: "不可见" } } : undefined,
    },
    async (h) => {
      assert.equal(
        (await h.call("GET", path(), undefined, { "x-agent-site": "studio" })).status,
        403,
      );
      assert.equal((await h.call("GET", path("8"), undefined, miiqo)).status, 404);
      const revision = (await h.call("GET", path(), undefined, miiqo)).body.data.revision;
      for (const patch of [
        { topic: "nonsense" },
        { scope: "other" },
        { value: " " },
        { value: "拍\n摄" },
        { value: "镜".repeat(101) },
      ]) {
        const invalid = await h.call(
          "PUT",
          path(),
          { action: "save", topic: "story", scope: "personal", revision, value: "结尾", ...patch },
          miiqo,
        );
        assert.equal(invalid.status, 400);
      }
    },
  ));
test("只撤回本人未读的插话，重复点击不会重复发事件", () =>
  withHttp({ turns: [{ text: "收到", delayMs: 520 }] }, async (h, e) => {
    const r = await e.start({ site: "miiqo" });
    await e.engine.interject("1", r.id, "取消这句");
    const id = e.persisted("message.user").find((row) => row.steer)!.id;
    const endpoint = "/agent/runs/" + enc(r.id) + "/interject/" + id;
    assert.equal(
      (await h.call("DELETE", endpoint, undefined, { ...miiqo, "x-agent-user": "2" })).status,
      404,
    );
    assert.equal((await h.call("DELETE", endpoint, undefined, miiqo)).status, 200);
    assert.equal((await h.call("DELETE", endpoint, undefined, miiqo)).status, 200);
    await e.engine.idle();
    assert.equal(e.go.modelRequests.length, 1);
    assert.deepEqual(e.persisted("steer.withdrawn"), [{ ids: [id] }]);
    assert.deepEqual(e.persisted("steer.read"), []);
  }));

test("等待审批时按条撤回，继续运行只读取剩余内容，已读消息不能再撤回", () =>
  withHttp(
    {
      turns: [
        { tools: [{ id: "call_g", name: "generate_media", args: { items: [{ nodeId: "n1" }] } }] },
        { text: "完成" },
      ],
      propose: {
        generate: {
          payload: { items: [{ node_id: "n1", price: 5 }], quote_credits: 5 },
          quote_credits: 5,
          summary: "待确认",
          content: "等待确认",
        },
      },
    },
    async (h, e) => {
      const r = await e.start({ budgetCredits: 20, site: "miiqo" });
      await e.engine.idle();
      assert.equal(e.run(r.id).status, "waiting_approval");
      await e.engine.interject("1", r.id, "不要这句");
      await e.engine.interject("1", r.id, "远处保留灯光");
      const ids = e
        .persisted("message.user")
        .filter((p) => p.steer)
        .map((p) => p.id);
      const remove = (id: string) =>
        h.call("DELETE", "/agent/runs/" + enc(r.id) + "/interject/" + id, undefined, miiqo);
      assert.equal((await remove(ids[0])).status, 200);
      const [approval] = e.store.listApprovals(r.id);
      await e.engine.decide("1", approval.id, { decision: "reject" });
      await e.engine.idle();
      const prompt = JSON.stringify(e.go.modelRequests.at(-1)!.body.messages);
      assert.equal(prompt.includes("不要这句"), false);
      assert.equal(prompt.includes("远处保留灯光"), true);
      assert.equal((await remove(ids[1])).status, 409);
      assert.deepEqual(e.persisted("steer.read"), [{ ids: [ids[1]] }]);
    },
  ));

test("从第 8 版数据库升级两次，保留历史偏好，覆盖后不会复活旧记录", () => {
  const db = new DatabaseSync(":memory:");
  migrate(db, MIGRATIONS.slice(0, 8), Date.now);
  db.exec(`
 INSERT INTO agent_sessions (id,user_id,canvas_id,created_at,updated_at) VALUES (1,1,7,1,1);
 INSERT INTO agent_runs (id,user_id,session_id,canvas_id,status,created_at,updated_at) VALUES(2,1,1,7,'succeeded',1,1);
 INSERT INTO agent_approvals (id,run_id,session_id,canvas_id,user_id,kind,status,decision,decided_at,expires_at,created_at,updated_at)
 VALUES(3,2,1,7,1,'ask','approved','{"creative_memory":{"topic":"story","scope":"personal","value":"从结尾开始"}}',1,100,1,1);`);
  migrate(db, MIGRATIONS, Date.now);
  migrate(db, MIGRATIONS, Date.now);
  const store = new AgentStore(db, Date.now, { next: () => 42n });
  try {
    const snapshot = store.growth("1", "8");
    assert.equal(snapshot.preferences[0].value, "从结尾开始");
    store.changeGrowth("1", "8", {
      action: "forget",
      revision: snapshot.revision,
      scope: "personal",
      topic: "story",
    });
    assert.deepEqual(store.creativeContext("1", "7").preferences, []);
  } finally {
    store.close();
  }
});
