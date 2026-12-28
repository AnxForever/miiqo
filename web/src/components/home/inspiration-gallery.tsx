import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { getFeaturedWorks } from "@/api/creator";
import type { CreatorWork } from "@/api/creator/type";
import { creatorPath } from "@/utils/profile/creator";
import { useInView } from "motion/react";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, Check, Copy, Film, ImageOff, Play, Search } from "lucide-react";
import { toast } from "sonner";

import type { ShowcaseDto, ShowcaseItemDto } from "@/api/showcase/type";
import { ApplySample } from "@/components/miiqo/studio-samples";
import { getParamChoices, parseRatio, ratioField } from "@/components/miiqo/options";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import catalog from "@/content/public-prompts.json";
import { useComposerModels } from "@/hooks/use-models";
import { useComposerStore } from "@/store/composer";
import { copyToClipboard } from "@/utils/admin/clipboard";
import { bestGPTImage, composerModel, fillPrompt, publicIdeas } from "@/utils/home/inspiration";
import "./inspiration-gallery.css";

type Prompt = (typeof catalog.items)[number];
type Idea = Prompt | ShowcaseItemDto;
type Language = "zh" | "en";
const filters = ["all", "photo", "design", "art", "miniature", "video"] as const;

function imagePath(idea: Prompt, full: boolean) {
  /** 原图只在详情中加载。缩略图交给 Vite 生成带内容哈希的地址，复访无需重新验证。 */
  if (full) return import.meta.env.BASE_URL + "inspiration/" + idea.image + ".jpg";
  return new URL(`../../assets/inspiration/${idea.image}.webp`, import.meta.url).href;
}

function Artwork({ idea, full = false }: { idea: Idea; full?: boolean }) {
  const { t } = useTranslation("home");
  const [failed, setFailed] = useState(false);
  const [fallback, setFallback] = useState(false);
  /** 瀑布流只提前取近处的缩略图。保留宽高占位，详情原图和不支持观察的浏览器直接交给原生加载。 */
  const image = useRef<HTMLImageElement>(null);
  const nearby = useInView(image, {
    once: true,
    margin: "160px 0px",
    initial: full || !idea.width || !idea.height || typeof IntersectionObserver === "undefined",
  });
  const video = "videoUrl" in idea;
  if (full && video && !failed) {
    return (
      <video
        controls
        playsInline
        preload="metadata"
        poster={idea.posterUrl ?? undefined}
        src={idea.videoUrl}
        onLoadedMetadata={(event) => {
          const player = event.currentTarget;
          if (idea.startSec && idea.startSec < player.duration) player.currentTime = idea.startSec;
        }}
        onError={() => setFailed(true)}
      />
    );
  }
  const src = video ? idea.posterUrl : imagePath(idea, full && !failed);
  return (
    <>
      {src && !fallback ? (
        <img
          ref={image}
          src={nearby ? src : undefined}
          alt=""
          loading={full ? "eager" : "lazy"}
          width={idea.width ?? undefined}
          height={idea.height ?? undefined}
          onError={() => {
            if (full && !video && !failed) setFailed(true);
            else setFallback(true);
          }}
        />
      ) : (
        <span className="mq-idea-placeholder">{video ? <Film /> : <ImageOff />}</span>
      )}
      {full && (failed || fallback) && (
        <span className="mq-idea-failed" role="status">
          {t("gallery.unavailable")}
        </span>
      )}
    </>
  );
}

