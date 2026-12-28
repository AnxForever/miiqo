/** 用会话内稳定的事件序号和正文字符位置锚定选段。text 是用户看到的正文。 */
export type AgentQuote = { seq: number; offset: number; text: string };

/** 保留可读的 Markdown 引文，避免把回答里的示例解析成真正的 @ 引用。 */
export function quoteMessage(quote: AgentQuote, message: string) {
  const body = quote.text.replaceAll("@[", "@\u200b[").replace(/\r?\n/g, "\n> ");
  return `> 〔↩ ${quote.seq}.${quote.offset}〕 ${body}\n\n${message.trim()}`;
}

export function splitQuote(text: string) {
  const match = /^> 〔↩ (\d{1,15})\.(\d{1,15})〕 ([^\n]+(?:\n> [^\n]*)*)\n\n([\s\S]+)$/.exec(text);
  if (!match) return;
  return {
    quote: {
      seq: Number(match[1]),
      offset: Number(match[2]),
      text: match[3].replaceAll("\n> ", "\n").replaceAll("@\u200b[", "@["),
    },
    body: match[4],
  };
}

/** 跨行内样式选区按文本节点偏移还原。同句重复时只认原位置。 */
export function quoteRange(root: HTMLElement, quote: AgentQuote) {
  const doc = root.ownerDocument;
  const range = doc.createRange();
  const walker = doc.createTreeWalker(root, 4);
  let offset = 0;
  let started = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const end = offset + (node.nodeValue?.length ?? 0);
    if (!started && end > quote.offset) {
      range.setStart(node, quote.offset - offset);
      started = true;
    }
    if (started && end >= quote.offset + quote.text.length) {
      range.setEnd(node, quote.offset + quote.text.length - offset);
      if (range.toString() === quote.text) return range;
      return;
    }
    offset = end;
  }
}

/** 仅允许在同一条已完成的可见正文内引用，工具步骤和审批内容不进入新消息。 */
export function readSelection(list: HTMLElement, selection: Selection | null) {
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  const element =
    range.startContainer.nodeType === 1
      ? (range.startContainer as Element)
      : range.startContainer.parentElement;
  const source = element?.closest<HTMLElement>("[data-reply-seq]");
  if (!source || !list.contains(source) || !source.contains(range.endContainer)) return;
  const raw = range.toString();
  const text = raw.trim();
  if (!text) return;
  const before = source.ownerDocument.createRange();
  before.selectNodeContents(source);
  before.setEnd(range.startContainer, range.startOffset);
  const offset = before.toString().length + raw.indexOf(text);
  return { quote: { seq: Number(source.dataset.replySeq), offset, text }, range };
}
