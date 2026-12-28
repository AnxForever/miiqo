import service from "@/utils/requests/service";
import { creatorPayload } from "@/utils/profile/creator";
import type { BackendCreatorPage, BackendCreatorWork, CreatorPage, CreatorWork } from "./type";

function mapWork(row: BackendCreatorWork): CreatorWork {
  return {
    id: row.id,
    authorId: row.author_id,
    author: row.author,
    assetId: row.asset_id,
    title: row.title,
    description: row.description,
    kind: row.kind,
    src: row.src,
    prompt: row.prompt ?? "",
    reveal: !!row.prompt,
    public: row.public,
    cover: row.cover,
    featured: row.featured,
    allowRemix: row.allow_remix && !!row.prompt,
  };
}

function mapPage(data: BackendCreatorPage): CreatorPage {
  return {
    id: data.id,
    revision: data.revision ?? 0,
    name: data.name,
    bio: data.bio,
    public: data.public,
    showAvatar: data.show_avatar,
    avatarUrl: data.avatar_url,
    works: (data.works ?? []).map(mapWork),
  };
}
export const getMyCreatorPage = () =>
  service.get<BackendCreatorPage>("/me/creator", undefined, { silent: true }).then(mapPage);
export const getCreatorPage = (id: string) =>
  service
    .get<BackendCreatorPage>("/creators/" + encodeURIComponent(id), undefined, { silent: true })
    .then(mapPage);
export const saveCreatorPage = (page: CreatorPage) =>
  service.put<BackendCreatorPage>("/me/creator", creatorPayload(page)).then(mapPage);
export async function getFeaturedWorks() {
  const data = await service.get<BackendCreatorWork[] | null>("/creators/featured", undefined, {
    silent: true,
  });
  return Array.isArray(data) ? data.map(mapWork) : [];
}
export const featureWork = (author: string, id: string, featured: boolean) =>
  service.put<null>(
    `/admin/settings/creators/${encodeURIComponent(author)}/works/${encodeURIComponent(id)}/featured`,
    { featured },
  );
