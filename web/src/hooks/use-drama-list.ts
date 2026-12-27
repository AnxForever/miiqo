import { deleteDrama, listDramas } from "@/api/drama";
import { useStudioList } from "./use-studio-list";

const source = { list: listDramas, remove: deleteDrama };

/** 短剧首页、作品页与最近作品共用，关键词由调用方防抖。 */
export function useDramaList(pageSize: number, keyword = "") {
  return useStudioList(source, pageSize, keyword);
}
