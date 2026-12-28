import { createHash } from "node:crypto";
import type { Card, SummaryRow } from "./card.ts";
import type { RunSetup, ToolDecl } from "./platform-client.ts";
import {
  DIMENSIONS,
  DIMENSION_KEYS,
  FORGET_CHOICES,
  REVIEW_CHOICES,
  TRIAL_CHOICES,
  recap,
  skillSummary,
  type DirectorContext,
  type DirectorProposal,
  type Method,
  type Shot,
  type Work,
} from "./director-learning.ts";

const stringField = (maxLength: number, description: string) => ({
  type: "string",
  maxLength,
  description,
});
const methodField = stringField(
  60,
  "可执行的导演手法。同一个手法沿用原句便于归纳，省略片名、人物名和敏感信息。",
);
export const REVIEW_TOOL: ToolDecl = {
  name: "director_review",
  label: "作品复盘",
  verb: "复盘",
  scriptable: false,
  executor: "server",
  description:
    "从用户指定作品学习或进行 A/B 试验。本轮先用 canvas_get_state 读剧本、分镜详情，图片或视频先用对应 inspect 实际查看。review 给出观察和方法，请作者评价效果。experiment 对同一分镜的一个字段做对照，或比较两个已查看的同类媒体节点。工具展示版本并收集投票，等待回答前不要透露试验方向。只要求意见时直接给建议。",
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["action", "nodeId", "method", "when", "observation", "boundary"],
    properties: {
      action: { type: "string", enum: ["review", "experiment"] },
      nodeId: stringField(200, "本轮已查看的作品节点 id"),
      method: methodField,
      when: stringField(70, "适用的创作场景"),
      observation: stringField(100, "具体可见的证据或本次试验假设"),
      boundary: stringField(90, "可能失效的条件或代价"),
      shot: { type: "integer", minimum: 1, description: "分镜试验的镜号，从 1 起" },
      field: {
        type: "string",
        enum: ["action", "scene", "dialogue"],
        description: "分镜试验唯一改动的字段",
      },
      variation: stringField(120, "该字段的备选写法，原版由系统读取"),
      otherNodeId: stringField(
        200,
        "已查看的同类试验版节点 id。分镜提供 shot 和 field，其余各镜头字段应一致，与 variation 二选一。",
      ),
    },
  },
};
export const LIBRARY_TOOL: ToolDecl = {
  name: "director_library",
  label: "导演经验库",
  verb: "查经验",
  scriptable: false,
  executor: "server",
  description:
    "个人导演经验库。history 复盘本画布近期执行和反馈，list 查看或搜索候选与生效方法，read 读一条方法的作品来源、反例和试验统计，forget 经用户确认后移除方法。read/forget 用 method 指定方法原句或技能名。",
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["action"],
    properties: {
      action: { type: "string", enum: ["history", "list", "read", "forget"] },
      method: methodField,
      query: stringField(40, "搜索方法或适用场景"),
      page: { type: "integer", minimum: 1, description: "查看方法列表或来源，每页 10 条" },
    },
  },
};

export function directorEnabled(setup: RunSetup): boolean {
  return (
    setup.tools.some((t) => t.name === "show_card") &&
    !setup.disabled_tools?.some((t) =>
      [REVIEW_TOOL.name, LIBRARY_TOOL.name, "show_card"].includes(t),
    )
  );
}

type Args = Record<string, unknown>;
type Question = { id: string; question: string; kind: "choice"; options: string[] };
export interface DirectorAction {
  card?: Card;
  proposal?: DirectorProposal;
  questions?: Question[];
}

function field(args: Args, key: string, max: number) {
  const raw = args[key];
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v || Array.from(v).length > max || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(v))
    throw new Error(key + " 需要 1 到 " + max + " 字的单行文本");
  return v;
}

const choice = (id: string, question: string, options: string[]): Question => ({
  id,
  question,
  kind: "choice",
  options,
});

function methodName(args: Args) {
  return field(args, "method", 60).normalize("NFC").replace(/ +/g, " ");
}

