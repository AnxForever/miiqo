import { lazy, Suspense, useEffect, useRef } from "react";
import { createBrowserRouter, Navigate, Outlet, useLocation } from "react-router";

import { patchMeLocale } from "@/api/me";
import { syncWithAccount } from "@/i18n";

import { Logo } from "@/components/brand/logo";
import { DialogHost } from "@/components/dialog-host";
import { WsRuntime } from "@/components/ws-runtime";
import { channelsPagePath, legacyModelsRedirect } from "@/utils/admin/channel-route";
import Home from "@/pages/home";
import HomeLayout from "@/pages/home/layout";
import Login from "@/pages/login";
import { useMeStore } from "@/store/me";
import { getToken } from "@/utils/storage/token";

/** 入口先显示创作台。画布、剪辑器与管理后台等在用户进入对应页面后加载。 */
const CanvasList = lazy(() => import("@/pages/home/canvas-list"));
const CLIPage = lazy(() => import("@/pages/cli"));
const CLIAuthorize = lazy(() => import("@/pages/cli/authorize"));
const PayReturn = lazy(() => import("@/pages/pay/return"));
const SharedCanvasReader = lazy(() => import("@/pages/canvas/shared-reader"));
const CollaborationPage = lazy(() => import("@/pages/canvas/collaboration"));
const AdminLayout = lazy(() => import("@/pages/admin/layout"));
const ChannelsPage = lazy(() => import("@/pages/admin/ai/channels"));
const DramaPresetsPage = lazy(() => import("@/pages/admin/drama-presets"));
const PluginsPage = lazy(() => import("@/pages/admin/ai/plugins"));
const ImageProcessorPage = lazy(() => import("@/pages/admin/image-processor"));
const AgentRunsPage = lazy(() => import("@/pages/admin/agent-runs"));
const AgentSkillsPage = lazy(() => import("@/pages/admin/agent-skills"));
const SkillDetailRedirect = lazy(() => import("@/pages/admin/agent-skills/skill-detail"));
const AgentStepsPage = lazy(() => import("@/pages/admin/agent-steps"));
const AgentTokensPage = lazy(() => import("@/pages/admin/agent-tokens"));
const StoragePage = lazy(() => import("@/pages/admin/storage"));
const UsersPage = lazy(() => import("@/pages/admin/users"));
const PaymentAdminPage = lazy(() => import("@/pages/admin/payment"));
const UsagePage = lazy(() => import("@/pages/admin/usage"));
const AuditsPage = lazy(() => import("@/pages/admin/logs"));
const EmailSettingsPage = lazy(() => import("@/pages/admin/settings/email-settings"));
const ShowcaseSettingsPage = lazy(() => import("@/pages/admin/settings/showcase"));
const AnnouncementsSettingsPage = lazy(() => import("@/pages/admin/settings/announcements"));
const PricingSettingsPage = lazy(() => import("@/pages/admin/settings/pricing-settings"));
const RegisterSettingsPage = lazy(() => import("@/pages/admin/settings/register-settings"));
const VersionSettingsPage = lazy(() => import("@/pages/admin/settings/version-settings"));
const Assets = lazy(() => import("@/pages/assets"));
const Canvas = lazy(() => import("@/pages/canvas"));
const Conversation = lazy(() => import("@/pages/conversation"));
const DramaList = lazy(() => import("@/pages/drama"));
const DramaStudio = lazy(() => import("@/pages/drama/studio"));
const DramaWorkspace = lazy(() => import("@/pages/drama/workspace"));
const MarketingDetail = lazy(() => import("@/pages/marketing/detail"));
const MarketingList = lazy(() => import("@/pages/marketing"));
const CreatorEditor = lazy(() => import("@/pages/profile/creator-editor"));
const CreatorPublicPage = lazy(() => import("@/pages/profile/creator-page"));
const Profile = lazy(() => import("@/pages/profile"));
const CLIDocsPage = lazy(() => import("@/pages/cli/docs"));

/**
 * 旧的模型页地址：模型管理已并入渠道与模型主从页，保留 ?channel= / ?model= / ?test= 查询串，
 * 旧代码经路由 state 带来的模型也转成查询参数。
 */
function LegacyModelsRedirect() {
  const location = useLocation();
  return <Navigate to={legacyModelsRedirect(location.search, location.state)} replace />;
}

