import type { CreatorPage, CreatorWork } from "@/api/creator/type";

/** 从本人编辑态构建预览。隐藏提示词时，预览与提交都清除文本和同款能力。 */
function permission(work: CreatorWork) {
  const prompt = work.reveal ? work.prompt.trim() : "";
  return { prompt, allowRemix: Boolean(prompt) && work.allowRemix };
}
export function visitorWorks(works: CreatorWork[]) {
  return works.filter((work) => work.public).map((work) => ({ ...work, ...permission(work) }));
}

export function creatorPayload(page: CreatorPage) {
  return {
    revision: page.revision,
    name: page.name.trim(),
    bio: page.bio.trim(),
    public: page.public,
    show_avatar: page.showAvatar,
    works: page.works.map((work) => {
      const { prompt, allowRemix } = permission(work);
      return {
        asset_id: work.assetId,
        title: work.title.trim(),
        description: work.description.trim(),
        public: work.public,
        cover: work.public && work.cover,
        prompt,
        allow_remix: allowRemix,
      };
    }),
  };
}

/** 列表顺序不决定公开封面，私有化一件作品时也移除它的封面标记。 */
export function putWork(works: CreatorWork[], next: CreatorWork) {
  const value = { ...next, cover: next.cover && next.public };
  const kept = works.filter((w) => w.assetId !== next.assetId);
  return [value, ...kept.map((w) => (value.cover && w.cover ? { ...w, cover: false } : w))];
}

export function creatorPath(id: string, work?: string) {
  return "/creator/" + encodeURIComponent(id) + (work ? "?work=" + encodeURIComponent(work) : "");
}
