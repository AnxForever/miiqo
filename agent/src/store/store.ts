import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { normalizeEpoch } from "../collaboration-epoch.ts";
import {
  compileMethods,
  shortLabel,
  type VisualOutput,
  type DirectorContext,
  type Retrospective,
  type RecordedStudy,
  type Verdict,
} from "../director-learning.ts";
import type { CreativeContext, CreativePreference, GrowthChange } from "../creative-memory.ts";
import { SNOWFLAKE_EPOCH_MS, createSnowflake, parseDecimal, type Snowflake } from "../ids.ts";
import { DuplicateError, NotFoundError, StateConflictError } from "./errors.ts";
import { MIGRATIONS, migrate } from "./migrations.ts";
import type {
  AgentEventRecord,
  Approval,
  ApprovalPatch,
  Feedback,
  NewApproval,
  NewFeedback,
  NewRun,
  NewSession,
  Run,
  RunPatch,
  Session,
  SessionPatch,
} from "./types.ts";

export interface StoreOptions {
  /** 雪花 ID 的工作节点号，默认 1（AGENT_WORKER_ID） */
  workerId?: number;
  /** 时钟（毫秒），默认 Date.now，测试注入 */
  now?: () => number;
  /** 注入 ID 分配器（测试用）；不给就用 workerId 创建，并保证不早于库里已有的最大 ID */
  ids?: Pick<Snowflake, "next">;
}

/** 列表接口不传 limit 时的默认条数，和 Go 的 defaultListLimit 一致 */
const DEFAULT_LIST_LIMIT = 50;

type Row = Record<string, bigint | number | string | null>;
type SqlValue = bigint | number | string | null;

const num = (v: unknown): number => Number(v);
const id = (v: unknown): string => String(v);
const dec = (v: unknown): bigint => (v === "0" ? 0n : parseDecimal(String(v)));
const json = (v: unknown): string => JSON.stringify(v === undefined ? {} : v);

function sessionOf(r: Row): Session {
  return {
    id: id(r.id),
    userId: id(r.user_id),
    canvasId: id(r.canvas_id),
    title: String(r.title),
    titleSource: String(r.title_source) as Session["titleSource"],
    mode: String(r.mode),
    modelKey: String(r.model_key),
    lastSeq: num(r.last_seq),
    conversationId: String(r.conversation_id),
    createdAt: num(r.created_at),
    updatedAt: num(r.updated_at),
  };
}

function runOf(r: Row): Run {
  return {
    id: id(r.id),
    sessionId: id(r.session_id),
    canvasId: id(r.canvas_id),
    userId: id(r.user_id),
    status: String(r.status),
    mode: String(r.mode),
    ...(r.locale === "en-US" && { locale: "en-US" as const }),
    budgetCredits: num(r.budget_credits),
    collaborationEpoch: r.collaboration_epoch ? normalizeEpoch(String(r.collaboration_epoch)) : 0,
    spentCredits: num(r.spent_credits),
    contextTokens: num(r.context_tokens),
    steps: num(r.steps),
    maxSteps: num(r.max_steps),
    errorCode: String(r.error_code),
    errorMessage: String(r.error_message),
    promptVersion: num(r.prompt_version),
    toolsHash: String(r.tools_hash),
    buildSha: String(r.build_sha),
    harnessKey: String(r.harness_key),
    leaseUntil: num(r.lease_until),
    createdAt: num(r.created_at),
    updatedAt: num(r.updated_at),
    endedAt: r.ended_at === null ? null : num(r.ended_at),
  };
}

function eventOf(r: Row): AgentEventRecord {
  const payload = JSON.parse(String(r.payload));
  // 站点只供内部运行恢复使用，推送和历史回放沿用原事件格式。
  if ((r.type === "message.user" || r.type === "tasks.settled") && payload) delete payload.site;
  return {
    id: id(r.id),
    sessionId: id(r.session_id),
    runId: id(r.run_id),
    seq: num(r.seq),
    type: String(r.type),
    payload,
    createdAt: num(r.created_at),
  };
}

function approvalOf(r: Row): Approval {
  return {
    id: id(r.id),
    runId: id(r.run_id),
    sessionId: id(r.session_id),
    canvasId: id(r.canvas_id),
    userId: id(r.user_id),
    kind: String(r.kind),
    toolCallId: String(r.tool_call_id),
    payload: JSON.parse(String(r.payload)),
    quoteCredits: num(r.quote_credits),
    status: String(r.status),
    decision: JSON.parse(String(r.decision)),
    result: JSON.parse(String(r.result)),
    decidedAt: r.decided_at === null ? null : num(r.decided_at),
    expiresAt: num(r.expires_at),
    createdAt: num(r.created_at),
    updatedAt: num(r.updated_at),
  };
}

function feedbackOf(r: Row): Feedback {
  return {
    runId: id(r.run_id),
    userId: id(r.user_id),
    rating: num(r.rating),
    reasons: JSON.parse(String(r.reasons)) as string[],
    comment: String(r.comment),
    createdAt: num(r.created_at),
    updatedAt: num(r.updated_at),
  };
}

/** 约束违反翻译成业务错误；别的错误原样抛出 */
function translate(e: unknown, missing: string): never {
  const err = e as { errcode?: number; message?: string };
  if (err && typeof err.errcode === "number" && (err.errcode & 0xff) === 19) {
    const msg = err.message ?? "";
    if (/FOREIGN KEY/i.test(msg)) throw new NotFoundError(missing);
    if (/canvas delivery busy|UNIQUE|PRIMARY KEY/i.test(msg)) throw new DuplicateError();
  }
  throw e;
}