function RequireAuth() {
  const location = useLocation();
  const loggedIn = !!getToken();

  /** 登录后进入应用、或带着有效令牌启动时，拉一次当前用户资料（侧栏、画布右上角、个人中心共用） */
  useEffect(() => {
    if (loggedIn) void useMeStore.getState().fetchMe();
  }, [loggedIn]);

  /** 资料到手后和账号里的界面语言对账一次：换设备登录时用账号里的语言 */
  const accountLocale = useMeStore((state) => state.me?.locale);
  const localeSynced = useRef(false);
  useEffect(() => {
    if (accountLocale === undefined || localeSynced.current) return;
    localeSynced.current = true;
    void syncWithAccount(accountLocale, { saveToAccount: patchMeLocale });
  }, [accountLocale]);

  if (!loggedIn) {
    if (location.pathname === "/") return <Login />;
    const next = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  return (
    <>
      {/* 登录态下常驻：任务 WebSocket 在列表页、画布页之间不断线 */}
      {!/^\/canvas\/[^/]+\/reader\/?$/.test(location.pathname) && <WsRuntime />}
      <Outlet />
    </>
  );
}

/** 根布局：全站弹窗挂在路由里面，弹窗内可以用 Link / useNavigate */
function RootLayout() {
  return (
    <>
      <Suspense
        fallback={
          <div role="status" className="grid min-h-svh place-items-center">
            <Logo animated size={42} />
          </div>
        }
      >
        <Outlet />
      </Suspense>
      <DialogHost />
    </>
  );
}

export const router = createBrowserRouter(
  [
    {
      element: <RootLayout />,
      children: [
        {
          path: "/creator/:id",
          element: <CreatorPublicPage />,
        },
        {
          path: "/login",
          element: <Login />,
        },
        /** 付款完成后渠道把浏览器跳回这里：不要求登录态已就绪，页面自己处理未登录 */
        {
          path: "/pay/return",
          element: <PayReturn />,
        },
        {
          element: <RequireAuth />,
          children: [
            /** 命令行登录的确认页：授权的就是当前账号，所以要登录；未登录会带着 ?code= 跳去登录再回来 */
            {
              path: "/cli/authorize",
              element: <CLIAuthorize />,
            },
            {
              /** 首页和所有画布共用侧栏 + 顶栏 */
              element: <HomeLayout />,
              children: [
                { index: true, element: <Home /> },
                { path: "canvases", element: <CanvasList /> },
                { path: "assets", element: <Assets /> },
                { path: "drama", element: <DramaList /> },
                { path: "marketing", element: <MarketingList /> },
                /** 旧的「新对话」地址：新建对话现在就是创作页 */
                { path: "conversations/new", element: <Navigate to="/" replace /> },
                { path: "conversations/:id", element: <Conversation /> },
                { path: "profile", element: <Profile /> },
                { path: "profile/creator", element: <CreatorEditor /> },
                /** 命令行（CLI）：自己那页，用户与后台共用同一个组件 */
                { path: "cli", element: <CLIPage /> },
                { path: "cli/docs", element: <CLIDocsPage /> },
              ],
            },
            {
              path: "canvas",
              element: <Navigate to="/" replace />,
            },
            {
              path: "canvas/:id",
              element: <Canvas />,
            },
            /** 短剧工作台：全屏，与 /canvas/:id 同层级，不带首页侧栏 */
            {
              path: "drama/:id",
              element: <DramaWorkspace />,
            },
            { path: "canvas/:id/reader", element: <SharedCanvasReader /> },
            { path: "canvas/:id/collaboration", element: <CollaborationPage /> },
            { path: "drama/:id/reader", element: <DramaWorkspace viewer /> },
            /** 营销创作台：全屏，与短剧工作台同级，不带首页侧栏 */
            {
              path: "marketing/:id",
              element: <MarketingDetail />,
            },
            /** 片段工作区：全屏，与短剧工作台同级，一集一页 */
            {
              path: "drama/:id/ep/:no",
              element: <DramaStudio />,
            },
            {
              path: "admin",
              element: <AdminLayout />,
              children: [
                { index: true, element: <Navigate to="operations" replace /> },
                {
                  path: "operations",
                  lazy: async () => ({
                    Component: (await import("@/pages/admin/operations")).default,
                  }),
                },
                { path: "ai", element: <Navigate to="overview" replace /> },
                {
                  path: "ai/overview",
                  /** 总览带图表库（recharts，体量大），按路由拆成单独的包，不拖慢画布与其他页面的首屏 */
                  lazy: async () => ({
                    Component: (await import("@/pages/admin/ai/overview")).default,
                  }),
                },
                {
                  path: "ai/queue",
                  /** 任务队列页按路由拆包：只有运维 / 管理员才会打开 */
                  lazy: async () => ({
                    Component: (await import("@/pages/admin/ai/queue")).default,
                  }),
                },
                { path: "ai/models", element: <LegacyModelsRedirect /> },
                // 旧链接：新建模型曾占用这个地址，现在模型在渠道与模型主从页里管理
                { path: "ai/models/new", element: <Navigate to={channelsPagePath()} replace /> },
                { path: "ai/channels", element: <ChannelsPage /> },
                // 开拍设置的题材 / 画风目录：导航里紧跟在模型渠道下面
                { path: "drama-presets", element: <DramaPresetsPage /> },
                { path: "ai/plugins", element: <PluginsPage /> },
                { path: "agent", element: <Navigate to="skills" replace /> },
                { path: "agent/skills", element: <AgentSkillsPage /> },
                {
                  path: "drama-prompt-presets",
                  lazy: async () => ({
                    Component: (await import("@/pages/admin/drama-prompt-presets")).default,
                  }),
                },
                // 旧的详情页链接：跳到列表页并打开详情弹窗
                { path: "agent/skills/:name", element: <SkillDetailRedirect /> },
                { path: "agent/steps", element: <AgentStepsPage /> },
                { path: "agent/runs", element: <AgentRunsPage /> },
                { path: "agent/tokens", element: <AgentTokensPage /> },
                { path: "cli", element: <CLIPage /> },
                { path: "cli/docs", element: <CLIDocsPage /> },
                { path: "users", element: <UsersPage /> },
                { path: "payment", element: <PaymentAdminPage /> },
                { path: "usage", element: <UsagePage /> },
                { path: "logs", element: <Navigate to="audits" replace /> },
                { path: "logs/audits", element: <AuditsPage /> },
                { path: "settings", element: <Navigate to="storage" replace /> },
                { path: "settings/storage", element: <StoragePage /> },
                { path: "settings/image-processor", element: <ImageProcessorPage /> },
                { path: "settings/register", element: <RegisterSettingsPage /> },
                { path: "settings/pricing", element: <PricingSettingsPage /> },
                { path: "settings/email", element: <EmailSettingsPage /> },
                { path: "settings/announcements", element: <AnnouncementsSettingsPage /> },
                { path: "settings/showcase", element: <ShowcaseSettingsPage /> },
                { path: "settings/version", element: <VersionSettingsPage /> },
              ],
            },
          ],
        },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL },
);
