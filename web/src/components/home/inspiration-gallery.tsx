import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, Clapperboard, Film, Image as ImageIcon, ImageOff, Play } from "lucide-react";
import type { ShowcaseDto } from "@/api/showcase/type";
import { ApplySample } from "@/components/miiqo/studio-samples";
import { getParamChoices, parseRatio, ratioField } from "@/components/miiqo/options";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useComposerModels } from "@/hooks/use-models";
import { useComposerStore } from "@/store/composer";
import { exampleIdeas, publicIdeas, selectModel } from "@/utils/home/inspiration";
import "./inspiration-gallery.css";

type Idea = {
  id: string;
  kind: "image" | "video";
  title: string;
  prompt: string;
  model: string;
  poster: string | null;
  video?: string;
  ratio?: number;
  start?: number;
};

const filters = ["all", "image", "video"] as const;

function Artwork({ idea, preview = false }: { idea: Idea; preview?: boolean }) {
  const { t } = useTranslation("home");
  const [error, setError] = useState(false);
  const [posterError, setPosterError] = useState(false);
  if (preview && idea.video && !error) {
    return (
      <video
        controls
        playsInline
        preload="metadata"
        poster={idea.poster ?? undefined}
        src={idea.video}
        onLoadedMetadata={(event) => {
          const video = event.currentTarget;
          if (idea.start && idea.start < video.duration) video.currentTime = idea.start;
        }}
        onError={() => setError(true)}
      />
    );
  }
  return (
    <>
      {idea.poster && !posterError ? (
        <img
          src={idea.poster}
          loading={preview ? "eager" : "lazy"}
          alt=""
          onError={() => setPosterError(true)}
        />
      ) : (
        <div className="mq-idea-placeholder" aria-hidden>
          {idea.video ? <Film /> : <ImageOff />}
        </div>
      )}
      {error && (
        <span className="mq-idea-failed" role="status">
          {t("gallery.unavailable")}
        </span>
      )}
    </>
  );
}

/** 复用生成框自己的模型清单和草稿。只读公开信息，已有草稿优先保留其模式和参数。 */
function UseIdea({ idea, onApply }: { idea: Idea; onApply: () => void }) {
  const { t } = useTranslation("home");
  const text = useComposerStore((s) => s.text);
  const hasRefs = useComposerStore((s) => s.refs.length > 0);
  const sending = useComposerStore((s) => s.sending);
  const mode = useComposerStore((s) => s.mode);
  const hasDraft = !!text.trim() || hasRefs;
  const kind = hasDraft ? mode : idea.kind;
  const modelKey = useComposerStore((s) => s.modelByMode[kind]);
  const { models, status, reload } = useComposerModels(kind);
  const model = selectModel(models, modelKey, idea.model, hasDraft);

  if (status === "error") {
    return (
      <Button variant="outline" onClick={() => void reload()}>
        {t("gallery.retry")}
      </Button>
    );
  }
  if (!model) {
    return <p role="status">{t(status === "ready" ? "gallery.noModel" : "gallery.loading")}</p>;
  }

  function apply(value: string) {
    if (!model) return;
    const store = useComposerStore.getState();
    if (store.sending || store.text !== text) return;
    if (!hasDraft) {
      store.setMode(idea.kind);
      store.setModel(idea.kind, model.key);
      // 只带入可用的相同画幅，保留枚举原值与用户设定的数量。
      const field = ratioField(model);
      const choices = getParamChoices(model.capabilities.params?.[field]);
      const match = choices.find((option) => idea.ratio && parseRatio(option) === idea.ratio);
      if (match !== undefined) store.setParam(model.key, field, match);
    }
    store.fill(value);
    onApply();
  }

  return (
    <>
      <div className="mq-idea-model">{t("gallery.using", { model: model.label })}</div>
      <ApplySample
        draft={text}
        limit={model.capabilities.prompt.max_length || 4000}
        disabled={sending}
        onApply={apply}
        example={idea.prompt}
        label={t(hasDraft ? "sample.appendPrompt" : "gallery.use")}
      />
    </>
  );
}

export function InspirationGallery({ showcase }: { showcase: ShowcaseDto | null }) {
  const { t } = useTranslation("home");
  const [filter, setFilter] = useState<(typeof filters)[number]>("all");
  const [selected, setSelected] = useState<Idea | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const applied = useRef(false);
  const works: Idea[] = publicIdeas(showcase).map((item) => ({
    id: "work-" + item.id,
    title: item.prompt.trim().split("\n")[0],
    prompt: item.prompt.trim(),
    kind: "video",
    video: item.videoUrl,
    model: item.modelLabel,
    poster: item.posterUrl,
    start: item.startSec,
    ratio: item.width && item.height ? item.width / item.height : undefined,
  }));
  const examples: Idea[] = exampleIdeas.map(({ key, file, kind }) => ({
    id: key,
    kind,
    title: t(`gallery.${key}.title`),
    prompt: t(`gallery.${key}.prompt`),
    poster: import.meta.env.BASE_URL + "drama-styles/" + file + ".webp",
    model: "",
    ratio: kind === "video" ? 16 / 9 : 3 / 2,
  }));
  const visible = [...works, ...examples].filter(
    (item) => filter === "all" || item.kind === filter,
  );

  return (
    <section className="mq-gallery" data-slot="inspiration-gallery" aria-label={t("gallery.title")}>
      <div className="mq-gallery-top">
        <h2>{t("gallery.title")}</h2>
        <div role="group" aria-label={t("gallery.filter")}>
          {filters.map((key) => (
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
      </div>
      <div className="mq-gallery-grid">
        {visible.map((idea) => {
          const Icon = idea.video ? Play : idea.kind === "video" ? Clapperboard : ImageIcon;
          const label = t(
            idea.video
              ? "gallery.featured"
              : idea.kind === "video"
                ? "gallery.storyboard"
                : "gallery.still",
          );
          return (
            <button
              type="button"
              key={idea.id}
              className="mq-idea-card"
              data-idea={idea.id}
              aria-haspopup="dialog"
              onClick={(event) => {
                opener.current = event.currentTarget;
                applied.current = false;
                setSelected(idea);
              }}
            >
              <Artwork idea={idea} />
              <span className="mq-idea-type">
                <Icon aria-hidden />
                {label}
              </span>
              <span className="mq-idea-name">
                <span dir="auto">{idea.title}</span>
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
            <div className="mq-idea-art">
              <Artwork idea={selected} preview />
            </div>
            <div className="mq-idea-info">
              <p>
                {selected.video
                  ? t("gallery.featured")
                  : t(selected.kind === "image" ? "gallery.still" : "gallery.storyboard")}
              </p>
              <DialogTitle dir="auto">
                {selected.video ? selected.model || t("gallery.video") : selected.title}
              </DialogTitle>
              <DialogDescription dir="auto">{selected.prompt}</DialogDescription>
              <UseIdea
                idea={selected}
                onApply={() => {
                  applied.current = true;
                  setSelected(null);
                }}
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
