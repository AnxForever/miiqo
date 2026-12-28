import service from "@/utils/requests/service";
/** 列表只包含当前账号签发的协作凭据元数据。 */
export type AutomationKey = {
  /** 用于撤销的凭据编号 */
  id: string;
  /** 绑定的协作画布 */
  canvasId: string;
  /** 依次增加普通编辑与付费生成权限 */
  scope: "read" | "edit" | "generate";
  /** 生成权限的累计胡萝卜上限 */
  budgetCredits?: number;
  /** 到期时间，RFC3339 */
  expiresAt: string;
  /** 撤销时间，RFC3339 */
  revokedAt?: string;
};
const route = (id: string) => `/canvas/${encodeURIComponent(id)}/collaboration/automation-keys`;
/**
 * @param canvas 协作画布编号
 * @returns 本人签发的凭据元数据
 */
export async function listAutomationKeys(canvas: string) {
  return (await service.get<AutomationKey[] | null>(route(canvas))) ?? [];
}
/**
 * @param canvas 协作画布编号
 * @param keyId 要撤销的凭据编号
 */
export function revokeAutomationKey(canvas: string, keyId: string) {
  return service.delete<void>(route(canvas) + "/" + encodeURIComponent(keyId));
}
