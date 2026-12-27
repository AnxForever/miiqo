import { useState, type ReactNode } from "react";
import { Terminal, User } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";

import { NavUser } from "@/components/admin-ui/nav-user";
import { useCanEnterAdmin } from "@/components/canvas-workbench/canvas-account-toolbar";
import { CLIAgentDialog } from "@/components/cli/cli-agent-dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useMeStore } from "@/store/me";
import { displayName, isGeneratedUsername } from "@/utils/profile/profile-rules";

/**
 * 首页和后台共用账号菜单。资料返回前用通用名称，避免短暂显示令牌里的登录凭据。
 * CLI 弹窗独立于菜单挂载，菜单收起时仍可正常使用。
 * @param children 个人中心和 CLI 之间的额外入口，例如管理后台
 */
export function SidebarAccount({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isAdmin = useCanEnterAdmin();
  const me = useMeStore((state) => state.me);
  const loading = useMeStore((state) => state.status === "loading" && !state.me);
  const [cliOpen, setCLIOpen] = useState(false);

  const name = displayName(me) || t("account.fallbackName");
  const handle =
    me &&
    me.nickname.trim() &&
    me.username !== name &&
    !isGeneratedUsername(me.username) &&
    !me.username.includes("@")
      ? `@${me.username}`
      : undefined;

  return (
    <>
      <NavUser
        userId={me?.id}
        name={name}
        description={isAdmin ? t("account.adminRole") : handle}
        avatarSrc={me?.avatarUrl}
        loading={loading}
      >
        <DropdownMenuItem
          aria-current={pathname === "/profile" ? "page" : undefined}
          className="aria-[current=page]:bg-beam/10 aria-[current=page]:font-medium aria-[current=page]:[&_svg]:text-beam"
          onClick={() => navigate("/profile")}
        >
          <User />
          {t("account.profile")}
        </DropdownMenuItem>
        {children}
        <DropdownMenuItem onClick={() => setCLIOpen(true)}>
          <Terminal />
          {t("account.cli")}
        </DropdownMenuItem>
      </NavUser>
      <CLIAgentDialog open={cliOpen} onOpenChange={setCLIOpen} />
    </>
  );
}
