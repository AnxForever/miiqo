import { useEffect, useRef, useState } from "react";
import { getMyCreatorPage } from "@/api/creator";
import type { CreatorPage } from "@/api/creator/type";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import {
  ArrowRight,
  CalendarDays,
  Camera,
  Eye,
  GalleryVerticalEnd,
  ChartColumn,
  Mail,
  PenLine,
  RotateCcw,
  ShieldCheck,
  UserRound,
} from "lucide-react";

import { CreditMark } from "@/components/credit-mark";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMeStore } from "@/store/me";
import {
  displayName,
  isGeneratedUsername,
  joinedText,
  parseProfileTab,
  PROFILE_TABS,
  type ProfileTab,
} from "@/utils/profile/profile-rules";

import { CreditsTab } from "./credits-tab";
import { OverviewTab } from "./overview-tab";
import { ProfileCover } from "./profile-cover";
import { RecentWorks } from "./recent-works";
import { ProfileTab as ProfileFormTab } from "./profile-tab";
import { SecurityTab } from "./security-tab";
import "./profile.css";

const TAB_ICONS = {
  overview: ChartColumn,
  credits: CreditMark,
  profile: UserRound,
  security: ShieldCheck,
};

/** 角色徽标仅在管理员账号上显示。 */
const ROLE_LABEL = { admin: "admin", super_admin: "superAdmin" } as const;

/** 身份卡的两个编辑入口分别定位到昵称输入框和头像上传按钮。 */
type EditTarget = "profile-nickname" | "profile-upload";

