import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BookHeart, Columns2 } from "lucide-react";
import type {
  AgentAskDecidedAnswer,
  AgentApprovalDto,
  AgentAskPayload,
  AgentAskQuestion,
} from "@/api/agent/type";
import type { AgentController } from "@/hooks/use-agent-controller";
import {
  answeredCount,
  buildAskDecision,
  canSubmit,
  emptyDraft,
  type AskDraft,
} from "@/utils/agent/ask";
import { cn } from "@/lib/utils";

const dimensions = ["story", "composition", "emotion", "pace", "overall"] as const;
// i18n-ignore: V4 的投票值是服务端协议字段，显示翻译时仍须原样返回。
const votes = ["A", "B", "相当", "无法判断"] as const;

type MemoryPayload = AgentAskPayload & {
  creative_memory?: { value: string | null; canvas?: string; personal?: string };
};

/** 验证协议形状后才启用专用表单。通用提问可以有相同题号、追问或自填项。 */
export function directorForm(payload: AgentAskPayload): "trial" | "memory" | undefined {
  const qs = payload.questions;
  if (
    !qs?.length ||
    qs.some(
      (q) =>
        q.kind !== "choice" ||
        !q.required ||
        q.multi ||
        q.allow_custom ||
        !q.options?.length ||
        q.options.some((o) => o.follow),
    )
  )
    return;
  if (
    qs.length === dimensions.length &&
    qs.every(
      (q, i) =>
        q.id === dimensions[i] &&
        q.options!.length === votes.length &&
        q.options!.every((o, j) => o.label === votes[j]),
    )
  )
    return "trial";
  const proposal = (payload as MemoryPayload).creative_memory;
  if (qs.length !== 1 || qs[0].id !== "creative_preference" || !proposal) return;
  const labels = qs[0].options!.map((o) => o.label);
  const scopes = [proposal.canvas, proposal.personal].filter((s) => typeof s === "string" && s);
  if (
    scopes.length &&
    labels.length === scopes.length + 1 &&
    scopes.every((s) => labels.includes(s!)) &&
    (proposal.value === null || typeof proposal.value === "string")
  )
    return "memory";
}

type Props = { approval: AgentApprovalDto; ctl: AgentController; kind: "trial" | "memory" };

/** 卡片只负责收集偏好范围和投票。原版、试验版和结论只从服务端结果读取。 */
export function DirectorForm({ approval, ctl, kind }: Props) {
  const { t } = useTranslation("agent");
  const key = useId();
  const payload = approval.payload as MemoryPayload;
  const qs = payload.questions!;
  const [drafts, setDrafts] = useState<Record<string, AskDraft>>({});
  const [status, setStatus] = useState<"ready" | "sending" | "sent" | "failed">("ready");
  const lock = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const list = form.current?.closest<HTMLElement>("[data-agent-list]");
    return () => {
      if (list) delete list.dataset.previewVote;
    };
  }, []);
  const trial = kind === "trial";
  const count = answeredCount(qs, drafts);
  const locked = status === "sending" || status === "sent";
  const complete = canSubmit(qs, drafts);
  const title = trial ? t("reader.trial") : t("reader.scope");
  const Icon = trial ? Columns2 : BookHeart;
  const submit = async () => {
    if (lock.current || !complete) return;
    lock.current = true;
    setStatus("sending");
    try {
      const result = await ctl.decide(approval.id, buildAskDecision(qs, drafts));
      if (result === "ok") {
        setStatus("sent");
        return;
      }
    } catch {
      // 请求中断时保留草稿，允许用户重新提交。
    }
    lock.current = false;
    setStatus("failed");
  };
  const preview = (node: HTMLElement, side: string) => {
    const owner = node.closest<HTMLElement>("[data-agent-list]");
    if (!owner || !trial) return;
    if (side && !lock.current) owner.dataset.previewVote = side;
    else delete owner.dataset.previewVote;
  };
  const pick = (q: AgentAskQuestion, label: string) => {
    if (lock.current) return;
    setStatus("ready");
    setDrafts((previous) => ({ ...previous, [q.id]: { ...emptyDraft(), picked: [label] } }));
  };
  return (
    <form
      ref={form}
      data-director-form={kind}
      aria-label={title}
      className="@container/director bg-chrome-hover ring-status-warning/30 flex min-w-0 flex-col gap-3 rounded-2xl p-3 ring-1"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Icon aria-hidden className="text-status-warning size-4 shrink-0" />
        {title}
        {trial && (
          <span
            className="text-muted-foreground ml-auto flex items-center gap-2 text-xs font-normal tabular-nums"
            aria-live="polite"
          >
            <span aria-hidden data-vote-complete={complete || undefined} className="flex gap-0.5">
              {dimensions.map((id, i) => (
                <span key={id} className="bg-foreground/10 h-2.5 w-1 overflow-hidden rounded-full">
                  <span
                    className={cn(
                      "bg-status-warning block size-full origin-bottom motion-safe:transition-transform motion-safe:duration-180",
                      i >= count && "scale-y-0",
                    )}
                  />
                </span>
              ))}
            </span>
            {count} / {qs.length}
          </span>
        )}
      </div>
      {qs.map((q, index) => (
        <div
          key={q.id}
          role="radiogroup"
          aria-label={q.question}
          className={
            trial
              ? "grid grid-cols-[1fr_1fr_1.2fr_1.9fr] items-center gap-1 @min-[260px]/director:grid-cols-[3em_1fr_1fr_1.2fr_1.9fr]"
              : "flex flex-col gap-1.5"
          }
        >
          <span
            title={q.question}
            className={
              trial
                ? "col-span-full text-[13px] font-medium @min-[260px]/director:col-auto"
                : "mb-2 text-sm leading-relaxed wrap-anywhere whitespace-pre-line"
            }
          >
            {trial ? t(`reader.${dimensions[index]}`) : q.question}
          </span>
          {q.options!.map(({ label }, n) => {
            const visible = trial && n >= 2 ? t(n === 2 ? "reader.tie" : "reader.unknown") : label;
            const side = trial && n < 2 ? label : "";
            return (
              <label
                key={label}
                onPointerEnter={(e) => preview(e.currentTarget, side)}
                onPointerLeave={(e) => preview(e.currentTarget, "")}
                onFocus={(e) => preview(e.currentTarget, side)}
                onBlur={(e) => preview(e.currentTarget, "")}
                className={cn("relative min-w-0", !locked && "cursor-pointer")}
              >
                <input
                  type="radio"
                  className="peer sr-only"
                  name={key + q.id}
                  value={label}
                  disabled={locked}
                  checked={drafts[q.id]?.picked[0] === label}
                  onChange={() => pick(q, label)}
                />
                <span
                  className={cn(
                    "hover:bg-chrome-hover peer-focus-visible:ring-node-ring/60 peer-checked:bg-foreground peer-checked:text-background flex min-h-10 items-center rounded-lg px-1 py-1 text-center text-xs font-medium wrap-anywhere outline-none transition-colors duration-120 peer-focus-visible:ring-2 peer-disabled:opacity-60 motion-safe:active:scale-[.97]",
                    trial
                      ? "bg-foreground/5 justify-center"
                      : "ring-chrome-border justify-start px-3 text-left text-[13px] ring-1",
                  )}
                >
                  {visible}
                </span>
              </label>
            );
          })}
        </div>
      ))}
      {status === "failed" && (
        <p role="alert" className="text-destructive text-xs">
          {t("reader.tryAgain")}
        </p>
      )}
      <div className="flex items-center gap-2">
        {trial && <span className="text-muted-foreground text-xs">{t("reader.abstain")}</span>}
        <button
          type="submit"
          className="bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-node-ring/60 ml-auto min-h-9 shrink-0 rounded-full px-4 text-[13px] font-medium outline-none focus-visible:ring-2 disabled:opacity-40"
          disabled={locked || !complete}
        >
          {status === "sent"
            ? t("reader.submitted")
            : locked
              ? t("reader.submitting")
              : t(trial ? "reader.vote" : "reader.confirm")}
        </button>
      </div>
    </form>
  );
}

