/** 仅在成功取得文件并触发浏览器下载后完成。需要显示失败原因和重试的导出流程使用此入口。 */
export async function saveMediaFile(
  src: string,
  filename: string,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(src, { signal });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const blob = await response.blob();
  if (!blob.size || /^(text\/html|application\/json)\b/i.test(blob.type))
    throw new Error("Missing media");
  signal?.throwIfAborted();
  saveBlob(blob, filename);
}

/** 临时下载地址交给浏览器后延迟释放，避免大文件还没读完就失效。 */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

/** 普通素材下载受跨域限制时仍提供新标签页另存入口。 */
export async function downloadMedia(src: string, filename: string): Promise<void> {
  try {
    await saveMediaFile(src, filename);
  } catch {
    window.open(src, "_blank", "noopener");
  }
}

/**
 * 下载文件名：优先用上传时的原文件名，否则用节点名加地址里的扩展名。
 * @param label 节点名
 * @param src 素材地址
 * @param fileName 上传素材的原文件名
 */
export function downloadName(label: string, src: string, fileName?: string): string {
  if (fileName) return fileName;
  const path = src.split(/[?#]/)[0] ?? "";
  const ext = /\.([a-z0-9]{2,5})$/i.exec(path)?.[1];
  return ext ? `${label}.${ext}` : label;
}
