import type { ReactNode } from "react";
import { ChevronDown, Loader2, LogOut } from "lucide-react";
import { useTranslation } from "react-i18next";

import { UserAvatar } from "@/components/user-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { logout } from "@/utils/storage/session";

/** 侧栏账号入口和弹层共用一份身份信息，收起侧栏后仍可通过头像打开菜单。 */
function NavUser({
  userId,
  name,
  description,
  initials,
  avatarSrc,
  loading = false,
  children,
}: {
  /** 用户 ID，决定默认头像底色。 */
  userId?: string;
  /** 当前展示名。 */
  name: string;
  /** 管理员身份或公开用户名。 */
  description?: string;
  /** 兼容只提供首字母的旧调用。 */
  initials?: string;
  /** 用户上传的头像。 */
  avatarSrc?: string | null;
  /** 首次获取资料时，菜单操作仍可用。 */
  loading?: boolean;
  /** 退出登录之前的账号操作。 */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const { isMobile } = useSidebar();
  const label = name || initials || t("account.fallbackName");
  const identity = (
    <>
      <UserAvatar
        userId={userId}
        name={label}
        src={avatarSrc}
        className="ring-background/60 shadow-xs ring-2"
      />
      <span className="grid min-w-0 flex-1 gap-0.5 text-left leading-tight group-data-[collapsible=icon]:hidden">
        <span className="truncate text-sm font-semibold">{label}</span>
        {description && <span className="truncate text-xs text-current/70">{description}</span>}
      </span>
    </>
  );

  return (
    <SidebarMenu data-slot="nav-user">
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                aria-label={`${t("account.menu")} · ${label}`}
                aria-busy={loading || undefined}
                className={cn(
                  "group/account ring-chrome-border cursor-pointer gap-2.5 rounded-2xl bg-[var(--frost,var(--chrome))] shadow-xs ring-1",
                  "hover:bg-[var(--active,var(--sidebar-accent))] focus-visible:ring-ring aria-expanded:ring-beam/50 aria-expanded:bg-[var(--active,var(--sidebar-accent))]",
                  "group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-1!",
                  "transition-[background-color,box-shadow,scale] duration-150 motion-safe:active:scale-[0.98] motion-reduce:transition-none",
                )}
              />
            }
          >
            {identity}
            <span className="bg-chrome-hover group-aria-expanded/account:bg-beam/15 group-aria-expanded/account:text-beam grid size-6 shrink-0 place-items-center rounded-full group-data-[collapsible=icon]:hidden">
              {loading ? (
                <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
              ) : (
                <ChevronDown
                  aria-hidden
                  className="size-4 transition-transform duration-150 group-aria-expanded/account:rotate-180 motion-reduce:transition-none"
                />
              )}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className={cn(
              "bg-chrome ring-chrome-border w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl p-1.5 shadow-lg ring-1 backdrop-blur-xl backdrop-saturate-150",
              "motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none",
              "[&_[role=menuitem]]:min-h-10 [&_[role=menuitem]]:cursor-pointer [&_[role=menuitem]]:gap-2.5 [&_[role=menuitem]]:rounded-xl [&_[role=menuitem]]:px-3",
              "motion-safe:[&_[role=menuitem]]:transition-colors motion-safe:[&_[role=menuitem]]:duration-150",
            )}
            side={isMobile ? "top" : "right"}
            align={isMobile ? "center" : "end"}
            sideOffset={8}
            collisionPadding={8}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-foreground to-beam/10 flex items-center gap-2.5 rounded-xl bg-linear-to-br from-sky-400/15 px-3 py-3 font-normal">
                {identity}
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            {children && (
              <>
                <DropdownMenuSeparator />
                {children}
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem variant="destructive" onClick={logout}>
                <LogOut />
                {t("account.logout")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

export { NavUser };
