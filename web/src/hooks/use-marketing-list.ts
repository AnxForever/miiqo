import { deleteMarketingProject, listMarketingProjects } from "@/api/marketing";
import type { ProjectSummary } from "@/api/marketing/type";
import { useMarketingStore } from "@/store/marketing";
import { useStudioList } from "./use-studio-list";

const source = {
  list: listMarketingProjects,
  remove: deleteMarketingProject,
  onLoaded(items: ProjectSummary[]) {
    useMarketingStore
      .getState()
      .setTitles(Object.fromEntries(items.map((item) => [item.id, item.title])));
  },
  onRemoved(id: string) {
    useMarketingStore.getState().drop(id);
  },
};

/** 写脚本、出片等状态推送后，静默刷新用户已加载的那些页。 */
export function useMarketingList(pageSize: number, keyword = "") {
  const version = useMarketingStore((state) => state.listVersion);
  return useStudioList(source, pageSize, keyword, version);
}
