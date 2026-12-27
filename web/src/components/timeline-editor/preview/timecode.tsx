import { useCallback, useSyncExternalStore } from "react";

import type { PlayerHandle } from "../types";

const frameAt = (ms: number) => Math.floor((Math.max(0, ms) * 30) / 1000);
function displayFrame(frames: number) {
  const s = Math.floor(frames / 30);
  const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${pad(s / 60)}:${pad(s % 60)}.${pad(frames % 30)}`;
}
/** 毫秒写成 00:00.00（最后两位是帧，按 30fps） */
export const timecode = (ms: number): string => displayFrame(frameAt(ms));

/** 当前时间码：订阅播放器时钟，只有显示的帧变了才重渲染 */
export function Timecode({ player }: { player: PlayerHandle }) {
  const subscribe = useCallback(
    (onChange: () => void) => player.subscribe(() => onChange()),
    [player],
  );
  const frame = useSyncExternalStore(
    subscribe,
    () => frameAt(player.time()),
    () => 0,
  );
  return <span className="font-mono text-[12.5px] tabular-nums">{displayFrame(frame)}</span>;
}
