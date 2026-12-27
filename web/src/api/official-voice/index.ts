import { mapAsset } from "@/api/asset";
import type { AssetDto, BackendAssetDto } from "@/api/asset/type";
import service from "@/utils/requests/service";

/** 音色库列表的一页：素材视图 + 总数 */
export interface OfficialVoicePageDto {
  items: AssetDto[];
  total: number;
}

interface BackendOfficialVoicePage {
  items: BackendAssetDto[];
  total: number;
}

/**
 * 列出官方参考音色（系统公共素材），供资产页与参考音频选择器使用。
 * @param offset 起始位置
 * @param limit 每页条数
 * @param silent 是否由调用方在当前视图内显示错误和重试按钮
 */
export const listOfficialVoices = async (
  offset = 0,
  limit = 100,
  silent = false,
): Promise<OfficialVoicePageDto> => {
  const raw = await service.get<BackendOfficialVoicePage>(
    "/assets/official",
    {
      kind: "audio",
      offset,
      limit,
    },
    { silent },
  );
  return {
    items: (raw.items ?? []).map(mapAsset),
    total: raw.total ?? 0,
  };
};

/** 最近一次取全量成功的结果；音色由管理员导入，很少变，切回音色库时先拿它顶着 */
let cachedAll: AssetDto[] | null = null;

/** 上次取全量成功的音色；还没取过返回 null。只读缓存，不发请求。 */
export const peekOfficialVoices = (): AssetDto[] | null => cachedAll;

let inFlight: Promise<AssetDto[]> | null = null;

/** 共享并发中的全量请求。所有分页成功后一起刷新缓存，失败时仍可用上次的结果。 */
export function listAllOfficialVoices(): Promise<AssetDto[]> {
  if (!inFlight)
    inFlight = fetchAllVoices().finally(() => {
      inFlight = null;
    });
  return inFlight;
}

async function fetchAllVoices(): Promise<AssetDto[]> {
  const pageSize = 100;
  const out: AssetDto[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await listOfficialVoices(offset, pageSize, true);
    out.push(...page.items);
    if (page.items.length === 0 || out.length >= page.total) break;
  }
  cachedAll = out;
  return out;
}