function UseIdea({ idea, prompt, onApply }: { idea: Idea; prompt: string; onApply: () => void }) {
  const { t } = useTranslation("home");
  const text = useComposerStore((s) => s.text);
  const hasDraft = useComposerStore((s) => !!s.text.trim() || s.refs.length > 0);
  const sending = useComposerStore((s) => s.sending);
  const kind = "videoUrl" in idea ? "video" : "image";
  const modelKey = useComposerStore((s) => s.modelByMode[kind]);
  const { models, status, reload } = useComposerModels(kind);
  const model =
    "videoUrl" in idea
      ? (models.find((item) => item.label === idea.modelLabel) ??
        composerModel(models, "video", modelKey))
      : bestGPTImage(models);

  if (status === "error")
    return (
      <Button variant="outline" onClick={() => void reload()}>
        {t("gallery.retry")}
      </Button>
    );
  if (!model)
    return (
      <p role="status">
        {t(
          status !== "ready"
            ? "gallery.loading"
            : kind === "image"
              ? "gallery.noGPT"
              : "gallery.noModel",
        )}
      </p>
    );

  function apply(value: string) {
    if (!model) return;
    const store = useComposerStore.getState();
    if (store.sending || store.text !== text) return;
    store.setMode(kind);
    store.setModel(kind, model.key);
    if (!hasDraft && idea.width && idea.height) {
      const field = ratioField(model);
      const choices = getParamChoices(model.capabilities.params?.[field]);
      const ratio = idea.width / idea.height;
      const matching = choices.find((option) => parseRatio(option) === ratio);
      const orientation = choices.find((option) => {
        const aspect = parseRatio(option);
        return aspect && Math.sign(aspect - 1) === Math.sign(ratio - 1);
      });
      const size = matching ?? orientation;
      if (size !== undefined) store.setParam(model.key, field, size);
    }
    store.fill(value);
    onApply();
  }

  return (
    <>
      <p className="mq-idea-model">{t("gallery.using", { model: model.label })}</p>
      <ApplySample
        draft={text}
        limit={model.capabilities.prompt.max_length || 4000}
        disabled={sending}
        example={prompt}
        label={t(hasDraft ? "sample.appendPrompt" : "gallery.use")}
        onApply={apply}
      />
    </>
  );
}

function IdeaDetail({
  idea,
  language,
  onApply,
}: {
  idea: Idea;
  language: Language;
  onApply: () => void;
}) {
  const { t } = useTranslation("home");
  const [lang, setLang] = useState(language);
  const [copied, setCopied] = useState("");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const video = "videoUrl" in idea;
  const content = video
    ? { title: idea.modelLabel || t("gallery.video"), prompt: idea.prompt }
    : idea[lang];
  const fields = video ? [] : idea.fields;
  const prompt = fillPrompt(content.prompt, fields, lang, edits);
  const invalid = fields.some((field) => !(edits[field.key] ?? field[lang]).trim());
  const source = video
    ? null
    : `https://prompix.ai/${lang === "zh" ? "zh/" : ""}prompts/${idea.slug}`;
  async function copy() {
    if (await copyToClipboard(prompt)) setCopied(prompt);
    else toast.error(t("generation:record.copyFailed"));
  }

  return (
    <>
      <div className="mq-idea-art">
        <Artwork idea={idea} full />
      </div>
      <div className="mq-idea-info">
        <DialogTitle dir="auto">{content.title}</DialogTitle>
        {source && (
          <div className="mq-idea-source">
            <a href={source} target="_blank" rel="noopener noreferrer">
              {catalog.author}
              <ArrowUpRight />
            </a>
            <span>{catalog.model}</span>
            <a
              href={catalog.source.replace("/tree/", "/blob/") + "/LICENSE"}
              target="_blank"
              rel="noopener noreferrer"
            >
              CC0
            </a>
          </div>
        )}
        {fields.length > 0 && (
          <div className="mq-idea-fields">
            {fields.map((field) => (
              <label key={field.key}>
                <span>{t(`gallery.fields.${field.key}`)}</span>
                <input
                  type="text"
                  dir="auto"
                  data-field={field.key}
                  autoComplete="off"
                  value={edits[field.key] ?? field[lang]}
                  placeholder={field[lang]}
                  aria-invalid={!(edits[field.key] ?? field[lang]).trim()}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setEdits((current) => ({ ...current, [field.key]: value }));
                  }}
                />
              </label>
            ))}
          </div>
        )}
        <div className="mq-idea-tools">
          <strong>{t("gallery.prompt")}</strong>
          {Object.keys(edits).length > 0 && (
            <button type="button" className="mq-idea-reset" onClick={() => setEdits({})}>
              {t("gallery.restore")}
            </button>
          )}
          {!video && (
            <div role="group" aria-label={t("gallery.language")}>
              {(["zh", "en"] as const).map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={value === lang}
                  onClick={() => setLang(value)}
                >
                  {t(`gallery.${value}`)}
                </button>
              ))}
            </div>
          )}
        </div>
        <DialogDescription className="mq-idea-text" tabIndex={0} dir="auto">
          {prompt}
        </DialogDescription>
        <div className="mq-idea-actions">
          <Button type="button" variant="outline" disabled={invalid} onClick={() => void copy()}>
            {copied === prompt ? <Check /> : <Copy />}
            {t(copied === prompt ? "gallery.copied" : "gallery.copy")}
          </Button>
          {invalid ? (
            <p role="status">{t("gallery.required")}</p>
          ) : (
            <UseIdea idea={idea} prompt={prompt} onApply={onApply} />
          )}
        </div>
      </div>
    </>
  );
}