/** 回放时按题号匹配答案，原版身份与学习结论由后续结果卡给出。 */
export function DirectorReceipt({ approval, kind }: Pick<Props, "approval" | "kind">) {
  const { t } = useTranslation("agent");
  const decision = approval.decision;
  if (kind === "trial") {
    const answers = Array.isArray(decision?.answers)
      ? (decision.answers as AgentAskDecidedAnswer[])
      : [];
    const rows = dimensions.map((id) => {
      const answer = answers.find((entry) => entry.id === id)?.answer;
      const value =
        answer === votes[2] ? t("reader.tie") : answer === votes[3] ? t("reader.unknown") : answer;
      return { id, value };
    });
    return (
      <details className="text-muted-foreground text-[13px]">
        <summary className="hover:text-foreground cursor-pointer py-1.5">
          {t("reader.trial")} · {t("reader.overall")}　
          <span className="text-foreground font-medium">
            {rows.at(-1)?.value || t("reader.unknown")}
          </span>
        </summary>
        <dl className="border-chrome-border mt-1 ml-1.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-l pl-3">
          {rows.map(({ id, value }) => (
            <div key={id} className="contents">
              <dt>{t(`reader.${id}`)}</dt>
              <dd className="text-foreground">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </details>
    );
  }
  const memory = decision?.creative_memory as { scope?: string; value?: unknown } | undefined;
  const answer = typeof decision?.answer === "string" ? decision.answer : "";
  const proposal = (approval.payload as MemoryPayload).creative_memory!;
  const scope = memory?.scope;
  const confirmed =
    (scope === "canvas" || scope === "personal") &&
    proposal[scope] === answer &&
    memory?.value === proposal.value;
  const label = confirmed
    ? t(proposal.value === null ? "reader.forgot" : "reader.saved", {
        scope: t(scope === "canvas" ? "reader.thisCanvas" : "reader.allCanvases"),
      })
    : t("reader.selected", { value: answer });
  return (
    <div role="status" className="text-muted-foreground flex items-start gap-2 py-1 text-[13px]">
      <BookHeart
        aria-hidden
        className={cn("mt-0.5 size-4 shrink-0", confirmed && "text-status-success")}
      />
      <span className="min-w-0 wrap-anywhere">
        {label}
        {confirmed && proposal.value && (
          <span className="text-foreground ml-2">{proposal.value}</span>
        )}
      </span>
    </div>
  );
}