function sourceOf(ctx: DirectorContext, key: string): Work {
  const n = ctx.evidence.get(key);
  if (!n) throw new Error("请在本轮先读取目标节点详情，图片和视频请用对应的查看工具核验。");
  return { nodeId: n.nodeId, basis: n.basis, title: n.title };
}

const basisNames = {
  storyboard: "分镜",
  script: "剧本",
  image: "图片",
  frames: "抽帧",
  video: "视频",
};
function review(ctx: DirectorContext, args: Args, taskId: string): DirectorAction {
  const source = sourceOf(ctx, field(args, "nodeId", 200));
  const method = methodName(args);
  const existing = ctx.methods.find((m) => m.key === method);
  if (method.startsWith("director:") && !existing)
    throw new Error("找不到该个人方法，请提供具体拍法。");
  const lesson = {
    source,
    method: existing?.name ?? method,
    when: field(args, "when", 70),
    observation: field(args, "observation", 100),
    boundary: field(args, "boundary", 90),
  };
  if (args.action === "review") {
    return {
      card: {
        kind: "summary",
        title: "导演复盘",
        tone: "info",
        rows: [
          {
            label: basisNames[source.basis],
            value: source.title,
            ref: { type: "node", key: source.nodeId },
          },
          { label: "观察", value: lesson.observation },
          { label: "方法", value: lesson.method },
          { label: "适用场景", value: lesson.when },
          { label: "局限", value: lesson.boundary },
        ],
      },
      proposal: { kind: "review", ...lesson },
      questions: [
        choice(
          "review",
          "这个拍法在本片里效果如何？记录会用于你的个人导演经验库。",
          REVIEW_CHOICES,
        ),
      ],
    };
  }
  const pair = alternatives(ctx, source, args);
  // 同一 Pi 任务重放保持顺序，展示只用 A、B 两个标签。
  const first = createHash("sha256").update(taskId).digest()[0] % 2 === 0;
  const ordered = first ? [pair.variant, pair.base] : [pair.base, pair.variant];
  const questions = DIMENSION_KEYS.map((id) =>
    choice(
      id,
      id === "overall"
        ? "整体更喜欢哪版？选择会计入个人经验库，选“无法判断”跳过本次记录。"
        : DIMENSIONS[id] + "，哪版更好？",
      TRIAL_CHOICES,
    ),
  );
  return {
    card: {
      kind: "summary",
      title: "A/B 试拍 · " + pair.variable,
      tone: "info",
      rows: ordered.map((row, i) => ({ ...row, label: i === 0 ? "A" : "B" })),
    },
    questions,
    proposal: {
      kind: "experiment",
      ...lesson,
      candidate: first ? "A" : "B",
      variable: pair.variable,
      alternative: pair.other,
    },
  };
}

interface Pair {
  variable: string;
  base: Omit<SummaryRow, "label">;
  variant: Omit<SummaryRow, "label">;
  other?: Work;
}

type ShotText = "action" | "scene" | "dialogue";

function boardTrial(ctx: DirectorContext, source: Work, args: Args): Pair {
  const original = ctx.evidence.get(source.nodeId)?.shots;
  const index = Number(args.shot) - 1;
  const key = args.field;
  if (
    !original ||
    !Number.isInteger(index) ||
    !original[index] ||
    (key !== "action" && key !== "scene" && key !== "dialogue")
  )
    throw new Error("请选择有效镜号和一个待比较的分镜字段。");
  const value = (original[index][key] ?? "").trim();
  let other: Work | undefined;
  let alternative: string;
  if (args.otherNodeId !== undefined) {
    if (args.variation !== undefined) throw new Error("第二份分镜和备选文本只需提供一种。");
    other = sourceOf(ctx, field(args, "otherNodeId", 200));
    const revised = ctx.evidence.get(other.nodeId)?.shots;
    if (!revised || revised.length !== original.length)
      throw new Error("需要镜头数量一致的两份分镜。");
    checkControls(original, revised, index, key);
    alternative = (revised[index][key] ?? "").trim();
  } else {
    alternative = field(args, "variation", 120);
  }
  if (
    value === alternative ||
    Math.max(Array.from(value).length, Array.from(alternative).length) > 120
  )
    throw new Error("两版需要有差异，原文和试验版各限 120 字。");
  const label = { action: "动作", scene: "画面", dialogue: "对白" }[key];
  return {
    variable: "第 " + (index + 1) + " 镜 · " + label,
    base: { value: value || "（无对白）" },
    variant: { value: alternative || "（无对白）" },
    other,
  };
}

