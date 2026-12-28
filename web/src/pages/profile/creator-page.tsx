import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, Check, Film, Layers, Link2, Play, Star, WandSparkles } from "lucide-react";
import { toast } from "sonner";
import { featureWork, getCreatorPage } from "@/api/creator";
import type { CreatorPage, CreatorWork } from "@/api/creator/type";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useComposerModels } from "@/hooks/use-models";
import { usePageTitle } from "@/hooks/use-page-title";
import { useComposerStore } from "@/store/composer";
import { copyToClipboard } from "@/utils/admin/clipboard";
import { getRole } from "@/utils/storage/token";
import { creatorPath, visitorWorks } from "@/utils/profile/creator";
import { bestGPTImage } from "@/utils/home/inspiration";
import rabbit from "@/assets/auth/board.webp";
import clouds from "@/assets/miiqo-sky.webp";
import "./creator.css";

const root = import.meta.env.BASE_URL ?? "/";

export async function shareCreator(page: string, id?: string) {
  const href = new URL(root.replace(/\/$/, "") + creatorPath(page, id), location.origin);
  return copyToClipboard(href.href);
}

export function WorkMedia({ work, play = false }: { work: CreatorWork; play?: boolean }) {
  const { t } = useTranslation("profile");
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <span className="cr-broken">
        <Film />
        {t("creator.unavailable")}
      </span>
    );
  if (work.kind === "video")
    return (
      <video
        src={work.src}
        playsInline
        controls={play}
        muted={!play}
        preload="metadata"
        onError={() => setFailed(true)}
      />
    );
  return (
    <img
      src={work.src}
      alt={work.title}
      loading={play ? "eager" : "lazy"}
      onError={() => setFailed(true)}
    />
  );
}

export function CreatorHero({ page }: { page: CreatorPage }) {
  const { t } = useTranslation("profile");
  const cover = page.works.find((work) => work.public && work.cover);
  return (
    <header className="cr-head">
      <div className="cr-panorama">
        {cover ? (
          <WorkMedia key={cover.src} work={cover} />
        ) : (
          <>
            <img src={clouds} className="cr-clouds" alt="" />
            <img src={rabbit} className="cr-rabbit" alt="" />
          </>
        )}
      </div>
      <div className="cr-byline">
        <UserAvatar
          name={page.name}
          userId={page.id}
          src={page.showAvatar ? page.avatarUrl : null}
          size={92}
          className="cr-avatar"
        />
        <div className="min-w-0">
          <h1 dir="auto">{page.name || t("creator.author")}</h1>
          {page.bio && <p dir="auto">{page.bio}</p>}
        </div>
      </div>
    </header>
  );
}

