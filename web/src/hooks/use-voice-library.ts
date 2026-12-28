import { useCallback, useEffect, useState } from "react";
import { listAllOfficialVoices, peekOfficialVoices } from "@/api/official-voice";

/** 资产页与选择器先用上一次成功的数据。画布里的小菜单只在首次展开时请求。 */
export function useVoiceLibrary(autoLoad = true) {
  const [items, setItems] = useState(peekOfficialVoices);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(
    autoLoad ? "loading" : "idle",
  );
  const load = useCallback(
    () => setStatus((current) => (current === "ready" ? current : "loading")),
    [],
  );
  useEffect(() => {
    if (status !== "loading") return;
    let alive = true;
    void listAllOfficialVoices().then(
      (result) => {
        if (!alive) return;
        setItems(result);
        setStatus("ready");
      },
      () => {
        if (alive) setStatus("error");
      },
    );
    return () => {
      alive = false;
    };
  }, [status]);
  return { items, load, status };
}
