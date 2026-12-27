import { useEffect, useRef } from "react";
import "./writing-light.css";

/** 一段连续输入只亮起一次，中文组词确认后再触发。光迹与输入控件同级，不触碰文字和选区。 */
export function WritingLight() {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const light = marker.current;
    const host = light?.parentElement;
    if (!light || !host) return;
    let timer: number | undefined;
    function stop() {
      window.clearTimeout(timer);
      light?.removeAttribute("data-writing");
    }
    function signal(event: Event) {
      if ((event as InputEvent).isComposing || document.hidden) return;
      if (event.type === "compositionend" && !(event as CompositionEvent).data) return;
      if (!light?.hasAttribute("data-writing")) light?.setAttribute("data-writing", "");
      window.clearTimeout(timer);
      timer = window.setTimeout(stop, 700);
    }
    host.addEventListener("input", signal);
    host.addEventListener("compositionend", signal);
    host.addEventListener("focusout", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      host.removeEventListener("input", signal);
      host.removeEventListener("compositionend", signal);
      host.removeEventListener("focusout", stop);
      document.removeEventListener("visibilitychange", stop);
      window.clearTimeout(timer);
    };
  }, []);
  return <span ref={marker} aria-hidden data-slot="writing-light" />;
}