/** 个人页只显示当前天空，切换场景时保留表单草稿与焦点。 */
function IdentityCard({
  editing,
  onEdit,
}: {
  editing: boolean;
  onEdit: (target: EditTarget) => void;
}) {
  const { t } = useTranslation("profile");
  const me = useMeStore((state) => state.me);
  const status = useMeStore((state) => state.status);
  const fetchMe = useMeStore((state) => state.fetchMe);
  const [portfolio, setPortfolio] = useState<CreatorPage | null>(null);
  useEffect(() => {
    let alive = true;
    if (me?.id)
      void getMyCreatorPage()
        .then((page) => {
          if (alive) setPortfolio(page);
        })
        .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [me?.id]);
  const name = displayName(me);
  const joined = me && joinedText(me.createdAt);
  const welcome =
    editing &&
    me?.role === "user" &&
    isGeneratedUsername(me.username) &&
    !me.nickname.trim() &&
    !me.avatarUrl;

  return (
    <header className="profile-identity">
      <ProfileCover key={me?.id} userId={me?.id} welcome={welcome} />
      <div className="profile-summary">
        {me ? (
          <>
            <button
              type="button"
              className="profile-portrait"
              onClick={() => onEdit("profile-upload")}
              title={t("editAvatar")}
              aria-label={t("editAvatar")}
            >
              <UserAvatar userId={me.id} name={name} src={me.avatarUrl} size={88} />
              <span className="profile-camera" aria-hidden>
                <Camera className="size-4" />
              </span>
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{name}</h1>
                {me.role !== "user" && <Badge variant="secondary">{t(ROLE_LABEL[me.role])}</Badge>}
              </div>
              <p
                className="text-muted-foreground mt-0.5 text-sm wrap-anywhere select-all"
                dir="ltr"
              >
                @{me.username}
              </p>
            </div>
            <div className="profile-meta">
              {portfolio?.bio && (
                <p className="profile-bio" dir="auto">
                  {portfolio.bio}
                </p>
              )}
              {me.email && (
                <span title={t("accountEmail")}>
                  <Mail aria-hidden />
                  <span className="sr-only">{t("accountEmail")}</span>
                  <bdi className="wrap-anywhere">{me.email}</bdi>
                </span>
              )}
              {joined && (
                <span>
                  <CalendarDays aria-hidden />
                  <time dateTime={me.createdAt}>{joined}</time>
                </span>
              )}
            </div>
          </>
        ) : status === "error" ? (
          <div className="profile-status flex flex-wrap items-center gap-3 text-sm" role="alert">
            {t("loadProfile")}
            <Button variant="outline" size="sm" onClick={() => void fetchMe()}>
              <RotateCcw />
              {t("retry")}
            </Button>
          </div>
        ) : (
          <div
            className="profile-status flex items-center gap-4"
            aria-busy
            aria-label={t("loading")}
          >
            <Skeleton className="size-20 shrink-0 rounded-full" />
            <div className="grid min-w-0 flex-1 gap-2">
              <Skeleton className="h-5 w-32 max-w-full" />
              <Skeleton className="h-4 w-52 max-w-full" />
            </div>
          </div>
        )}
        <div className="profile-actions">
          {me && (
            <Button
              variant="outline"
              className="profile-edit"
              onClick={() => onEdit("profile-nickname")}
            >
              <PenLine />
              {t("editProfile")}
            </Button>
          )}
          <Button nativeButton={false} render={<Link to="/" />} className="profile-studio">
            {t("backToStudio")}
            <ArrowRight />
          </Button>
        </div>
      </div>
      {me && (
        <div className="profile-portfolio">
          <div className="profile-portfolio-title">
            <GalleryVerticalEnd aria-hidden />
            <div>
              <h2>{t("creator.title")}</h2>
              <p>
                {portfolio?.public
                  ? t("creator.publicCount", {
                      count: portfolio.works.filter((w) => w.public).length,
                    })
                  : t("creator.privateHint")}
              </p>
            </div>
          </div>
          <div className="profile-portfolio-actions">
            <Button
              variant="ghost"
              nativeButton={false}
              render={<Link to="/profile/creator?preview=1" />}
            >
              <Eye />
              {t("creator.preview")}
            </Button>
            <Button nativeButton={false} render={<Link to="/profile/creator" />}>
              <PenLine />
              {t("creator.edit")}
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}

/** 保留可直达的四个标签页，切换时清除上一页的积分流水页码。 */
export default function ProfilePage() {
  const { t } = useTranslation("profile");
  const [params, setParams] = useSearchParams();
  const tab = parseProfileTab(params.get("tab"));
  const fetchMe = useMeStore((state) => state.fetchMe);
  const userId = useMeStore((state) => state.me?.id);
  const hasMe = !!userId;
  const pendingFocus = useRef<EditTarget | null>(null);

  useEffect(() => {
    if (!hasMe) void fetchMe();
  }, [hasMe, fetchMe]);

  /** 只在用户显式点编辑后移交焦点，注册跳转时避免自动弹出手机键盘。 */
  useEffect(() => {
    if (tab === "profile" && pendingFocus.current) {
      document.getElementById(pendingFocus.current)?.focus();
      pendingFocus.current = null;
    }
  }, [tab]);

  const goTab = (next: ProfileTab) => {
    if (next !== tab) setParams(next === "overview" ? {} : { tab: next });
  };
  const edit = (target: EditTarget) => {
    if (tab === "profile") {
      document.getElementById(target)?.focus();
      return;
    }
    pendingFocus.current = target;
    goTab("profile");
  };

  return (
    <div className="miiqo-profile mx-auto grid w-full max-w-260 min-w-0 gap-4 px-4 pt-2 pb-24 md:px-6">
      <IdentityCard key={userId} editing={tab === "profile"} onEdit={edit} />
      <Tabs
        className="min-w-0"
        value={tab}
        onValueChange={(value) => goTab(parseProfileTab(String(value)))}
      >
        <TabsList variant="line" aria-label={t("account")} className="profile-tabs">
          {PROFILE_TABS.map((key) => {
            const Icon = TAB_ICONS[key];
            return (
              <TabsTrigger key={key} value={key}>
                <Icon aria-hidden />
                {t(key)}
              </TabsTrigger>
            );
          })}
        </TabsList>
        <TabsContent value="overview" className="pt-2">
          {userId && <RecentWorks key={userId} />}
          <OverviewTab />
        </TabsContent>
        <TabsContent value="credits" className="profile-credits pt-2">
          <CreditsTab />
        </TabsContent>
        {/* 切换标签后仍保留待保存的昵称，网络失败时可以返回重试。 */}
        <TabsContent value="profile" className="pt-2" keepMounted>
          <ProfileFormTab />
        </TabsContent>
        <TabsContent value="security" className="pt-2">
          <SecurityTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