/** 展示由作者公开授权的原图与对应提示词。视频只使用已有的公开展示接口。 */
export function InspirationGallery({ showcase }: { showcase: ShowcaseDto | null }) {
  const { t, i18n } = useTranslation("home");
  const [filter, setFilter] = useState<(typeof filters)[number]>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Idea | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const applied = useRef(false);
  const language = i18n.language.startsWith("zh") ? "zh" : "en";
  const [curated, setCurated] = useState<CreatorWork[]>([]);
  useEffect(() => {
    let sequence = 0;
    const load = () => {
      if (document.hidden) return;
      const current = ++sequence;
      void getFeaturedWorks()
        .then((items) => {
          if (current === sequence) setCurated(items);
        })
        .catch(() => {
          if (current === sequence) setCurated([]);
        });
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      sequence++;
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  const videos = publicIdeas(showcase);
  const keyword = query.trim().toLowerCase();
  const featured = curated.filter(
    (item) =>
      item.authorId &&
      (filter === "all" || (filter === "video" && item.kind === "video")) &&
      [item.title, item.author, item.description, item.prompt].some((value) =>
        value?.toLowerCase().includes(keyword),
      ),
  );
  const all: Idea[] = [...videos, ...catalog.items];
  const visible = all.filter((idea) => {
    if ("videoUrl" in idea)
      return (
        (filter === "all" || filter === "video") && idea.prompt.toLowerCase().includes(keyword)
      );
    if (filter !== "all" && filter !== idea.category) return false;
    return (
      !keyword ||
      [
        idea.zh.title,
        idea.zh.prompt,
        idea.en.title,
        idea.en.prompt,
        ...idea.fields.flatMap((field) => [field.zh, field.en]),
      ].some((value) => value.toLowerCase().includes(keyword))
    );
  });
  return (
    <section className="mq-gallery" data-slot="inspiration-gallery" aria-label={t("gallery.title")}>
      <div className="mq-gallery-top">
        <h2>{t("gallery.title")}</h2>
        <div className="mq-idea-filters" role="group" aria-label={t("gallery.filter")}>
          {filters
            .filter(
              (key) =>
                key !== "video" ||
                videos.length > 0 ||
                curated.some((item) => item.kind === "video"),
            )
            .map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={key === filter}
                data-filter={key}
                onClick={() => setFilter(key)}
              >
                {t(`gallery.${key}`)}
              </button>
            ))}
        </div>
        <label className="mq-idea-search">
          <Search aria-hidden />
          <input
            type="search"
            placeholder={t("gallery.search")}
            aria-label={t("gallery.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      {!visible.length && !featured.length && (
        <p role="status" className="mq-idea-empty">
          {t("gallery.empty")}
        </p>
      )}
      <div className="mq-gallery-grid">
        {featured.map((item) => (
          <Link
            className="mq-idea-card mq-author-card"
            key={item.id}
            to={creatorPath(item.authorId!, item.id)}
          >
            {item.kind === "video" ? (
              <video muted playsInline preload="metadata" src={item.src} />
            ) : (
              <img alt="" loading="lazy" src={item.src} />
            )}
            <span className="mq-idea-name">
              <span>
                {item.title} · {item.author}
              </span>
              <ArrowUpRight aria-hidden />
            </span>
          </Link>
        ))}
        {visible.map((idea) => {
          const video = "videoUrl" in idea;
          const title = video ? idea.prompt.trim().slice(0, 60) : idea[language].title;
          return (
            <button
              type="button"
              key={idea.id}
              className="mq-idea-card"
              data-idea={idea.id}
              aria-haspopup="dialog"
              aria-label={title}
              onClick={(event) => {
                opener.current = event.currentTarget;
                applied.current = false;
                setSelected(idea);
              }}
            >
              <Artwork idea={idea} />
              {video && <Play className="mq-idea-play" />}
              <span className="mq-idea-name">
                <span dir="auto">{title}</span>
                <ArrowUpRight aria-hidden />
              </span>
            </button>
          );
        })}
      </div>
      {selected && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
        >
          <DialogContent
            className="mq-idea-dialog"
            finalFocus={() =>
              applied.current
                ? document.querySelector<HTMLTextAreaElement>("textarea[data-miiqo-prompt]")
                : opener.current
            }
          >
            <IdeaDetail
              idea={selected}
              language={language}
              onApply={() => {
                applied.current = true;
                setSelected(null);
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
