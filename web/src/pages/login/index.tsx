import { useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { Clapperboard } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { getAuthConfig, login, type AuthConfig, type LoginResponse } from "@/api/auth";
import type { ShowcaseDto } from "@/api/showcase/type";
import jump from "@/assets/auth/jump.webp";
import { RabbitMotionPaused } from "@/components/brand/rabbit-mark";
import { DialogSession } from "@/components/dialog-session";
import Home from "@/pages/home";
import { HomeShell } from "@/pages/home/layout";
import { LanguageSwitcher } from "@/components/language-menu";
import { HomeSidebarTrigger } from "@/components/home/sidebar-nav";
import { SceneMenu } from "@/components/miiqo/scene-menu";
import { CreditAmount } from "@/components/credit-mark";
import { ChromePill, ChromeSeparator } from "@/components/canvas/chrome/chrome";
import { ShowcaseCaption } from "@/components/showcase/showcase-caption";
import { ShowcaseLayers } from "@/components/showcase/showcase-layers";
import { ShowcaseProgress } from "@/components/showcase/showcase-progress";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { usePageTitle } from "@/hooks/use-page-title";
import { useShowcase } from "@/hooks/use-showcase";
import { useShowcasePlayer } from "@/hooks/use-showcase-player";
import { useComposerStore } from "@/store/composer";
import { mapAuthError } from "@/utils/auth/register-rules";
import { formatPageTitle, homePageTitle } from "@/utils/page-title";
import { ApiError } from "@/utils/requests/request";
import { getToken, removeToken, setToken } from "@/utils/storage/token";
import { AuthPanel, type AuthMode } from "./auth-panel";
import { AuthStage, authTimings } from "./auth-stage";
import { LoginStage } from "./login-stage";

function getDestination(next: string | null) {
  if (!next?.startsWith("/") || next.startsWith("//") || /[\\\t\r\n]/.test(next)) return "/";
  return /^\/login(?:[/?#]|$)/i.test(next) ? "/" : next;
}

/** 用户打开作品集后再挂载媒体播放器，避免与首页的字标抢占带宽。 */
function Showcase({ data, onSame }: { data: ShowcaseDto; onSame: (text: string) => void }) {
  const player = useShowcasePlayer(
    data.items,
    data.settings.clipSeconds,
    data.settings.posterOnSaveData,
  );
  return (
    <>
      <LoginStage>
        <ShowcaseLayers player={player} />
      </LoginStage>
      {player.current && (
        <div className="absolute inset-x-0 bottom-0 z-10 flex max-h-full flex-col gap-4 overflow-y-auto bg-linear-to-t from-black/55 via-black/30 to-transparent px-6 pt-16 pb-6 max-md:px-4 md:flex-row md:items-end md:justify-between">
          <ShowcaseCaption
            item={player.current}
            instant={player.reducedMotion}
            paused={player.paused || player.hidden}
            onSame={onSame}
          />
          <ShowcaseProgress
            player={player}
            className="w-full shrink-0 justify-end md:w-[min(36%,320px)]"
          />
        </div>
      )}
    </>
  );
}

/** 公开入口与受保护页面的登录弹窗共用认证流程。草稿保存在同一标签页的创作状态里。 */
export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation(["auth", "home"]);
  const params = new URLSearchParams(location.search);
  const area = params.get("create");
  const destination = params.has("next")
    ? getDestination(params.get("next"))
    : area
      ? "/?create=" + encodeURIComponent(area)
      : "/";
  const tab = params.get("tab");
  const initialMode = tab === "register" || tab === "forgot" ? tab : "login";
  const [config, setConfig] = useState<AuthConfig | null>();
  const [entryPending, setEntryPending] = useState(false);
  const [registrationTarget, setRegistrationTarget] = useState<string>();
  const signingIn = useRef(false);
  const popup = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [cardOpen, setCardOpen] = useState(
    location.pathname !== "/" || initialMode !== "login" || params.has("next"),
  );
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [featured, setFeatured] = useState(false);
  const showcase = useShowcase();
  const showShowcase = showcase?.settings.showOnLogin && showcase.items.length > 0;

  useEffect(() => {
    let active = true;
    getAuthConfig()
      .then((value) => {
        if (active) setConfig(value);
      })
      .catch(() => {
        if (active) setConfig(null);
      });
    return () => {
      active = false;
    };
  }, []);
  const registerOpen = config?.register_enabled === true;
  const registerClosedHint = tab === "register" && !!config && !registerOpen;
  const activeMode = mode === "register" && !registerOpen ? "login" : mode;
  usePageTitle(
    cardOpen
      ? formatPageTitle(activeMode === "login" ? t("pageTitle") : t(`card.${activeMode}`))
      : homePageTitle("/"),
  );
  if (getToken()) return <Navigate to={registrationTarget ?? destination} replace />;
  const changeMode = (value: AuthMode) => {
    setMode(value);
    setLoginError("");
  };
  const openLogin = () => {
    opener.current =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null;
    changeMode("login");
    setCardOpen(true);
  };
  /** 跳转与反馈同时开始，成功动画由跨路由的提示层完成。 */
  function celebrate(message: string) {
    toast.success(message, {
      icon: <img className="mq-auth-jump" style={authTimings} src={jump} alt="" />,
      classNames: { icon: "mq-auth-success" },
    });
  }
  const enter = () => navigate(destination, { replace: true });
  const handleSubmit = async (request?: () => Promise<LoginResponse>) => {
    if (signingIn.current) return;
    signingIn.current = true;
    setLoading(true);
    setLoginError("");
    try {
      const result = request
        ? await request()
        : await login({ username: username.trim(), password });
      try {
        setToken(result.token, result.expire_at, result.role);
      } catch (error) {
        // 令牌先于过期时间和角色写入，后续写入失败时不能留下半个会话。
        removeToken();
        throw error;
      }
    } catch (error) {
      const message =
        error instanceof ApiError ? mapAuthError(error.code)?.message || error.message : "";
      setLoginError(message || t("common:request.failed"));
      signingIn.current = false;
      setLoading(false);
      return;
    }
    celebrate(t("stage.signedIn"));
    enter();
  };
  const handleRegistered = (firstUser: boolean) => {
    celebrate(firstUser ? t("welcome.firstAdmin") : t("stage.joined"));
    /** 统一由上面的会话跳转处理，避免表单解除忙碌时用默认地址覆盖注册目标。 */
    const { text, refs } = useComposerStore.getState();
    const startProfile = destination === "/" && !text.trim() && !refs.length;
    setRegistrationTarget(startProfile ? "/profile?tab=profile" : destination);
  };
  return (
    <RabbitMotionPaused value={cardOpen || featured}>
      <HomeShell guest>
        <header data-slot="site-header">
          <HomeSidebarTrigger />
          <div className="flex-1" />
          <ChromePill>
            <LanguageSwitcher className="rounded-full max-sm:[&_span]:hidden" />
            <SceneMenu />
            <ChromeSeparator />
            <CreditAmount
              data-slot="guest-balance"
              role="img"
              aria-label={t("common:credits.available") + " 0"}
              title={t("common:credits.available") + " 0"}
              className="px-2 text-sm font-medium"
            >
              0
            </CreditAmount>
          </ChromePill>
          <div className="mq-guest-auth">
            <button className="mq-login" type="button" onClick={openLogin}>
              {t("header.login")}
            </button>
            {config === undefined && (
              <span className="mq-register-placeholder" aria-hidden="true" />
            )}
            {registerOpen && (
              <button
                className="mq-register"
                type="button"
                onClick={(event) => {
                  opener.current = event.currentTarget;
                  changeMode("register");
                  setCardOpen(true);
                }}
              >
                {t(config?.email_entry_enabled ? "login.modeRegister" : "header.register")}
              </button>
            )}
          </div>
        </header>
        <Home
          covered={cardOpen || featured}
          onLogin={openLogin}
          guestShowcase={showcase}
          showcase={
            showShowcase ? (
              <button
                type="button"
                className="mq-showcase"
                aria-label={t("home:miiqo.showcase")}
                onClick={() => setFeatured(true)}
              >
                <Clapperboard />
                <span>{t("home:miiqo.showcase")}</span>
              </button>
            ) : null
          }
        />
        <Dialog
          open={cardOpen}
          onOpenChange={(value) => {
            if (!loading && !entryPending) {
              setCardOpen(value);
              if (
                !value &&
                (location.pathname !== "/" || params.has("next") || params.has("tab"))
              ) {
                navigate(area ? "/?create=" + encodeURIComponent(area) : "/", { replace: true });
              }
              setPassword("");
              setLoginError("");
            }
          }}
        >
          <DialogContent
            ref={popup}
            initialFocus={popup}
            finalFocus={() =>
              opener.current?.isConnected
                ? opener.current
                : document.querySelector<HTMLButtonElement>(".mq-login")
            }
            aria-describedby={undefined}
            className="mq-auth-viewport"
            style={authTimings}
            showCloseButton={false}
          >
            <DialogSession open={cardOpen}>
              <AuthStage
                mode={activeMode}
                busy={loading || entryPending}
                ownTitle={config?.email_entry_enabled && activeMode !== "forgot"}
              >
                {config === undefined && activeMode !== "forgot" ? (
                  <div
                    role="status"
                    className="text-muted-foreground mt-5 flex h-12 items-center text-sm"
                  >
                    {t("entry.loading")}
                  </div>
                ) : (
                  <AuthPanel
                    mode={activeMode}
                    config={config ?? null}
                    registerOpen={registerOpen}
                    registerClosedHint={registerClosedHint}
                    resumeDraft={destination === "/"}
                    username={username}
                    password={password}
                    loading={loading || entryPending}
                    onPendingChange={setEntryPending}
                    loginError={loginError}
                    onModeChange={changeMode}
                    onUsernameChange={setUsername}
                    onPasswordChange={setPassword}
                    onSubmit={handleSubmit}
                    onRegistered={handleRegistered}
                  />
                )}
              </AuthStage>
            </DialogSession>
          </DialogContent>
        </Dialog>
        <Dialog open={featured} onOpenChange={setFeatured}>
          <DialogContent
            className="text-on-stage h-[min(75dvh,670px)] overflow-hidden rounded-3xl border-none p-0 sm:max-w-[min(94vw,1100px)]"
            aria-describedby={undefined}
          >
            <DialogTitle className="sr-only">{t("home:miiqo.showcase")}</DialogTitle>
            <DialogSession open={featured}>
              {showShowcase && (
                <Showcase
                  data={showcase}
                  onSame={(text) => {
                    useComposerStore.getState().fill(text);
                    setFeatured(false);
                    changeMode(registerOpen ? "register" : "login");
                    setCardOpen(true);
                  }}
                />
              )}
            </DialogSession>
          </DialogContent>
        </Dialog>
      </HomeShell>
    </RabbitMotionPaused>
  );
}
