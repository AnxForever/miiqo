import {
  lazy,
  Suspense,
  useEffect,
  type ComponentType,
  type ReactNode,
  type SVGProps,
} from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import {
  Clapperboard,
  Film,
  FolderOpen,
  GalleryHorizontalEnd,
  ShieldCheck,
  ShoppingBag,
  Workflow,
} from "lucide-react";

import { CanvasCover } from "@/components/home/canvas-cover";
import { ConversationList } from "@/components/home/conversation-list";
import { ListItem, ListSection, ListSkeleton } from "@/components/home/sidebar-list";
import { NAV_LINK_CLASS, NavActiveHighlight, SidebarBrand } from "@/components/home/sidebar-nav";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { useMarketingBusy } from "@/hooks/use-marketing-busy";
import { useRecentCanvases } from "@/hooks/use-recent-canvases";
import { useCanEnterAdmin } from "@/components/canvas-workbench/canvas-account-toolbar";

/** 游客不需要加载账号菜单和命令行接入弹窗。 */
const SidebarAccount = lazy(() =>
  import("./sidebar-account").then(({ SidebarAccount }) => ({ default: SidebarAccount })),
);

/** 侧栏里的一项导航 */
type NavItem = {
  /** 显示名，收起后也是 Tooltip 的文字 */
  label: "nav.create" | "works.title" | "nav.assets" | "nav.drama" | "nav.marketing";
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** 跳转地址 */
  to: string;
};

const NAV: NavItem[] = [
  { label: "nav.create", icon: Clapperboard, to: "/" },
  { label: "works.title", icon: GalleryHorizontalEnd, to: "/canvases?scope=all" },
  { label: "nav.assets", icon: FolderOpen, to: "/assets" },
  { label: "nav.drama", icon: Film, to: "/drama" },
  { label: "nav.marketing", icon: ShoppingBag, to: "/marketing" },
];

/** 每个分组最多列几项 */
const LIST_LIMIT = 6;

/** 游客和登录用户共用品牌、导航和折叠行为，私有内容由登录态提供。 */
function SidebarFrame({
  activePath,
  marketingBusy = false,
  children,
  footer,
}: {
  activePath: string;
  marketingBusy?: boolean;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const { t } = useTranslation("home");
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar variant="inset" collapsible="icon">
      {/* Logo 始终左对齐，收起时只把左边距收到让它落在 48px 图标栏正中（4px + 5px + 30px Logo），并随侧栏宽度一起过渡。
          不用 justify-center：收起那一刻侧栏还是展开宽度，Logo 会先跳到正中再随宽度缩回左边；高度也保持 h-9，免得下面的菜单跳一下 */}
      <SidebarHeader className="gap-3 px-2 pt-3 transition-[padding] duration-200 ease-linear group-data-[collapsible=icon]:px-1 motion-reduce:transition-none">
        <div className="flex h-9 items-center pl-1.5 transition-[padding] duration-200 ease-linear group-data-[collapsible=icon]:pl-[5px] motion-reduce:transition-none">
          <SidebarBrand to="/" />
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup className="px-2 group-data-[collapsible=icon]:px-1">
          <SidebarMenu className="gap-0.5">
            {NAV.map((item) => {
              const active = item.to.split("?")[0] === activePath;
              const label = t(item.label);
              return (
                <SidebarMenuItem key={item.label}>
                  <SidebarMenuButton
                    isActive={active}
                    tooltip={label}
                    className={NAV_LINK_CLASS}
                    render={<Link to={item.to} onClick={() => setOpenMobile(false)} />}
                  >
                    {active && <NavActiveHighlight layoutId="home-nav-active" />}
                    <item.icon />
                    <span className="group-data-[collapsible=icon]:hidden">{label}</span>
                    {marketingBusy && item.to === "/marketing" && (
                      <span
                        role="img"
                        aria-label={t("conversations.generating")}
                        title={t("conversations.generating")}
                        className="bg-beam ml-auto size-1.5 animate-pulse rounded-full group-data-[collapsible=icon]:hidden"
                      />
                    )}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
        {children}
      </SidebarContent>
      {footer}
      <SidebarRail />
    </Sidebar>
  );
}

/** 最近画布在外壳挂载时加载一次，移动端反复开关抽屉时复用结果。 */
function SignedInSidebar({ pathname }: { pathname: string }) {
  const { t } = useTranslation("home");
  const marketingBusy = useMarketingBusy();
  const { items: canvases, loading: canvasesLoading } = useRecentCanvases(LIST_LIMIT);
  /**
   * 管理后台入口、管理员徽标都读登录时存在本机的角色：刷新页面后 store/admin 回到未加载，
   * 读它会让入口凭空消失；这里也不主动请求角色，普通用户调 /admin/ai/me 会 403 并弹全局 toast。
   */
  const isAdmin = useCanEnterAdmin();
  const navigate = useNavigate();

  return (
    <SidebarFrame
      activePath={pathname}
      marketingBusy={marketingBusy}
      footer={
        <SidebarFooter className="px-2 pb-3 group-data-[collapsible=icon]:px-1">
          <Suspense fallback={<div className="h-10" aria-hidden />}>
            <SidebarAccount>
              {isAdmin && (
                <DropdownMenuItem onClick={() => navigate("/admin/ai")}>
                  <ShieldCheck />
                  {t("sidebar.admin")}
                </DropdownMenuItem>
              )}
            </SidebarAccount>
          </Suspense>
        </SidebarFooter>
      }
    >
      {/* 收起成图标栏后放不下列表，整块隐藏 */}
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 group-data-[collapsible=icon]:hidden">
        <ConversationList pathname={pathname} />
        <ListSection
          title={t("sidebar.canvases")}
          action={
            <Link
              to="/canvases"
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded px-1 text-xs outline-none focus-visible:ring-2"
            >
              {t("sidebar.all")}
            </Link>
          }
        >
          {canvasesLoading && canvases.length === 0 && <ListSkeleton />}
          {canvases.map((canvas) => (
            <ListItem
              key={canvas.id}
              to={`/canvas/${canvas.id}`}
              newWindow
              title={canvas.title}
              active={false}
              thumb={
                canvas.coverUrl ? (
                  <CanvasCover id={canvas.id} coverUrl={canvas.coverUrl} />
                ) : (
                  <Workflow />
                )
              }
            />
          ))}
        </ListSection>
      </div>
    </SidebarFrame>
  );
}

/** 游客看到创作页，受保护的导航目标统一交给路由鉴权。 */
export function AppSidebar({ guest = false }: { guest?: boolean }) {
  const { pathname, key } = useLocation();
  const { setOpenMobile } = useSidebar();

  /** 品牌链接、账号菜单和新对话也能触发导航，包括再次进入当前页。 */
  useEffect(() => {
    setOpenMobile(false);
  }, [key, setOpenMobile]);

  return guest ? <SidebarFrame activePath="/" /> : <SignedInSidebar pathname={pathname} />;
}
