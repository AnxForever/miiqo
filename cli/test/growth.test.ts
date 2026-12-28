import test from "node:test";
import assert from "node:assert/strict";
import * as commands from "../src/commands/agent.ts";
import { parseArgs } from "../src/commands/args.ts";
import type { Ctx } from "../src/types.ts";

function fake(data: unknown = {}) {
  const calls: { url: string; body?: unknown }[] = [];
  const output: string[] = [];
  const ctx: Ctx = {
    env: {},
    base: "https://studio.example/api/v1",
    baseError: null,
    baseMismatch: null,
    token: "test",
    creds: null,
    credsPath: "",
    json: true,
    stdout: (line) => output.push(line),
    stderr: () => {},
    fetchImpl: async (url, init) => {
      calls.push({
        url: String(url),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return Response.json({ code: 0, data });
    },
  };
  return { ctx, calls, output };
}
test("五项试拍逐题回答，保持中文原值", async () => {
  const { ctx, calls } = fake();
  const answers = { story: "A", composition: "B", emotion: "相当", pace: "无法判断", overall: "B" };
  await commands.agentApprove(ctx, parseArgs(["a1", "--answers", JSON.stringify(answers)]));
  assert.deepEqual(calls[0]?.body, {
    decision: "approve",
    answers: Object.entries(answers).map(([id, value]) => ({ id, value })),
  });
});
test("无效回答、互斥参数和过多项目在请求前报错", async () => {
  const { ctx, calls } = fake();
  for (const input of [
    ["--answers", "{}"],
    ["--answers", "true"],
    ["--answers", "bad"],
    ["--answers", '{"a":null}'],
    ["--answers", '{"a":"b"}', "--answer", "c"],
    ["--answers", '{"a":"b"}', "--reject"],
    ["--answers", '{"a":"b"}', "--items", "0"],
    ["--answers", '{"a":"A","b":"B","c":"C","d":"D","e":"E","f":"F"}'],
  ]) {
    await assert.rejects(commands.agentApprove(ctx, parseArgs(["a1", ...input])));
  }
  assert.equal(calls.length, 0);
});
test("命令行可读成长手册并保留结构化结果", async () => {
  const data = {
    preferences: [{ value: "固定镜头", scope: "canvas", topic: "camera" }],
    methods: [],
    recent: [],
  };
  const { ctx, calls, output } = fake(data);
  await commands.agentGrowth(ctx, parseArgs(["ab7"]));
  assert.equal(calls[0]?.url, "https://studio.example/api/v1/canvas/ab7/agent/growth");
  assert.deepEqual(JSON.parse(output[0]!).data, data);
});
test("命令行撤回由服务端确认，接口通过运行和插话两个编号定位", async () => {
  const { ctx, calls } = fake({ id: "msg-1", withdrawn: true });
  await commands.agentWithdraw(ctx, parseArgs(["run-1", "msg-1"]));
  assert.equal(calls[0]?.url, "https://studio.example/api/v1/agent/runs/run-1/interject/msg-1");
});

test("终端复盘展示待查看和失败数量，保留用户认可和查看进度的区别", async () => {
  const { ctx, output } = fake({
    preferences: [],
    methods: [],
    recent: [
      {
        status: "succeeded",
        inspected: 1,
        visualTargets: 3,
        generationErrors: 1,
        failures: 0,
        outputs: [{ state: "viewed" }, { state: "pending" }, { state: "superseded" }],
      },
      { status: "succeeded", undone: true, inspected: 0, visualTargets: 1 },
    ],
  });
  await commands.agentGrowth({ ...ctx, json: false }, parseArgs(["c1"]));
  assert.match(output[0]!, /已查看 1\/3.*待查看 1.*异常 1/);
  assert.match(output[0]!, /已撤销/);
  assert.doesNotMatch(output[0]!, /已认可/);
});

test("插话事件同时展示运行编号与消息编号，已读和撤回可辨认", async () => {
  const { ctx, output } = fake([
    {
      seq: 1,
      type: "message.user",
      run_id: "r3",
      data: { id: "m1", steer: true, text: "改为雨天" },
    },
    { seq: 2, type: "steer.read", run_id: "r3", data: { ids: ["m1"] } },
    { seq: 3, type: "steer.withdrawn", run_id: "r3", data: { ids: ["m2"] } },
  ]);
  await commands.agentEvents({ ...ctx, json: false }, parseArgs(["s1"]));
  assert.match(output[0]!, /运行 r3.*插话 m1.*改为雨天/);
  assert.match(output[0]!, /已读取.*m1/);
  assert.match(output[0]!, /已撤回.*m2/);
});
