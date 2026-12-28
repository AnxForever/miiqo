import { useEffect, useRef, useState } from "react";
import { CODE_COOLDOWN_SECONDS } from "@/utils/auth/register-rules";

function secondsLeft(deadline = 0) {
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}

/** 同一表单中每个邮箱单独计时。关闭弹窗或切换地址后，晚到的结果只记录原地址的冷却。 */
export function useEmailCode(email: string, savedDeadlines?: Map<string, number>) {
  const address = email.trim().toLowerCase();
  const emailInput = useRef<HTMLInputElement>(null);
  const pending = useRef(new Set<string>());
  const [deadlines] = useState(() => savedDeadlines ?? new Map<string, number>());
  const [sending, setSending] = useState(false);
  const [remaining, setRemaining] = useState(() => secondsLeft(deadlines.get(address)));
  const coolingDown = remaining > 0;
  useEffect(() => {
    if (!coolingDown) return;
    const update = () => setRemaining(secondsLeft(deadlines.get(address)));
    const timer = window.setInterval(update, 1000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [address, coolingDown, deadlines]);

  const switchAddress = (next: string) => {
    const key = next.trim().toLowerCase();
    if (key === address) return false;
    setSending(pending.current.has(key));
    setRemaining(secondsLeft(deadlines.get(key)));
    return true;
  };
  const isCurrent = () => {
    const input = emailInput.current;
    return (
      input?.value.trim().toLowerCase() === address &&
      !input.closest('[data-slot="dialog-content"][data-closed]')
    );
  };
  const isPending = () => pending.current.has(address);
  const send = async (
    request: () => Promise<unknown>,
    sent: () => void,
    failed: (error: unknown) => void,
  ) => {
    if (isPending() || secondsLeft(deadlines.get(address)) > 0) return;
    pending.current.add(address);
    setSending(true);
    try {
      await request();
      deadlines.set(address, Date.now() + CODE_COOLDOWN_SECONDS * 1000);
      if (!isCurrent()) return;
      setRemaining(CODE_COOLDOWN_SECONDS);
      sent();
    } catch (error) {
      if (isCurrent()) failed(error);
    } finally {
      pending.current.delete(address);
      if (isCurrent()) setSending(false);
    }
  };
  return { emailInput, sending, remaining, switchAddress, isPending, isCurrent, send };
}