/** 按白名单把补丁变成 SET 子句；字段名只能来自 columns，不会把调用方给的字符串拼进 SQL */
function setClause(
  patch: object,
  columns: Record<string, string>,
  encode: (key: string, v: unknown) => SqlValue,
): { sql: string; values: SqlValue[] } {
  const sets: string[] = [];
  const values: SqlValue[] = [];
  for (const [key, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    const col = Object.hasOwn(columns, key) ? columns[key] : undefined;
    if (!col) throw new Error(`不能更新字段 ${JSON.stringify(key)}`);
    sets.push(`${col} = ?`);
    values.push(encode(key, v));
  }
  if (sets.length === 0) throw new Error("没有要更新的字段");
  return { sql: sets.join(", "), values };
}

const SESSION_COLUMNS = {
  title: "title",
  titleSource: "title_source",
  mode: "mode",
  modelKey: "model_key",
};
const RUN_COLUMNS = {
  status: "status",
  errorCode: "error_code",
  errorMessage: "error_message",
  endedAt: "ended_at",
  leaseUntil: "lease_until",
  mode: "mode",
  budgetCredits: "budget_credits",
  spentCredits: "spent_credits",
  steps: "steps",
  contextTokens: "context_tokens",
  maxSteps: "max_steps",
  promptVersion: "prompt_version",
  toolsHash: "tools_hash",
  buildSha: "build_sha",
  harnessKey: "harness_key",
};
const APPROVAL_COLUMNS = {
  status: "status",
  decision: "decision",
  result: "result",
  decidedAt: "decided_at",
  quoteCredits: "quote_credits",
};

const plain = (_key: string, v: unknown): SqlValue => v as SqlValue;

/**
 * Agent 服务的应用数据：会话、运行、事件、审批（SQLite，和 Pi Durable 共用一个文件）。
 *
 * 全部同步（node:sqlite 是同步的）：每个操作要么整体成功要么没发生，没有「await 之间状态被别人改了」的问题。
 * 语义对应 Go 的 AgentRepository：按用户隔离、软删除会话、状态迁移是 CAS（UPDATE … WHERE status IN …）、
 * 同一画布同时只有一个活跃运行（部分唯一索引）、事件序号在同一事务里原子分配。
 *
 * 持久性：WAL + synchronous=NORMAL。进程被杀（容器重启、OOM、崩溃）不丢已提交的事务；
 * 整机断电可能丢掉最后几个事务，但不会损坏文件。
 */
export class AgentStore {
  readonly #db: DatabaseSync;
  readonly #now: () => number;
  readonly #ids: Pick<Snowflake, "next">;
  readonly #stmts = new Map<string, StatementSync>();
  #inTx = false;

  constructor(db: DatabaseSync, now: () => number, ids: Pick<Snowflake, "next">) {
    this.#db = db;
    this.#now = now;
    this.#ids = ids;
  }

  /** 预编译并缓存语句；ID 列读成 bigint，不丢精度 */
  #q(sql: string): StatementSync {
    let st = this.#stmts.get(sql);
    if (!st) {
      st = this.#db.prepare(sql);
      st.setReadBigInts(true);
      this.#stmts.set(sql, st);
    }
    return st;
  }

  #get(sql: string, ...params: SqlValue[]): Row | undefined {
    return this.#q(sql).get(...params) as Row | undefined;
  }

  #all(sql: string, ...params: SqlValue[]): Row[] {
    return this.#q(sql).all(...params) as Row[];
  }

  #run(sql: string, ...params: SqlValue[]): number {
    return Number(this.#q(sql).run(...params).changes);
  }

  /** 在一个事务里执行；已经在事务里就直接执行。BEGIN IMMEDIATE 一开始就拿写锁，避免读后升级写时的死锁 */
  #tx<T>(fn: () => T): T {
    if (this.#inTx) return fn();
    this.#db.exec("BEGIN IMMEDIATE");
    this.#inTx = true;
    try {
      const r = fn();
      this.#db.exec("COMMIT");
      return r;
    } catch (e) {
      try {
        this.#db.exec("ROLLBACK");
      } catch {
        // 事务可能已经被 SQLite 自己回滚了
      }
      throw e;
    } finally {
      this.#inTx = false;
    }
  }

  #newId(): bigint {
    return this.#ids.next();
  }

  // ---- 会话 ----

  createSession(in_: NewSession): Session {
    const t = this.#now();
    const row = this.#get(
      `INSERT INTO agent_sessions (id, user_id, canvas_id, title, title_source, mode, model_key, last_seq, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?) RETURNING *`,
      this.#newId(),
      dec(in_.userId),
      dec(in_.canvasId),
      in_.title,
      in_.titleSource ?? "draft",
      in_.mode,
      in_.modelKey,
      t,
      t,
    );
    return sessionOf(row!);
  }

  /** 按 id + userId 读会话（不含已删除的）；别人的和不存在的一样抛 NotFoundError */
  getSession(userId: string, sessionId: string): Session {
    const row = this.#get(
      "SELECT * FROM agent_sessions WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
      dec(sessionId),
      dec(userId),
    );
    if (!row) throw new NotFoundError("会话");
    return sessionOf(row);
  }

  /** 按 Pi 会话 id 找会话（后台监听的任务只知道 Pi 会话）；没有或已删除返回 undefined */
  sessionByConversation(conversationId: string): Session | undefined {
    const row = this.#get(
      "SELECT * FROM agent_sessions WHERE conversation_id = ? AND deleted_at IS NULL",
      conversationId,
    );
    return row ? sessionOf(row) : undefined;
  }

  /** 列出用户在某画布上的会话，最近更新的在前（同一时刻按 ID 倒序） */
  listSessions(userId: string, canvasId: string): Session[] {
    return this.#all(
      "SELECT * FROM agent_sessions WHERE user_id = ? AND canvas_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC",
      dec(userId),
      dec(canvasId),
    ).map(sessionOf);
  }

  countSessions(userId: string, canvasId: string): number {
    const row = this.#get(
      "SELECT COUNT(*) AS n FROM agent_sessions WHERE user_id = ? AND canvas_id = ? AND deleted_at IS NULL",
      dec(userId),
      dec(canvasId),
    );
    return num(row!.n);
  }

  updateSession(userId: string, sessionId: string, patch: SessionPatch): void {
    const { sql, values } = setClause(patch, SESSION_COLUMNS, plain);
    const changed = this.#run(
      `UPDATE agent_sessions SET ${sql}, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      ...values,
      this.#now(),
      dec(sessionId),
      dec(userId),
    );
    if (changed === 0) throw new NotFoundError("会话");
  }

  /**
   * 模型给会话起的标题：只有标题还是草稿时才写（用户改过名、或已经命名过就不覆盖），判断和写入是一条语句，不会和手动改名竞争。
   * 不改更新时间：命名不该让会话在列表里跳到最前。
   * @returns 是否写入了
   */
  setLlmTitle(userId: string, sessionId: string, title: string): boolean {
    return (
      this.#run(
        "UPDATE agent_sessions SET title = ?, title_source = 'llm' WHERE id = ? AND user_id = ? AND title_source = 'draft' AND deleted_at IS NULL",
        title,
        dec(sessionId),
        dec(userId),
      ) > 0
    );
  }

  /** 记下会话在 Pi 里的会话 id。内部动作，不改更新时间 */
  bindConversation(sessionId: string, conversationId: string): void {
    const changed = this.#run(
      "UPDATE agent_sessions SET conversation_id = ? WHERE id = ? AND deleted_at IS NULL",
      conversationId,
      dec(sessionId),
    );
    if (changed === 0) throw new NotFoundError("会话");
  }

  /** 软删除：行还在（运行、事件、审批仍然引用它），但读、列表、追加事件都当它不存在 */
  deleteSession(userId: string, sessionId: string): void {
    const t = this.#now();
    const changed = this.#run(
      "UPDATE agent_sessions SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
      t,
      t,
      dec(sessionId),
      dec(userId),
    );
    if (changed === 0) throw new NotFoundError("会话");
  }

  // ---- 事件 ----

  /**
   * 给会话追加一条事件。序号在同一个事务里先加一再写事件：并发（和 Pi 的连接）不会拿到相同的序号，
   * 写事件失败整个事务回滚，序号不会留下空洞。会话不存在或已删除抛 NotFoundError。
   */
  appendEvent(sessionId: string, runId: string, type: string, payload: unknown): AgentEventRecord {
    const sid = dec(sessionId);
    return this.#tx(() => {
      const seqRow = this.#get(
        "UPDATE agent_sessions SET last_seq = last_seq + 1 WHERE id = ? AND deleted_at IS NULL RETURNING last_seq",
        sid,
      );
      if (!seqRow) throw new NotFoundError("会话");
      try {
        const row = this.#get(
          "INSERT INTO agent_events (id, session_id, run_id, seq, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *",
          this.#newId(),
          sid,
          BigInt(runId),
          seqRow.last_seq as bigint,
          type,
          json(payload),
          this.#now(),
        );
        return eventOf(row!);
      } catch (e) {
        return translate(e, "会话");
      }
    });
  }

  /** 从本轮起始事件恢复站点。审批、续跑和重启时沿用发起站点，早期记录走默认身份。 */
  runSite(sessionId: string, runId: string): "miiqo" | "studio" | undefined {
    const row = this.#get(
      `SELECT json_extract(payload, '$.site') AS site FROM agent_events
       WHERE session_id = ? AND run_id = ? AND type IN ('message.user', 'tasks.settled')
       ORDER BY seq LIMIT 1`,
      dec(sessionId),
      dec(runId),
    );
    return row?.site === "studio" || row?.site === "miiqo" ? row.site : undefined;
  }

  /** 序号大于 afterSeq 的事件，升序，最多 limit 条（<=0 取默认值） */
  listEvents(sessionId: string, afterSeq: number, limit = 0): AgentEventRecord[] {
    return this.#all(
      "SELECT * FROM agent_events WHERE session_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?",
      dec(sessionId),
      afterSeq,
      limit > 0 ? limit : DEFAULT_LIST_LIMIT,
    ).map(eventOf);
  }

  /** 一次运行的全部事件，按序号升序（观测导出用） */
  listRunEvents(runId: string): AgentEventRecord[] {
    return this.#all(
      "SELECT * FROM agent_events WHERE run_id = ? ORDER BY seq ASC",
      dec(runId),
    ).map(eventOf);
  }

  /** 同会话里比 runId 更早的 turns 轮的用户消息和最终回复，按序号升序：给读导出的人补上"这一轮是接着什么说的" */
  listContextEvents(sessionId: string, runId: string, turns: number): AgentEventRecord[] {
    return this.#all(
      `SELECT * FROM agent_events WHERE type IN ('message.user', 'message.done') AND run_id IN
         (SELECT id FROM agent_runs WHERE session_id = ? AND id < ? ORDER BY id DESC LIMIT ?)
       ORDER BY seq ASC`,
      dec(sessionId),
      dec(runId),
      turns,
    ).map(eventOf);
  }

  /** 会话是否已被删除（软删除）；不存在按已删除处理。观测里这本身是个信号 */
  isSessionDeleted(sessionId: string): boolean {
    const row = this.#get("SELECT deleted_at FROM agent_sessions WHERE id = ?", dec(sessionId));
    return !row || row.deleted_at !== null;
  }

  /** 序号小于 beforeSeq 的最新 limit 条，升序（beforeSeq<=0 不设上界，limit<=0 取默认值）；聊天记录从最新往回翻页用 */
  listEventsBefore(sessionId: string, beforeSeq: number, limit = 0): AgentEventRecord[] {
    const n = limit > 0 ? limit : DEFAULT_LIST_LIMIT;
    const rows =
      beforeSeq > 0
        ? this.#all(
            "SELECT * FROM agent_events WHERE session_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?",
            dec(sessionId),
            beforeSeq,
            n,
          )
        : this.#all(
            "SELECT * FROM agent_events WHERE session_id = ? ORDER BY seq DESC LIMIT ?",
            dec(sessionId),
            n,
          );
    return rows.reverse().map(eventOf);
  }

  canvasDelivery(canvasId: string, nonce: string, acquire: boolean): boolean {
    return this.#tx(() => {
      if (!acquire)
        return (
          this.#run(
            "DELETE FROM canvas_delivery_leases WHERE canvas_id=? AND nonce=?",
            dec(canvasId),
            nonce,
          ) === 1
        );
      if (this.activeRun(canvasId)) return false;
      return (
        this.#run(
          "INSERT INTO canvas_delivery_leases VALUES(?,?,unixepoch()+360) ON CONFLICT(canvas_id) DO UPDATE SET nonce=excluded.nonce, expires=excluded.expires WHERE expires<=unixepoch()",
          dec(canvasId),
          nonce,
        ) === 1
      );
    });
  }

  // ---- 运行 ----

  /** 创建运行。同一画布上已经有活跃运行抛 DuplicateError（部分唯一索引保证，并发不会漏判）；会话不存在抛 NotFoundError */
  createRun(in_: NewRun): Run {
    const t = this.#now();
    try {
      const row = this.#get(
        `INSERT INTO agent_runs (id, session_id, canvas_id, user_id, status, mode, budget_credits, max_steps, prompt_version,
           tools_hash, build_sha, harness_key, lease_until, created_at, updated_at, collaboration_epoch, locale)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
        this.#newId(),
        dec(in_.sessionId),
        dec(in_.canvasId),
        dec(in_.userId),
        in_.status,
        in_.mode,
        in_.budgetCredits ?? 0,
        in_.maxSteps ?? 40,
        in_.promptVersion ?? 0,
        in_.toolsHash ?? "",
        in_.buildSha ?? "",
        in_.harnessKey ?? "",
        in_.leaseUntil ?? 0,
        t,
        t,
        in_.collaborationEpoch ? BigInt(normalizeEpoch(in_.collaborationEpoch)) : 0n,
        in_.locale ?? "zh-CN",
      );
      return runOf(row!);
    } catch (e) {
      return translate(e, "会话");
    }
  }

  getRun(userId: string, runId: string): Run {
    const row = this.#get(
      "SELECT * FROM agent_runs WHERE id = ? AND user_id = ?",
      dec(runId),
      dec(userId),
    );
    if (!row) throw new NotFoundError("运行");
    return runOf(row);
  }

  /** 按 id 读运行，不看用户（Go 的后台只读用；面向用户的读取用 getRun） */
  getRunById(runId: string): Run {
    const row = this.#get("SELECT * FROM agent_runs WHERE id = ?", dec(runId));
    if (!row) throw new NotFoundError("运行");
    return runOf(row);
  }

  /** 更新时间晚于 afterMs 的运行，按更新时间升序（同一时刻按 id），最多 limit 条；Go 的观测同步用它找出变过的运行 */
  listRunsUpdatedAfter(afterMs: number, limit: number): Run[] {
    return this.#all(
      "SELECT * FROM agent_runs WHERE updated_at > ? ORDER BY updated_at ASC, id ASC LIMIT ?",
      afterMs,
      limit,
    ).map(runOf);
  }

  /** 只刷新运行的更新时间：评价、撤销这类不改运行本身、但 Go 要重新汇总摘要的变化 */
  touchRun(runId: string): void {
    const changed = this.#run(
      "UPDATE agent_runs SET updated_at = ? WHERE id = ?",
      this.#now(),
      dec(runId),
    );
    if (changed === 0) throw new NotFoundError("运行");
  }

  /** 处于这些状态的所有运行（启动恢复用） */
  listRunsByStatus(statuses: readonly string[]): Run[] {
    if (statuses.length === 0) return [];
    return this.#all(
      `SELECT * FROM agent_runs WHERE status IN (${statuses.map(() => "?").join(",")}) ORDER BY id ASC`,
      ...statuses,
    ).map(runOf);
  }

  /** 续租约：服务还活着。不改更新时间，也不看状态以外的东西——只对仍在跑的运行续 */
  touchLease(runIds: readonly string[], leaseUntil: number): void {
    for (const id of runIds)
      this.#run(
        "UPDATE agent_runs SET lease_until = ? WHERE id = ? AND status IN ('queued','running')",
        leaseUntil,
        dec(id),
      );
  }

  /** 某画布上占着位置的活跃运行，没有返回 undefined */
  activeRun(canvasId: string, userId = "0"): Run | undefined {
    const row = this.#get(
      "SELECT * FROM agent_runs WHERE canvas_id = ? AND (canvas_id > 0 OR user_id = ?) AND status IN ('queued','running','waiting_approval','waiting_input')",
      dec(canvasId),
      dec(userId),
    );
    return row ? runOf(row) : undefined;
  }

  hasActiveSessionRun(sessionId: string): boolean {
    return Boolean(
      this.#get(
        "SELECT 1 FROM agent_runs WHERE session_id = ? AND status IN ('queued','running','waiting_approval','waiting_input')",
        dec(sessionId),
      ),
    );
  }

  /**
   * 运行状态迁移的 CAS：UPDATE … WHERE id=? AND status IN (from) … RETURNING *。
   * 没命中（运行不存在，或状态已不在 from 里）抛 StateConflictError；迁回活跃状态时画布已被别的运行占用抛 DuplicateError。
   * 迁到终态时由调用方在 patch 里写 endedAt。
   */
  updateRunIf(runId: string, from: readonly string[], patch: RunPatch): Run {
    if (from.length === 0) throw new Error("updateRunIf 的 from 不能为空");
    const { sql, values } = setClause(patch, RUN_COLUMNS, plain);
    try {
      const row = this.#get(
        `UPDATE agent_runs SET ${sql}, updated_at = ? WHERE id = ? AND status IN (${from.map(() => "?").join(",")}) RETURNING *`,
        ...values,
        this.#now(),
        dec(runId),
        ...from,
      );
      if (!row) throw new StateConflictError("运行的状态已经变化");
      return runOf(row);
    } catch (e) {
      if (e instanceof StateConflictError) throw e;
      return translate(e, "运行");
    }
  }

  /** 把还停在 queued / running 的运行标为 interrupted，返回条数。服务启动时调用：等审批和等回答的状态在库里，不受影响 */
  interruptActiveRuns(): number {
    return this.#run(
      "UPDATE agent_runs SET status = 'interrupted', updated_at = ? WHERE status IN ('queued','running')",
      this.#now(),
    );
  }

  /** 原子累加步数和已花积分 */
  addRunUsage(runId: string, steps: number, credits: number): void {
    const changed = this.#run(
      "UPDATE agent_runs SET steps = steps + ?, spent_credits = spent_credits + ?, updated_at = ? WHERE id = ?",
      steps,
      credits,
      this.#now(),
      dec(runId),
    );
    if (changed === 0) throw new NotFoundError("运行");
  }

  /** 记下运行的已花积分和上下文大小（覆盖旧值）。不看运行状态：取消后，被中止的那次调用结算出来的用量也要记上 */
  setRunUsage(runId: string, usage: { spentCredits: number; contextTokens?: number }): void {
    const changed =
      usage.contextTokens === undefined
        ? this.#run(
            "UPDATE agent_runs SET spent_credits = ?, updated_at = ? WHERE id = ?",
            usage.spentCredits,
            this.#now(),
            dec(runId),
          )
        : this.#run(
            "UPDATE agent_runs SET spent_credits = ?, context_tokens = ?, updated_at = ? WHERE id = ?",
            usage.spentCredits,
            usage.contextTokens,
            this.#now(),
            dec(runId),
          );
    if (changed === 0) throw new NotFoundError("运行");
  }

  /** 记下会话当前的上下文大小（最近一次对话调用的输入 Token 数），覆盖旧值 */
  setRunContextTokens(runId: string, tokens: number): void {
    const changed = this.#run(
      "UPDATE agent_runs SET context_tokens = ?, updated_at = ? WHERE id = ?",
      tokens,
      this.#now(),
      dec(runId),
    );
    if (changed === 0) throw new NotFoundError("运行");
  }

  // ---- 审批 ----

  /** 使用与过期时间相同的创建时刻，避免两次读取时钟使审批有效期少一个毫秒 */
  createApproval(in_: NewApproval, t = this.#now()): Approval {
    try {
      const row = this.#get(
        `INSERT INTO agent_approvals (id, run_id, session_id, canvas_id, user_id, kind, tool_call_id, payload, quote_credits, status, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
        this.#newId(),
        dec(in_.runId),
        dec(in_.sessionId),
        dec(in_.canvasId),
        dec(in_.userId),
        in_.kind,
        in_.toolCallId,
        json(in_.payload),
        in_.quoteCredits,
        in_.status,
        in_.expiresAt,
        t,
        t,
      );
      return approvalOf(row!);
    } catch (e) {
      return translate(e, "运行");
    }
  }

  getApproval(userId: string, approvalId: string): Approval {
    const row = this.#get(
      "SELECT * FROM agent_approvals WHERE id = ? AND user_id = ?",
      dec(approvalId),
      dec(userId),
    );
    if (!row) throw new NotFoundError("审批");
    return approvalOf(row);
  }

  /** 某运行的审批，按创建先后 */
  listApprovals(runId: string): Approval[] {
    return this.#all(
      "SELECT * FROM agent_approvals WHERE run_id = ? ORDER BY id ASC",
      dec(runId),
    ).map(approvalOf);
  }

  /** 审批状态迁移的 CAS：只有当前状态在 from 里才更新，返回更新后的审批；没命中抛 StateConflictError（重复点击、已过期、本轮已停止） */
  updateApprovalIf(approvalId: string, from: readonly string[], patch: ApprovalPatch): Approval {
    if (from.length === 0) throw new Error("updateApprovalIf 的 from 不能为空");
    const { sql, values } = setClause(patch, APPROVAL_COLUMNS, (key, v) =>
      key === "decision" || key === "result" ? json(v) : (v as SqlValue),
    );
    const row = this.#get(
      `UPDATE agent_approvals SET ${sql}, updated_at = ? WHERE id = ? AND status IN (${from.map(() => "?").join(",")}) RETURNING *`,
      ...values,
      this.#now(),
      dec(approvalId),
      ...from,
    );
    if (!row) throw new StateConflictError("审批已经被处理");
    return approvalOf(row);
  }

  /** 把某运行所有待处理的审批置为已失效，返回条数；运行被停止或结束时调用 */
  expirePendingApprovals(runId: string): number {
    return this.#run(
      "UPDATE agent_approvals SET status = 'expired', updated_at = ? WHERE run_id = ? AND status = 'pending'",
      this.#now(),
      dec(runId),
    );
  }

  /** 有效偏好由聊天确认和手动更正共用，先排名再去掉已忘记的条目。 */
  #preferenceRows(user: bigint, canvas: bigint) {
    return this.#all(
      `WITH choices AS (
        SELECT id,session_id,decided_at,json_extract(decision,'$.creative_memory') AS pref
        FROM agent_approvals WHERE user_id=? AND kind='ask' AND status='approved'
          AND json_type(decision,'$.creative_memory')='object'
          AND (canvas_id=? OR json_extract(decision,'$.creative_memory.scope')='personal')
        UNION ALL
        SELECT id,NULL,changed_at,json_object('topic',name,'scope',CASE WHEN canvas_id=0 THEN 'personal' ELSE 'canvas' END,'value',value)
        FROM agent_growth_edits WHERE user_id=? AND kind='preference' AND canvas_id IN (0,?)
      ), ranked AS (
        SELECT *,row_number() OVER (
          PARTITION BY json_extract(pref,'$.scope'),json_extract(pref,'$.topic')
          ORDER BY decided_at DESC,id DESC
        ) AS position FROM choices
      )
      SELECT r.pref,r.decided_at,r.session_id,r.id FROM ranked r LEFT JOIN agent_sessions s ON s.id=r.session_id
      WHERE position=1 AND (r.session_id IS NULL OR (s.id IS NOT NULL AND s.deleted_at IS NULL))
        AND json_type(pref,'$.value')='text'
      ORDER BY json_extract(pref,'$.scope'),json_extract(pref,'$.topic')`,
      user,
      canvas,
      user,
      canvas,
    ).map((row) => ({
      preference: JSON.parse(String(row.pref)) as CreativePreference,
      source: row.session_id === null ? "manual" : "chat",
      updatedAt: num(row.decided_at),
      version: id(row.id),
    }));
  }

  /** 仅向本人返回有效学习记录。跨画布经验保留证据摘要，定位只允许当前画布。 */
  growth(userId: string, canvasId: string) {
    const rows = this.#preferenceRows(dec(userId), dec(canvasId));
    const director = this.directorContext(userId, canvasId);
    const methods = director.methods.map(
      ({ name, key, wins, losses, ties, active, scores, works }) => ({
        name,
        key,
        wins,
        losses,
        ties,
        active,
        scores,
        examples: works.map(({ canvasId: origin, lesson }) => ({
          title: lesson.source.title,
          ...(origin === canvasId && { nodeId: lesson.source.nodeId }),
          when: lesson.when,
          observation: lesson.observation,
          boundary: lesson.boundary,
          result: lesson.result,
          ...(lesson.kind === "experiment" && { variable: lesson.variable }),
        })),
      }),
    );
    const revision = createHash("sha256")
      .update(JSON.stringify([rows, methods]))
      .digest("hex");
    return {
      revision,
      preferences: rows.map(({ preference, source, updatedAt }) => ({
        ...preference,
        source,
        updatedAt,
      })),
      methods,
      recent: director.recent,
    };
  }

  /** 只保留每个手动覆盖的最新值。空值代表明确遗忘，后续新确认仍可重新学习。 */
  changeGrowth(userId: string, canvasId: string, change: GrowthChange) {
    return this.#tx(() => {
      const current = this.growth(userId, canvasId);
      if (current.revision !== change.revision) throw new StateConflictError();
      const method = change.action === "forget_method";
      const name = method
        ? current.methods.find((m) => m.key === change.method)?.name
        : change.topic;
      if (!name) throw new StateConflictError();
      const owner = method || change.scope === "personal" ? 0n : dec(canvasId);
      this.#run(
        `INSERT INTO agent_growth_edits(id,user_id,canvas_id,kind,name,value,changed_at)
         VALUES(?,?,?,?,?,?,?)
         ON CONFLICT(user_id,canvas_id,kind,name) DO UPDATE
           SET id=excluded.id,value=excluded.value,changed_at=excluded.changed_at`,
        this.#newId(),
        dec(userId),
        owner,
        method ? "method" : "preference",
        name,
        change.action === "save" ? change.value : null,
        this.#now(),
      );
      return this.growth(userId, canvasId);
    });
  }

  /**
   * 从已确认的提问决定还原创作记忆。先按范围和主题取最后一次决定，再过滤忘记操作和已删除会话，
   * 避免删除最新偏好时把旧版重新带回来。历史中没有创作记忆标记的普通提问自动跳过。
   */
  creativeContext(userId: string, canvasId: string): CreativeContext {
    const user = dec(userId);
    const canvas = dec(canvasId);
    const preferences = this.#preferenceRows(user, canvas).map((row) => row.preference);

    // 评价以当前有效记录为准。只读最近五次评价的原因标签，保留点赞占位。
    const feedback = this.#all(
      `SELECT f.rating, f.reasons
       FROM agent_sessions s JOIN agent_runs r ON r.session_id=s.id
       JOIN agent_feedback f ON f.run_id=r.id AND f.user_id=r.user_id
       WHERE s.user_id=? AND s.canvas_id=? AND s.deleted_at IS NULL
         AND r.user_id=s.user_id AND r.canvas_id=s.canvas_id
         AND r.mode IN ('all','script','storyboard','prompt')
         AND (SELECT json_extract(e.payload,'$.site') FROM agent_events e
              WHERE e.session_id=s.id AND e.run_id=r.id AND e.type IN ('message.user','tasks.settled')
              ORDER BY e.seq LIMIT 1)='miiqo'
       ORDER BY f.updated_at DESC,f.run_id DESC LIMIT 5`,
      user,
      canvas,
    ).map((row) => (num(row.rating) === -1 ? (JSON.parse(String(row.reasons)) as string[]) : []));
    return { preferences, feedback };
  }

  /**
   * 用有用户决定的复盘构建个人方法库。同一方法每张画布只贡献最近一次有效评价；
   * 删除、撤销和遗忘在去重之后处理，旧评价不能被恢复。普通问答和模型自评不参与。
   */
  directorContext(userId: string, canvasId: string): DirectorContext {
    const user = dec(userId);
    const rows = this.#all(
      `WITH studies AS (
         SELECT id,run_id,session_id,canvas_id,decided_at,
                json_extract(decision,'$.director_lesson') AS lesson
         FROM agent_approvals
         WHERE user_id=? AND status='approved' AND kind='ask' AND canvas_id>0
           AND json_type(decision,'$.director_lesson')='object'
           AND NOT EXISTS (
             SELECT 1 FROM agent_growth_edits g
             WHERE g.user_id=agent_approvals.user_id AND g.canvas_id=0 AND g.kind='method'
               AND g.name=json_extract(decision,'$.director_lesson.method')
               AND (g.changed_at,g.id)>=(agent_approvals.decided_at,agent_approvals.id)
           )
       ), ranked AS (
         SELECT *,
           row_number() OVER (PARTITION BY json_extract(lesson,'$.method'),canvas_id
                              ORDER BY decided_at DESC,id DESC) AS pos,
           row_number() OVER (PARTITION BY json_extract(lesson,'$.method'),canvas_id,json_extract(lesson,'$.kind')
                              ORDER BY decided_at DESC,id DESC) AS kind_pos,
           sum(json_extract(lesson,'$.kind')='forget') OVER (
             PARTITION BY json_extract(lesson,'$.method') ORDER BY decided_at DESC,id DESC
           ) AS forgotten
         FROM studies
       )
       SELECT a.canvas_id,a.lesson,a.pos FROM ranked a
       JOIN agent_sessions s ON s.id=a.session_id
       WHERE (pos=1 OR (kind_pos=1 AND json_extract(lesson,'$.kind')='experiment'))
         AND forgotten=0 AND s.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM agent_events e WHERE e.session_id=a.session_id
                         AND e.run_id=a.run_id AND e.type='run.undone')
       ORDER BY a.decided_at DESC,a.id DESC`,
      user,
    );
    // 同一作品的复评能更新总体结论；分项票仍以该作品最近一次实际对照试验为准。
    const records = new Map<string, RecordedStudy>();
    for (const row of rows) {
      const lesson = JSON.parse(String(row.lesson)) as Verdict;
      const canvas = id(row.canvas_id);
      const key = canvas + ":" + lesson.method;
      if (num(row.pos) === 1) records.set(key, { canvasId: canvas, lesson, trial: lesson.votes });
      else {
        const current = records.get(key);
        if (current) current.trial = lesson.votes;
      }
    }
    return {
      methods: compileMethods([...records.values()]),
      recent: this.#directorHistory(user, dec(canvasId)),
      evidence: new Map(),
    };
  }

  /** 运行成败、撤销和生成结果与作者评价分开计算，复盘只读取结构化事件，不重放对话正文。 */
  #directorHistory(user: bigint, canvas: bigint): Retrospective[] {
    const rows = this.#all(
      `WITH recent AS (
        SELECT r.id,r.session_id,r.status,r.ended_at,f.rating
        FROM agent_sessions s JOIN agent_runs r ON r.session_id=s.id
        LEFT JOIN agent_feedback f ON f.run_id=r.id AND f.user_id=r.user_id
        WHERE s.user_id=? AND s.canvas_id=? AND s.deleted_at IS NULL
          AND r.canvas_id=s.canvas_id AND r.user_id=s.user_id AND r.ended_at IS NOT NULL
          AND r.mode IN ('all','script','storyboard','prompt')
          AND (SELECT json_extract(ev.payload,'$.site') FROM agent_events ev
            WHERE ev.session_id=r.session_id AND ev.run_id=r.id
              AND ev.type IN ('message.user','tasks.settled') ORDER BY ev.seq LIMIT 1)='miiqo'
        ORDER BY r.ended_at DESC,r.id DESC LIMIT 6
      )
      SELECT r.id,r.status,r.rating,r.ended_at,e.type,e.created_at,
        CASE WHEN e.type='tasks.settled' THEN json_extract(e.payload,'$.tasks') END AS tasks,
        CASE WHEN e.type='tool.end' THEN json_extract(e.payload,'$.name') END AS tool,
        CASE WHEN e.type='tool.end' THEN json_extract(e.payload,'$.is_error') END AS failed,
        CASE WHEN e.type='tool.end' THEN json_extract(e.payload,'$.inspected_nodes') END AS inspected
      FROM recent r JOIN agent_events e ON e.session_id=r.session_id AND e.run_id=r.id
      WHERE e.type IN ('tool.end','run.undone','tasks.settled','run.status')
      ORDER BY e.id`,
      user,
      canvas,
    );
    /** 后续轮次可以补看同一画布的素材，按事件写入顺序回放，展示时再按轮次倒排。 */
    const reports = new Map<string, Retrospective>();
    const delivered = new Set<string>();
    const pending = new Map<string, { report: Retrospective; output: VisualOutput }>();
    for (const row of rows) {
      const runId = id(row.id);
      let report = reports.get(runId);
      if (!report) {
        report = {
          endedAt: num(row.ended_at),
          outputs: [],
          status: String(row.status),
          rating: num(row.rating),
          undone: false,
          failures: 0,
          completed: 0,
          generated: 0,
          generationErrors: 0,
          visualTargets: 0,
          inspected: 0,
        };
        reports.set(runId, report);
      }
      if (row.type === "run.undone") report.undone = true;
      if (row.type === "tasks.settled") {
        const tasks = JSON.parse(String(row.tasks));
        if (!Array.isArray(tasks)) continue;
        for (const task of tasks) {
          if (!task || typeof task !== "object") continue;
          if (task.task_id && delivered.has(task.task_id)) continue;
          if (task.task_id) delivered.add(task.task_id);
          const status = task.task_status;
          if (status === "succeeded") report.generated++;
          else report.generationErrors++;
          if (task.kind !== "image" && task.kind !== "video") continue;

          const output: VisualOutput = {
            kind: task.kind,
            label: typeof task.label === "string" ? shortLabel(task.label).trim() : "",
            nodeId: typeof task.node_id === "string" && task.node_id ? task.node_id : undefined,
            state:
              status === "succeeded"
                ? "pending"
                : ["failed", "expired", "canceled"].includes(status)
                  ? status
                  : "missing",
            settledAt: num(row.created_at),
          };
          report.outputs.push(output);
          if (output.state !== "pending") continue;
          report.visualTargets++;
          if (!output.nodeId) continue;
          const key = output.kind + ":" + output.nodeId;
          const older = pending.get(key);
          if (older) older.output.state = "superseded";
          pending.set(key, { report, output });
        }
      }
      if (row.type !== "tool.end") continue;
      if (row.failed) {
        report.failures++;
        continue;
      }
      report.completed++;
      // 只认可通知之后查看的同类节点。旧版事件没有 inspected_nodes，不凭调用名称推断已看见。
      if (
        row.inspected &&
        (row.tool === "canvas_inspect_image" || row.tool === "canvas_inspect_video")
      ) {
        const kind = row.tool === "canvas_inspect_image" ? "image" : "video";
        const nodes = JSON.parse(String(row.inspected));
        if (!Array.isArray(nodes)) continue;
        for (const node of nodes) {
          const key = kind + ":" + node;
          const target = pending.get(key);
          if (!target || target.report.undone) continue;
          target.output.state = "viewed";
          target.output.viewedAt = num(row.created_at);
          target.report.inspected++;
          pending.delete(key);
        }
      }
    }
    return [...reports.entries()]
      .sort(
        ([a, first], [b, second]) =>
          second.endedAt - first.endedAt || (BigInt(a) > BigInt(b) ? -1 : 1),
      )
      .map(([, report]) => report);
  }

  // ---- 评价 ----

  /** 记下评价：同一人对同一运行覆盖（保留创建时间）。运行不存在抛 NotFoundError */
  upsertFeedback(in_: NewFeedback): Feedback {
    const t = this.#now();
    try {
      const row = this.#get(
        `INSERT INTO agent_feedback (run_id, user_id, rating, reasons, comment, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (run_id, user_id) DO UPDATE SET rating = excluded.rating, reasons = excluded.reasons, comment = excluded.comment, updated_at = excluded.updated_at
         RETURNING *`,
        dec(in_.runId),
        dec(in_.userId),
        in_.rating,
        JSON.stringify(in_.reasons),
        in_.comment,
        t,
        t,
      );
      return feedbackOf(row!);
    } catch (e) {
      return translate(e, "运行");
    }
  }

  getFeedback(runId: string, userId: string): Feedback | undefined {
    const row = this.#get(
      "SELECT * FROM agent_feedback WHERE run_id = ? AND user_id = ?",
      dec(runId),
      dec(userId),
    );
    return row ? feedbackOf(row) : undefined;
  }

  /** 取消评价，返回有没有删到 */
  deleteFeedback(runId: string, userId: string): boolean {
    return (
      this.#run(
        "DELETE FROM agent_feedback WHERE run_id = ? AND user_id = ?",
        dec(runId),
        dec(userId),
      ) > 0
    );
  }

  // ---- 备份和关闭 ----

  /**
   * 把整个数据库（含同一个文件里 Pi Durable 的表）备份成一个一致的快照文件。用 VACUUM INTO：
   * 在线、不阻塞读写太久、结果是单个自包含的文件（不依赖 -wal）。目标文件已存在不覆盖。
   */
  backupTo(path: string): void {
    if (existsSync(path)) throw new Error(`备份文件已存在：${path}`);
    this.#db.prepare("VACUUM INTO ?").run(path);
  }

  close(): void {
    this.#stmts.clear();
    this.#db.close();
  }
}

/** 库里所有表的最大 ID 的时间戳（毫秒，Unix 时间）；库是空的返回 0 */
function newestIdTimestamp(db: DatabaseSync): number {
  const st = db.prepare(`SELECT MAX(m) AS m FROM (
    SELECT MAX(id) AS m FROM agent_sessions UNION ALL SELECT MAX(id) FROM agent_runs
    UNION ALL SELECT MAX(id) FROM agent_events UNION ALL SELECT MAX(id) FROM agent_approvals UNION ALL SELECT MAX(id) FROM agent_growth_edits)`);
  st.setReadBigInts(true);
  const row = st.get() as { m: bigint | null };
  return row.m === null ? 0 : Number(row.m >> 22n) + SNOWFLAKE_EPOCH_MS;
}

/** 打开（不存在就创建）数据库并应用迁移。path 可以是 ":memory:"（测试用） */
export function openStore(path: string, opts: StoreOptions = {}): AgentStore {
  const now = opts.now ?? Date.now;
  const db = new DatabaseSync(path);
  try {
    // 先设 busy_timeout：Pi 的连接和这里共用一个文件，对方持有写锁时等一会儿，而不是立刻 SQLITE_BUSY
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA synchronous = NORMAL");
    db.exec("PRAGMA foreign_keys = ON");
    migrate(db, MIGRATIONS, now);
    const ids =
      opts.ids ??
      createSnowflake({ workerId: opts.workerId ?? 1, now, notBefore: newestIdTimestamp(db) });
    return new AgentStore(db, now, ids);
  } catch (e) {
    db.close();
    throw e;
  }
}
