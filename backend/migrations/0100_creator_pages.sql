-- 创作者自选展示资料与作品。既有账号和资产默认没有公开记录。
CREATE TABLE creator_pages (
    id bigserial PRIMARY KEY,
    created_at timestamptz,
    updated_at timestamptz,
    deleted_at timestamptz,
    user_id bigint NOT NULL,
    name varchar(64) NOT NULL,
    bio varchar(500) NOT NULL,
    public boolean NOT NULL DEFAULT false,
    show_avatar boolean NOT NULL DEFAULT false,
    revision bigint NOT NULL
);
CREATE INDEX idx_creator_pages_deleted_at ON creator_pages(deleted_at);
CREATE UNIQUE INDEX idx_creator_pages_user_id ON creator_pages(user_id);

CREATE TABLE creator_works (
    id bigserial PRIMARY KEY,
    created_at timestamptz,
    updated_at timestamptz,
    deleted_at timestamptz,
    user_id bigint NOT NULL,
    asset_id bigint NOT NULL,
    title varchar(100) NOT NULL,
    description varchar(800) NOT NULL,
    prompt text NOT NULL,
    public boolean NOT NULL DEFAULT false,
    cover boolean NOT NULL DEFAULT false,
    allow_remix boolean NOT NULL DEFAULT false,
    featured boolean NOT NULL DEFAULT false
);
CREATE INDEX idx_creator_works_deleted_at ON creator_works(deleted_at);
CREATE UNIQUE INDEX uk_creator_work_asset ON creator_works(user_id, asset_id) WHERE deleted_at IS NULL;
