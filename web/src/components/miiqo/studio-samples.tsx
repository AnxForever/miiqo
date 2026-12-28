import { useTranslation } from "react-i18next";
import { ArrowUpLeft, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import "./studio-samples.css";

const story = ["establish", "portrait", "detail"] as const;
const openings = ["closeup", "lifestyle"] as const;

type SampleProps = {
  draft: string;
  limit: number;
  disabled: boolean;
  onApply: (draft: string) => void;
};

/** 同一段内容仅追加一次。编辑框仍由原工作室管理，沿用原有上限和提交入口。 */
export function ApplySample({
  draft,
  limit,
  disabled,
  onApply,
  example,
  label,
  compact = false,
}: SampleProps & { compact?: boolean; example: string; label: string }) {
  const { t } = useTranslation("home");
  const value = draft.trim() ? draft + "\n\n" + example : example;
  const added = draft.includes(example);
  const full = value.length > limit;
  return (
    <>
      <Button
        type="button"
        variant={compact ? "outline" : "default"}
        size={compact ? "sm" : "default"}
        className={compact ? undefined : "mq-apply-sample"}
        disabled={disabled || added || full}
        onClick={() => onApply(value)}
      >
        <ArrowUpLeft aria-hidden />
        {added ? t("sample.added") : label}
      </Button>
      {full && !added && (
        <p className="mt-1 text-sm text-muted-foreground" role="status">
          {t("sample.full")}
        </p>
      )}
    </>
  );
}

/** 三个取景使用同一张样片，保留人物、色调与摄影方向的连续性。 */
export function StorySample(props: SampleProps) {
  const { t } = useTranslation("home");
  return (
    <details className="mq-story-sample" data-slot="story-sample">
      <summary>
        <img
          loading="lazy"
          alt=""
          src={import.meta.env.BASE_URL + "drama-styles/real_city_film.webp"}
        />
        <span>{t("sample.storyTitle")}</span>
        <span>{t("sample.read")}</span>
        <ChevronDown size={16} />
      </summary>
      <div className="mq-story-preview">
        <div className="mq-shot-grid">
          {story.map((shot) => (
            <figure key={shot} data-frame={shot}>
              <div>
                <img
                  loading="lazy"
                  src={import.meta.env.BASE_URL + "drama-styles/real_city_film.webp"}
                  alt=""
                />
              </div>
              <figcaption>
                <strong>{t(`sample.${shot}`)}</strong>
                {t(`sample.${shot}Note`)}
              </figcaption>
            </figure>
          ))}
        </div>
        <div className="mq-story-text">
          <div>
            <strong>{t("sample.people")}</strong>
            <p>{t("sample.story").split("\n").slice(2).join("\n")}</p>
          </div>
          <ApplySample
            {...props}
            example={t("sample.story")}
            label={t(props.draft.trim() ? "sample.appendStory" : "sample.useStory")}
          />
        </div>
      </div>
    </details>
  );
}

export function ProductSamples(props: SampleProps) {
  const { t } = useTranslation("home");
  return (
    <section data-slot="product-sample" className="mq-product-sample">
      <h2>{t("sample.product")}</h2>
      <div className="mq-product-openings">
        {openings.map((shot) => (
          <article key={shot} data-frame={shot}>
            <div className="mq-product-photo">
              <img
                alt=""
                loading="lazy"
                src={import.meta.env.BASE_URL + "drama-styles/clay_stop_motion.webp"}
              />
            </div>
            <div>
              <h3>{t(`sample.${shot}`)}</h3>
              <p>{t(`sample.${shot}Note`)}</p>
              <ApplySample
                compact
                {...props}
                example={t(`sample.${shot}Prompt`)}
                label={t("sample.try")}
              />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
