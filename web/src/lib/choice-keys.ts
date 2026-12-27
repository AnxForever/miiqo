import type { KeyboardEvent } from "react";

/** 分段标签和单选组共用方向键定位。禁用项跳过，焦点和实际选择同步。 */
export function moveChoice(event: KeyboardEvent<HTMLElement>) {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.nativeEvent.isComposing ||
    event.defaultPrevented
  )
    return;
  const radio = event.currentTarget.getAttribute("role") === "radiogroup";
  const selector = radio ? 'button[role="radio"]:enabled' : 'button[role="tab"]:enabled';
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(selector));
  const index = items.findIndex((button) => button === event.target);
  if (index < 0) return;
  if (!radio && (event.key === "ArrowUp" || event.key === "ArrowDown")) return;
  let target: number;
  switch (event.key) {
    case "Home":
      target = 0;
      break;
    case "End":
      target = items.length - 1;
      break;
    case "ArrowUp":
    case "ArrowLeft":
      target = (index + items.length - 1) % items.length;
      break;
    case "ArrowDown":
    case "ArrowRight":
      target = (index + 1) % items.length;
      break;
    default:
      return;
  }
  event.preventDefault();
  items[target].focus();
  if (target !== index) items[target].click();
}
