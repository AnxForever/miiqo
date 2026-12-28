import { useTranslation } from "react-i18next";

/** 访客无需登录即可查看条款，另开标签页保留创作草稿和验证码。 */
export function PolicyLinks({ home = false }: { home?: boolean }) {
  const { t } = useTranslation("auth");
  return (
    <footer className="mt-1 text-center text-xs leading-5 text-[color:var(--faint)]">
      {home && <p>{t("policy.about")}</p>}
      <div className="flex items-center justify-center gap-2">
        <a
          href="/privacy.html"
          target="_blank"
          rel="noopener noreferrer"
          className="py-1 underline-offset-4 hover:underline"
        >
          {t("policy.privacy")}
        </a>
        <span aria-hidden="true">·</span>
        <a
          href="/terms.html"
          target="_blank"
          rel="noopener noreferrer"
          className="py-1 underline-offset-4 hover:underline"
        >
          {t("policy.terms")}
        </a>
      </div>
    </footer>
  );
}
