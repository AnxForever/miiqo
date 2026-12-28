/** 作品的发布字段与媒体地址分离，访客拿不到资产编号。 */
export interface CreatorWork {
  id: string;
  assetId?: string;
  authorId?: string;
  author?: string;
  title: string;
  description: string;
  kind: "image" | "video";
  src: string;
  prompt: string;
  reveal: boolean;
  public: boolean;
  allowRemix: boolean;
  cover: boolean;
  featured: boolean;
}

export interface CreatorPage {
  id: string;
  revision: number;
  name: string;
  bio: string;
  public: boolean;
  showAvatar: boolean;
  avatarUrl?: string;
  works: CreatorWork[];
}

export interface BackendCreatorWork {
  id: string;
  author_id: string;
  author: string;
  asset_id?: string;
  title: string;
  description: string;
  kind: "image" | "video";
  src: string;
  prompt?: string;
  public: boolean;
  allow_remix: boolean;
  cover: boolean;
  featured: boolean;
}

export interface BackendCreatorPage {
  id: string;
  revision?: number;
  name: string;
  bio: string;
  public: boolean;
  show_avatar: boolean;
  avatar_url?: string;
  works: BackendCreatorWork[] | null;
}