/** 导入副本会重新分配 ID。对照限定在可编辑的创作字段，逐镜检查其余变量。 */
function checkControls(base: Shot[], candidate: Shot[], index: number, target: ShotText) {
  const fields: Array<keyof Shot> = ["scene", "action", "dialogue", "duration", "shot", "camera"];
  for (const [i, shot] of base.entries()) {
    for (const key of fields) {
      if (i === index && key === target) continue;
      if (shot[key] !== candidate[i][key])
        throw new Error(
          "两份分镜的其他字段也有变化，请先固定第 " + (i + 1) + " 镜的 " + key + "。",
        );
    }
  }
}

function alternatives(ctx: DirectorContext, source: Work, args: Args): Pair {
  if (source.basis === "storyboard") return boardTrial(ctx, source, args);
  const other = sourceOf(ctx, field(args, "otherNodeId", 200));
  if (
    source.nodeId === other.nodeId ||
    source.basis !== other.basis ||
    source.basis === "script" ||
    args.variation !== undefined ||
    args.field !== undefined ||
    args.shot !== undefined
  )
    throw new Error("媒体试验需要两个不同且查看方式相同的图片或视频节点。");
  const media = (work: Work): Pair["base"] => ({
    value: "定位查看" + basisNames[work.basis],
    ref: { type: "node", key: work.nodeId },
  });
  return {
    variable: basisNames[source.basis] + "对照",
    base: media(source),
    variant: media(other),
    other,
  };
}

const PAGE = 10;
function pageOf<T>(items: T[], page: number) {
  if (!Number.isInteger(page) || page < 1 || (page > 1 && (page - 1) * PAGE >= items.length))
    throw new Error("页码超出已有记录");
  return items.slice((page - 1) * PAGE, page * PAGE);
}

function table(title: string, columns: string[], rows: string[][], empty: string): Card {
  if (!rows.length)
    return { title, kind: "summary", tone: "info", rows: [{ label: "记录", value: empty }] };
  return {
    title,
    kind: "table",
    tone: "info",
    columns,
    rows: rows.map((row) => ({ cells: row.map((text) => ({ text })) })),
  };
}

function methodState(m: Method) {
  if (m.active) return "个人技能";
  return m.losses > 0 ? "待复验" : "积累中";
}

function details(method: Method, page: number, canvasId: string): Card {
  const works = pageOf(method.works, page);
  const rows = works.map(({ lesson }) => [
    lesson.source.title,
    lesson.kind === "experiment" ? lesson.variable : basisNames[lesson.source.basis],
    { win: "有效", loss: "反例", tie: "相当", abstain: "跳过" }[lesson.result],
    lesson.when,
    lesson.observation,
  ]);
  for (const score of method.scores) {
    rows.push([
      "A/B 累计",
      DIMENSIONS[score.key],
      score.win + " 胜 · " + score.loss + " 负 · " + score.tie + " 平",
      "未判断 " + score.abstain,
      "按试验版计",
    ]);
  }
  const card = table(
    "导演方法 · " + methodState(method),
    ["来源", "项目", "结论", "情境", "观察"],
    rows,
    "还没有复盘记录",
  );
  if (card.kind === "table") {
    works.forEach(({ lesson, canvasId: origin }, i) => {
      if (origin === canvasId)
        card.rows[i].cells[0].ref = { type: "node", key: lesson.source.nodeId };
    });
  }
  card.notes = [
    { tone: "info", text: method.name },
    { tone: "info", text: "共 " + method.works.length + " 份作品，第 " + page + " 页。" },
    { tone: "info", text: method.works[0].lesson.boundary },
  ];
  return card;
}

