import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useBeforeUnload, useBlocker, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Camera,
  Eye,
  Globe2,
  ImagePlus,
  Link2,
  LockKeyhole,
  PenLine,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import type { AssetDto } from "@/api/asset/type";
import type { GeneratedItemDto } from "@/api/asset-library/type";
import { getMyCreatorPage, saveCreatorPage } from "@/api/creator";
import type { CreatorPage, CreatorWork } from "@/api/creator/type";
import { AssetPickerDialog } from "@/components/assets/asset-picker-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/user-avatar";
import { useMeStore } from "@/store/me";
import { putWork } from "@/utils/profile/creator";
import { ApiError } from "@/utils/requests/request";
import { VisitorView, WorkMedia, shareCreator } from "./creator-page";

function draftWork(asset: AssetDto, prompt = ""): CreatorWork {
  return {
    id: "local-" + asset.id,
    assetId: asset.id,
    title: "",
    description: "",
    public: false,
    kind: asset.kind === "image" ? "image" : "video",
    src: asset.url,
    prompt,
    reveal: false,
    allowRemix: false,
    featured: false,
    cover: false,
  };
}

function WorkForm({
  initial,
  onClose,
  onSave,
}: {
  initial: CreatorWork;
  onClose: () => void;
  onSave: (draft: CreatorWork) => void;
}) {
  const { t } = useTranslation("profile");
  const [draft, set] = useState(initial);
  const patch = (change: Partial<CreatorWork>) => set((s) => ({ ...s, ...change }));
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="cr-dialog" aria-describedby={undefined}>
        <DialogTitle>{t("creator.workInfo")}</DialogTitle>
        <div className="cr-work-preview">
          <WorkMedia work={draft} play />
        </div>
        <label>
          {t("creator.workTitle")}
          <Input
            maxLength={100}
            value={draft.title}
            placeholder={t("creator.workName")}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        <label>
          {t("creator.description")}
          <Textarea
            maxLength={800}
            value={draft.description}
            onChange={(e) => patch({ description: e.target.value })}
          />
        </label>
        <label className="cr-check">
          <input
            type="checkbox"
            checked={draft.public}
            onChange={(e) =>
              patch({ public: e.target.checked, cover: e.target.checked && draft.cover })
            }
          />
          {t("creator.include")}
        </label>
        {draft.public && (
          <>
            <label className="cr-check">
              <input
                type="checkbox"
                checked={draft.cover}
                onChange={(e) => patch({ cover: e.target.checked })}
              />
              {t("creator.cover")}
            </label>
            <label className="cr-check">
              <input
                type="checkbox"
                checked={draft.reveal}
                onChange={(e) => patch({ reveal: e.target.checked, allowRemix: false })}
              />
              {t("creator.reveal")}
            </label>
            {draft.reveal && (
              <>
                <Textarea
                  aria-label={t("creator.prompt")}
                  placeholder={t("creator.promptPlaceholder")}
                  maxLength={20000}
                  value={draft.prompt}
                  onChange={(e) => patch({ prompt: e.target.value })}
                />
                <label className="cr-check">
                  <input
                    type="checkbox"
                    checked={draft.allowRemix}
                    onChange={(e) => patch({ allowRemix: e.target.checked })}
                  />
                  {t("creator.permit")}
                </label>
              </>
            )}
          </>
        )}
        <div className="cr-toolbar">
          <Button variant="outline" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            disabled={!draft.title.trim() || (draft.public && draft.reveal && !draft.prompt.trim())}
            onClick={() =>
              onSave({
                ...draft,
                reveal: draft.public && draft.reveal,
                allowRemix: draft.public && draft.allowRemix,
              })
            }
          >
            {t("creator.done")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Editor({
  initial,
  avatarUrl,
  incoming,
  previewOnOpen,
}: {
  initial: CreatorPage;
  avatarUrl: string | null;
  incoming?: GeneratedItemDto;
  previewOnOpen: boolean;
}) {
  const { t } = useTranslation("profile");
  const [page, setPage] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const lock = useRef(false);
  const [preview, setPreview] = useState(previewOnOpen);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView?.({ block: "start" });
  }, [preview]);
  const [pick, setPick] = useState(false);
  const [editing, setEditing] = useState<CreatorWork | null>(() => {
    if (!incoming || incoming.asset.kind === "audio") return null;
    return (
      initial.works.find((w) => w.assetId === incoming.asset.id) ??
      draftWork(incoming.asset, incoming.prompt)
    );
  });
  const blocker = useBlocker(dirty || busy);
  useBeforeUnload(
    useCallback(
      (event) => {
        if (dirty || busy) event.preventDefault();
      },
      [dirty, busy],
    ),
  );
  const update = (next: Partial<CreatorPage>) => {
    setPage((s) => ({ ...s, ...next }));
    setDirty(true);
  };
  const publishable = page.name.trim() && !busy && !conflict;
  const save = async (isPublic: boolean) => {
    if (lock.current || !publishable) return;
    lock.current = true;
    setBusy(true);
    try {
      const saved = await saveCreatorPage({ ...page, public: isPublic });
      setPage(saved);
      setDirty(false);
      setPreview(false);
      toast.success(
        t(isPublic ? "creator.published" : page.public ? "creator.unpublished" : "creator.saved"),
      );
    } catch (e) {
      if (e instanceof ApiError && e.code === 55008) setConflict(true);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };
  const share = async () => {
    const ok = await shareCreator(page.id);
    if (ok) toast.success(t("creator.copied"));
    else toast.error(t("generation:record.copyFailed"));
  };
  const view = { ...page, avatarUrl: avatarUrl || undefined };
  return (
    <div ref={top} className="cr-page cr-editor" aria-busy={busy} inert={busy}>
      <div className="cr-nav">
        {preview ? (
          <Button variant="ghost" disabled={busy} onClick={() => setPreview(false)}>
            <ArrowLeft />
            {t("creator.back")}
          </Button>
        ) : (
          <Link to="/profile">
            <ArrowLeft size={16} />
            {t("account")}
          </Link>
        )}
        {page.public && !dirty && (
          <Button variant="outline" onClick={() => void share()}>
            <Link2 />
            {t("creator.share")}
          </Button>
        )}
        {!preview ? (
          <Button variant="outline" onClick={() => setPreview(true)} disabled={busy}>
            <Eye />
            {t("creator.preview")}
          </Button>
        ) : (
          <Button
            onClick={() => void save(true)}
            disabled={!publishable || (page.public && !dirty)}
          >
            <Globe2 />
            {t(page.public ? "creator.update" : "creator.publish")}
          </Button>
        )}
      </div>
      {conflict && (
        <p role="alert" className="cr-message">
          {t("creator.conflict")}{" "}
          <Button variant="outline" onClick={() => window.location.reload()}>
            {t("creator.reload")}
          </Button>
        </p>
      )}
      {preview ? (
        <>
          <p role="status" className="cr-message">
            {t("creator.previewHint", { count: page.works.filter((w) => w.public).length })}
          </p>
          <VisitorView page={view} preview />
        </>
      ) : (
        <>
          <section className="cr-editor-head">
            <div className="cr-heading">
              <h1>{t("creator.title")}</h1>
              <span className="cr-state">
                {page.public ? <Globe2 /> : <LockKeyhole />}
                {t(page.public ? "creator.visible" : "creator.private")}
              </span>
            </div>
            <div className="cr-editor-form">
              <div className="cr-avatar-editor">
                <UserAvatar
                  userId={page.id}
                  name={page.name || t("creator.author")}
                  src={page.showAvatar ? avatarUrl : null}
                  size={88}
                />
                <Link to="/profile?tab=profile">
                  <Camera size={15} />
                  {t("editAvatar")}
                </Link>
              </div>
              <div className="cr-fields">
                <label>
                  {t("creator.byline")}
                  <Input
                    value={page.name}
                    maxLength={64}
                    placeholder={t("creator.author")}
                    onChange={(e) => update({ name: e.target.value })}
                  />
                </label>
                <label>
                  {t("creator.bio")}
                  <Textarea
                    maxLength={500}
                    value={page.bio}
                    placeholder={t("creator.bioHint")}
                    onChange={(e) => update({ bio: e.target.value })}
                  />
                </label>
                {avatarUrl && (
                  <label className="cr-check">
                    <input
                      type="checkbox"
                      checked={page.showAvatar}
                      onChange={(e) => update({ showAvatar: e.target.checked })}
                    />
                    {t("creator.showAvatar")}
                  </label>
                )}
              </div>
            </div>
          </section>
          <section className="cr-collection">
            <div className="cr-heading">
              <h2>
                {t("creator.works")} <span>{page.works.length}</span>
              </h2>
              {page.works.length > 0 && (
                <Button variant="outline" onClick={() => setPick(true)}>
                  <Plus />
                  {t("creator.add")}
                </Button>
              )}
            </div>
            {!page.works.length ? (
              <div className="cr-empty">
                <ImagePlus />
                <p>{t("creator.start")}</p>
                <Button onClick={() => setPick(true)}>
                  <Plus />
                  {t("creator.add")}
                </Button>
              </div>
            ) : (
              <div className="cr-grid">
                {page.works.map((w) => (
                  <article className="cr-tile" key={w.assetId}>
                    <button
                      type="button"
                      aria-label={w.title}
                      className="cr-frame"
                      onClick={() => setEditing(w)}
                    >
                      <WorkMedia work={w} />
                      <span className="cr-badge">
                        {t(
                          w.cover
                            ? "creator.coverLabel"
                            : w.public
                              ? "creator.included"
                              : "creator.private",
                        )}
                      </span>
                      <PenLine className="cr-play" aria-hidden />
                    </button>
                    <div className="cr-heading">
                      <strong dir="auto">{w.title}</strong>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        title={t("creator.remove")}
                        aria-label={t("creator.removeName", { name: w.title })}
                        onClick={() => update({ works: page.works.filter((item) => item !== w) })}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
          <div className="cr-save">
            <span role="status">
              {t(dirty ? "creator.unsaved" : page.public ? "creator.live" : "creator.privateHint")}
            </span>
            {page.public && (
              <Button variant="outline" disabled={!publishable} onClick={() => void save(false)}>
                {t("creator.withdraw")}
              </Button>
            )}
            <Button
              disabled={!publishable || (page.public && !dirty)}
              onClick={() => (page.public ? setPreview(true) : void save(false))}
            >
              {t(page.public ? "creator.review" : "creator.save")}
            </Button>
            {!page.public && (
              <Button disabled={!publishable} variant="outline" onClick={() => setPreview(true)}>
                {t("creator.review")}
              </Button>
            )}
          </div>
          <AssetPickerDialog
            open={pick}
            onOpenChange={setPick}
            limit={1}
            title={t("creator.add")}
            reasonOf={(asset) =>
              asset.kind === "audio"
                ? t("creator.mediaOnly")
                : page.works.some((w) => w.assetId === asset.id)
                  ? t("creator.already")
                  : null
            }
            onConfirm={(items) => {
              const asset = items[0];
              if (asset && asset.kind !== "audio") setEditing(draftWork(asset));
            }}
          />
          {editing && (
            <WorkForm
              initial={editing}
              onClose={() => setEditing(null)}
              onSave={(work) => {
                update({ works: putWork(page.works, work) });
                setEditing(null);
              }}
            />
          )}
        </>
      )}
      {blocker.state === "blocked" && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) blocker.reset();
          }}
        >
          <DialogContent>
            <DialogTitle>{t("creator.leave")}</DialogTitle>
            <DialogDescription>{t("creator.unsaved")}</DialogDescription>
            <div className="cr-toolbar">
              <Button variant="outline" onClick={() => blocker.reset()}>
                {t("creator.back")}
              </Button>
              <Button disabled={busy} onClick={() => blocker.proceed()}>
                {t("creator.discard")}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export default function CreatorEditor() {
  const { t } = useTranslation("profile");
  const location = useLocation();
  const navigate = useNavigate();
  const user = useMeStore((s) => s.me);
  const [initial] = useState(
    () => location.state as { item?: GeneratedItemDto; owner?: string } | null,
  );
  const [response, setResponse] = useState<{ owner: string; page: CreatorPage | null } | null>(
    null,
  );
  const current = response?.owner === user?.id ? response : null;
  const page = current?.page;
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (initial && location.state)
      void navigate(location.pathname + location.search, { replace: true, state: null });
  }, [initial, location, navigate]);
  useEffect(() => {
    let active = true;
    const owner = user?.id;
    if (owner)
      void getMyCreatorPage()
        .then((v) => {
          if (active) setResponse({ owner, page: v });
        })
        .catch(() => {
          if (active) setResponse({ owner, page: null });
        });
    return () => {
      active = false;
    };
  }, [user?.id, attempt]);
  if (current && !page)
    return (
      <div className="cr-empty">
        <p>{t("creator.failed")}</p>
        <Button
          onClick={() => {
            setResponse(null);
            setAttempt((a) => a + 1);
          }}
        >
          {t("retry")}
        </Button>
      </div>
    );
  if (!user || !page)
    return (
      <p role="status" className="cr-empty">
        {t("loading")}
      </p>
    );
  return (
    <Editor
      key={user.id}
      initial={{ ...page, name: page.name || user.nickname || "" }}
      avatarUrl={user.avatarUrl}
      incoming={initial?.owner === user.id ? initial.item : undefined}
      previewOnOpen={new URLSearchParams(location.search).has("preview")}
    />
  );
}
