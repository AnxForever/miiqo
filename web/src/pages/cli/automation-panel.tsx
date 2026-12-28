import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  listAutomationKeys,
  revokeAutomationKey,
  type AutomationKey,
} from "@/api/canvas/automation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CopyButton } from "@/components/admin-ui/copy-button";
import { cliApiBase } from "@/utils/cli/api-base";
import { formatTime } from "./authorize-confirm";
import { cn } from "@/lib/utils";

const hint = "text-muted-foreground text-xs leading-5";
const positive = (v: string, max: number) => /^[1-9]\d*$/.test(v) && Number(v) <= max;
const validCanvas = (value: string) =>
  /^[a-zA-Z0-9_-]{1,128}$/.test(value) && !value.startsWith("-");

/** 只在终端请求签发。网页可查看、撤销本人凭据，签发的文件由终端保管。 */
export function AutomationPanel() {
  const { t } = useTranslation("agent");
  const [canvas, setCanvas] = useState("");
  const [scope, setScope] = useState<AutomationKey["scope"]>("read");
  const [hours, setHours] = useState("24");
  const [budget, setBudget] = useState("");
  const [selected, setSelected] = useState<string>();
  const code = canvas.trim();
  const valid = validCanvas(code);
  const validLimits = positive(hours, 168) && (scope !== "generate" || positive(budget, 100000));
  const base = cliApiBase(import.meta.env.VITE_API_BASE_URL);
  const command =
    valid && validLimits && /^https?:\/\/[A-Za-z0-9.:/_-]+$/.test(base)
      ? "vc canvas automation issue " +
        code +
        " --scope " +
        scope +
        " --hours " +
        hours +
        (scope === "generate" ? " --budget-credits " + budget : "") +
        " --output canvas-" +
        code +
        "-" +
        scope +
        ".json --base " +
        base
      : "";
  return (
    <div className="grid min-w-0 gap-4">
      <p className={hint}>{t("automation.choose")}</p>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) setSelected(code);
        }}
      >
        <Input
          type="text"
          autoComplete="off"
          value={canvas}
          className="min-w-0 flex-1"
          aria-label={t("automation.canvas")}
          placeholder={t("automation.canvas")}
          onChange={(e) => {
            setCanvas(e.target.value);
            setSelected(undefined);
          }}
        />
        <Button type="submit" variant="outline" disabled={!valid || selected === code}>
          {t("automation.lookup")}
        </Button>
      </form>
      {!!code && !valid && <p className={hint}>{t("automation.invalid")}</p>}
      {valid && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <fieldset className="min-w-0">
              <legend className={hint}>{t("automation.scope")}</legend>
              <div className="bg-chrome-hover mt-1 flex flex-wrap gap-1 rounded-xl p-1">
                {(["read", "edit", "generate"] as const).map((k) => (
                  <button
                    type="button"
                    className="aria-pressed:bg-panel aria-pressed:ring-chrome-border min-h-8 rounded-lg px-3 text-[13px] aria-pressed:ring-1"
                    aria-pressed={scope === k}
                    onClick={() => setScope(k)}
                    key={k}
                  >
                    {t(`automation.${k}`)}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className={hint}>
              {t("automation.duration")}
              <Input
                type="number"
                min={1}
                max={168}
                step={1}
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                className="mt-1 w-28 tabular-nums"
              />
            </label>
            {scope === "generate" && (
              <label className={hint}>
                {t("automation.budget")}
                <Input
                  type="number"
                  min={1}
                  max={100000}
                  step={1}
                  aria-label={t("automation.budget")}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="mt-1 w-32 tabular-nums"
                />
              </label>
            )}
          </div>
          <p className={cn(hint, "tabular-nums")} role="status">
            {t(`automation.capability.${scope}`)}
            {scope === "generate" &&
              validLimits &&
              " " + t("automation.limit", { count: Number(budget) })}
          </p>
          {command ? (
            <div className="bg-chrome-hover flex flex-wrap items-center gap-3 rounded-xl p-3">
              <code className="min-w-0 flex-auto basis-64 text-[13px] leading-6 wrap-anywhere">
                {command}
              </code>
              <CopyButton text={command} label={t("automation.issue")} variant="outline" />
            </div>
          ) : (
            <p className={hint}>{t("automation.invalidNum")}</p>
          )}
          {command && <p className={hint}>{t("automation.credential")}</p>}
          <details className="min-w-0 text-sm">
            <summary className="cursor-pointer py-1">{t("automation.workflow")}</summary>
            {(
              [
                ["check", "vc canvas status " + code + " --json"],
                ["export", "vc canvas graph " + code + " --json"],
              ] as const
            ).map(([key, cmd]) => (
              <div className="flex flex-wrap items-center justify-between gap-2 py-1.5" key={key}>
                <span className={hint}>{t(`automation.${key}`)}</span>
                <code className="min-w-0 text-xs wrap-anywhere">{cmd}</code>
                <CopyButton text={cmd} iconOnly label={t(`automation.${key}`)} />
              </div>
            ))}
          </details>
        </>
      )}
      {selected && <IssuedKeys key={selected} canvas={selected} />}
    </div>
  );
}
function IssuedKeys({ canvas }: { canvas: string }) {
  const { t } = useTranslation("agent");
  const [keys, setKeys] = useState<AutomationKey[]>();
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState<string>();
  const pending = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let live = true;
    void listAutomationKeys(canvas)
      .then((rows) => {
        if (live) setKeys(rows);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [canvas, retry]);
  const revoke = async (key: AutomationKey) => {
    if (pending.current) return;
    if (confirm !== key.id) {
      setConfirm(key.id);
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      await revokeAutomationKey(canvas, key.id);
      setKeys((list) =>
        list?.map((row) =>
          row.id === key.id ? { ...row, revokedAt: new Date().toISOString() } : row,
        ),
      );
      toast.success(t("automation.revokedOk"));
      setConfirm(undefined);
    } catch {
      // 保留原状态与确认按钮，错误由请求层呈现。
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const reload = () => {
    setFailed(false);
    setConfirm(undefined);
    setKeys(undefined);
    setRetry((n) => n + 1);
  };
  return (
    <div className="border-chrome-border grid gap-1 border-t pt-3">
      <div className="flex items-center justify-between">
        <span className={hint}>
          {keys?.length === 0
            ? t("automation.none")
            : !keys && !failed
              ? t("automation.loading")
              : canvas}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy || (!keys && !failed)}
          onClick={reload}
        >
          {t(failed ? "growth.retry" : "growth.refresh")}
        </Button>
      </div>
      {keys?.map((row) => {
        const expired = Date.parse(row.expiresAt) <= now;
        const armed = confirm === row.id;
        return (
          <div className="flex flex-wrap items-center gap-2 py-2" key={row.id}>
            <div className="min-w-0 flex-1 text-sm tabular-nums">
              {t(`automation.${row.scope}`)} · {row.id}
              <div className={cn(hint, "wrap-anywhere")}>
                {t("automation.expiry")} {formatTime(row.expiresAt)}
                {row.budgetCredits !== undefined &&
                  " · " + t("automation.budget") + " " + row.budgetCredits}
              </div>
              {armed && <span className={hint}>{t("automation.revokeHint")}</span>}
            </div>
            {row.revokedAt || expired ? (
              <span className={hint}>
                {t(row.revokedAt ? "automation.revoked" : "automation.expired")}
              </span>
            ) : (
              <>
                {armed && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => setConfirm(undefined)}
                  >
                    {t("automation.cancel")}
                  </Button>
                )}
                <Button
                  type="button"
                  disabled={busy}
                  size="sm"
                  variant={armed ? "destructive" : "outline"}
                  onClick={(e) => {
                    if (e.detail < 2) void revoke(row);
                  }}
                >
                  {t(armed ? "automation.sure" : "automation.revoke")}
                </Button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