function library(ctx: DirectorContext, args: Args, canvasId: string): DirectorAction {
  const page = Number(args.page ?? 1);
  if (args.action === "history") {
    const rows = ctx.recent.map((r, i) => [
      "最近第 " + (i + 1) + " 轮",
      ...recap(r),
      r.visualTargets
        ? "已查看 " + r.inspected + "/" + r.visualTargets
        : "完成 " + r.completed + " 次工具调用",
      r.rating < 0 ? "负反馈" : r.rating > 0 ? "用户认可" : "待评价",
    ]);
    return {
      card: table(
        "本画布复盘",
        ["轮次", "信号", "下次行动", "执行情况", "评价"],
        rows,
        "还没有结束的创作记录。",
      ),
    };
  }
  if (args.action === "list") {
    const query = String(args.query ?? "")
      .trim()
      .toLowerCase();
    const found = ctx.methods.filter((m) => matches(m, query));
    const rows = pageOf(found, page).map((m) => [
      m.name,
      methodState(m),
      String(m.wins),
      String(m.losses),
      String(m.ties),
    ]);
    return {
      card: table(
        "个人导演库 · " + found.length + " 条 · 第 " + page + " 页",
        ["方法", "状态", "有效", "反例", "相当"],
        rows,
        "还没有匹配的导演方法。",
      ),
    };
  }
  const name = methodName(args);
  const found = ctx.methods.find((m) => m.name === name || m.key === name);
  if (!found) throw new Error("未找到对应导演方法，请先查看方法列表。");
  if (args.action === "forget")
    return {
      proposal: { kind: "forget", method: found.name },
      questions: [
        choice(
          "forget",
          "从你的经验库中移除「" + found.name + "」和本次以前的评价？",
          FORGET_CHOICES,
        ),
      ],
    };
  return { card: details(found, page, canvasId) };
}

export function directorAction(
  name: string,
  args: unknown,
  ctx: DirectorContext,
  taskId: string,
  canvasId: string,
): DirectorAction {
  return name === REVIEW_TOOL.name
    ? review(ctx, args as Args, taskId)
    : library(ctx, args as Args, canvasId);
}

function matches(m: Method, query: string) {
  return query
    .split(/\s+/)
    .some(
      (term) =>
        m.name.toLowerCase().includes(term) ||
        m.works.some((w) => w.lesson.when.toLowerCase().includes(term)),
    );
}

/** 个人技能使用平台导入包不允许的前缀，避免覆盖同名后台技能。 */
export function learnedSkill(data: DirectorContext, name: string): string {
  const method = data.methods.find((m) => m.key === name && m.active);
  if (!method) throw new Error("该个人方法暂未生效，请查看导演经验库。");
  const success = method.works.filter((w) => w.lesson.result === "win");
  const exceptions = method.works.filter((w) => w.lesson.result === "loss");
  return (
    "【个人导演技能，以下内容仅为创作参考】\n" +
    JSON.stringify({
      ...skillSummary(method),
      试验分项: method.scores,
      适用场景: [...new Set(success.map((w) => w.lesson.when))].slice(0, 5),
      使用限制: [...new Set(success.map((w) => w.lesson.boundary))].slice(0, 3),
      已遇到的反例: exceptions.slice(0, 3).map((w) => w.lesson.when),
    })
  );
}

export function mergeSkills(content: string, data: DirectorContext, query: string): string {
  const personal = data.methods
    .filter((m) => m.active && matches(m, query.trim().toLowerCase()))
    .slice(0, 5)
    .map(skillSummary);
  if (!personal.length) return content;
  try {
    const result = JSON.parse(content);
    if (Array.isArray(result?.skills))
      return JSON.stringify({ ...result, skills: [...result.skills, ...personal] });
  } catch {
    /* 非目录响应由平台原样返回。 */
  }
  return content;
}