function Remix({ work }: { work: CreatorWork }) {
  const { t } = useTranslation("profile");
  const { models, status } = useComposerModels(work.kind);
  const model = work.kind === "image" ? bestGPTImage(models) : models[0];
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (!model) return status === "ready" ? <p>{t("creator.modelMissing")}</p> : null;
  const apply = async () => {
    if (busy || !work.authorId) return;
    setBusy(true);
    try {
      const fresh = await getCreatorPage(work.authorId);
      const chosen = fresh.works.find((w) => w.id === work.id);
      if (!chosen?.allowRemix || !chosen.prompt || chosen.prompt !== work.prompt) {
        toast.error(t("creator.changed"));
        return;
      }
      const store = useComposerStore.getState();
      if (store.sending) return;
      const next = store.text.includes(chosen.prompt)
        ? store.text
        : [store.text, chosen.prompt].filter(Boolean).join("\n\n");
      if (next.length > (model.capabilities.prompt.max_length || 4000)) {
        toast.error(t("home:sample.full"));
        return;
      }
      store.setMode(chosen.kind);
      store.setModel(chosen.kind, model.key);
      store.fill(next);
      void navigate("/");
    } catch {
      toast.error(t("creator.changed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button disabled={busy} onClick={() => void apply()}>
      <WandSparkles />
      {t("creator.remix")}
    </Button>
  );
}

function FeatureButton({ work }: { work: CreatorWork }) {
  const { t } = useTranslation("profile");
  const [featured, setFeatured] = useState(work.featured);
  const [busy, setBusy] = useState(false);
  const role = getRole();
  if ((role !== "admin" && role !== "super_admin") || !work.authorId) return null;
  const update = async () => {
    if (!work.authorId || busy) return;
    setBusy(true);
    try {
      await featureWork(work.authorId, work.id, !featured);
      setFeatured(!featured);
    } catch {
      /* 请求层显示错误 */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" disabled={busy} onClick={() => void update()}>
      <Star />
      {t(featured ? "creator.unfeature" : "creator.feature")}
    </Button>
  );
}

function ShareButton({ page, work }: { page: CreatorPage; work?: CreatorWork }) {
  const { t } = useTranslation("profile");
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="outline"
      onClick={async () => {
        if (await shareCreator(page.id, work?.id)) setCopied(true);
        else toast.error(t("generation:record.copyFailed"));
      }}
    >
      {copied ? <Check /> : <Link2 />}
      {t(copied ? "creator.copied" : work ? "creator.shareWork" : "creator.share")}
    </Button>
  );
}

/** 本人预览和访客访问共用相同的排版与过滤规则。 */
export function VisitorView({ page, preview = false }: { page: CreatorPage; preview?: boolean }) {
  const { t } = useTranslation("profile");
  const [search, setSearch] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "image" | "video">("all");
  const works = visitorWorks(page.works);
  const visible = works.filter((item) => filter === "all" || item.kind === filter);
  const activeID = preview ? selected : search.get("work");
  const work = works.find((item) => item.id === activeID);
  function show(id: string | null) {
    if (preview) {
      setSelected(id);
      return;
    }
    setSearch(id ? { work: id } : {}, { replace: true, preventScrollReset: true });
  }
  return (
    <div className="cr-page">
      {!preview && (
        <nav className="cr-nav">
          <Link to="/" aria-label={t("common:brand.name")} className="cr-brand">
            <img src={root + "miiqo.png"} alt="" /> {t("common:brand.name")}
          </Link>
          <ShareButton page={page} />
          <Button nativeButton={false} render={<Link to="/" />}>
            {t("backToStudio")}
            <ArrowUpRight />
          </Button>
        </nav>
      )}
      <CreatorHero page={page} />
      <section className="cr-collection">
        <div className="cr-heading">
          <h2>
            {t("creator.works")} <span>{works.length}</span>
          </h2>
          {works.length > 0 && (
            <div role="group" aria-label={t("creator.filter")} className="cr-filters">
              {(["all", "image", "video"] as const).map((k) => (
                <button
                  type="button"
                  key={k}
                  aria-pressed={filter === k}
                  onClick={() => setFilter(k)}
                >
                  {t(`creator.${k}`)}
                </button>
              ))}
            </div>
          )}
        </div>
        {activeID && !work && <p role="status">{t("creator.withdrawn")}</p>}
        {visible.length === 0 ? (
          <div className="cr-empty">
            <Layers />
            <p>{t(works.length ? "creator.noMatch" : "creator.emptyPublic")}</p>
          </div>
        ) : (
          <div className="cr-grid">
            {visible.map((item) => (
              <button type="button" key={item.id} className="cr-tile" onClick={() => show(item.id)}>
                <span className="cr-frame">
                  <WorkMedia work={item} />
                  {item.kind === "video" && <Play className="cr-play" />}
                </span>
                <strong dir="auto">{item.title}</strong>
              </button>
            ))}
          </div>
        )}
      </section>
      {work && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) show(null);
          }}
        >
          <DialogContent className="cr-detail">
            <div className="cr-stage">
              <WorkMedia key={work.id} work={work} play />
            </div>
            <div className="cr-details">
              <button type="button" className="cr-signature" onClick={() => show(null)}>
                <UserAvatar
                  name={page.name}
                  userId={page.id}
                  src={page.showAvatar ? page.avatarUrl : null}
                  size={32}
                />
                {page.name}
                <ArrowUpRight size={14} />
              </button>
              <DialogTitle>{work.title}</DialogTitle>
              <DialogDescription>{work.description || t(`creator.${work.kind}`)}</DialogDescription>
              {work.prompt && (
                <div className="cr-prompt">
                  <strong>{t("creator.prompt")}</strong>
                  <p>{work.prompt}</p>
                </div>
              )}
              {!preview && (
                <div className="cr-toolbar">
                  <ShareButton page={page} work={work} />
                  {work.allowRemix && <Remix work={work} />}
                  <FeatureButton work={work} />
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export default function CreatorPublicPage() {
  const { id = "" } = useParams();
  return <PublicPortfolio key={id} id={id} />;
}

function PublicPortfolio({ id }: { id: string }) {
  const { t } = useTranslation("profile");
  const [page, setPage] = useState<CreatorPage | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  usePageTitle(page?.id === id ? page.name : t("creator.title"));
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const load = () => {
      const current = ++sequence;
      return getCreatorPage(id)
        .then((v) => {
          if (active && current === sequence) {
            setError(false);
            setPage(v);
          }
        })
        .catch(() => {
          if (active && current === sequence) {
            setError(true);
            setPage(null);
          }
        });
    };
    const refresh = () => {
      if (!document.hidden) void load();
    };
    void load();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [id, attempt]);
  if (error)
    return (
      <main className="cr-page cr-empty">
        <h1>{t("creator.withdrawn")}</h1>
        <Button
          variant="outline"
          onClick={() => {
            setError(false);
            setAttempt((a) => a + 1);
          }}
        >
          {t("creator.retry")}
        </Button>
        <Link to="/">{t("backToStudio")}</Link>
      </main>
    );
  if (!page || page.id !== id)
    return (
      <p role="status" className="cr-empty">
        {t("loading")}
      </p>
    );
  return <VisitorView key={page.id} page={page} />;
}
