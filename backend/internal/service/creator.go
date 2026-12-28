package service

import (
	"context"
	"errors"
	"io"
	"mime"
	"path"
	"strconv"
	"strings"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/idcodec"
	"video-canvas/internal/provider"
	"video-canvas/internal/repository"
)

// CreatorRepo 将公开范围校验和素材归属查询放在同一数据库快照。
type CreatorRepo interface {
	Read(context.Context, uint64, bool) (*model.CreatorPage, []repository.CreatorEntry, error)
	Save(context.Context, uint64, model.CreatorDraft) error
	PublicAsset(context.Context, uint64, uint64) (uint64, error)
	Avatar(context.Context, uint64) (*model.User, error)
	Featured(context.Context) ([]repository.CreatorEntry, error)
	SetFeatured(context.Context, uint64, uint64, bool) error
}

// CreatorMedia opens creator-owned media and resolves public file URLs.
type CreatorMedia interface {
	FileURL(string) string
	Open(context.Context, uint64, uint64) (*provider.AssetFile, error)
	OpenStored(context.Context, uint64, string) (io.ReadCloser, error)
}

// CreatorService applies portfolio visibility and ownership rules.
type CreatorService struct {
	repo  CreatorRepo
	media CreatorMedia
}

// NewCreatorService creates a creator portfolio service.
func NewCreatorService(repo CreatorRepo, media CreatorMedia) *CreatorService {
	return &CreatorService{repo: repo, media: media}
}

func creatorError(err error) error {
	switch {
	case errors.Is(err, repository.ErrNotFound), errors.Is(err, provider.ErrAssetNotFound):
		return errcode.ErrCreatorMissing
	case errors.Is(err, repository.ErrRevisionConflict):
		return errcode.ErrCreatorConflict
	default:
		return err
	}
}

// Mine 只有本人可见编辑所需的资产编号、版本与私有作品。
func (s *CreatorService) Mine(ctx context.Context, user uint64) (*model.CreatorPageView, error) {
	return s.page(ctx, user, false)
}

// Public 查询发布后的访客视图。
func (s *CreatorService) Public(ctx context.Context, user uint64) (*model.CreatorPageView, error) {
	return s.page(ctx, user, true)
}

func (s *CreatorService) page(ctx context.Context, user uint64, public bool) (*model.CreatorPageView, error) {
	// 1. 旧账号首次进入时提供空白草稿，访问者看不到未发布的页面。
	p, rows, err := s.repo.Read(ctx, user, public)
	if !public && errors.Is(err, repository.ErrNotFound) {
		return &model.CreatorPageView{ID: idcodec.Encode(user), Works: []model.CreatorWorkView{}}, nil
	}
	if err != nil {
		return nil, creatorError(err)
	}
	if p.UserID != user || public && !p.Public {
		return nil, errcode.ErrCreatorMissing
	}
	// 2. 公开接口返回可随时撤回的媒体入口，避免暴露原存储地址。
	v := &model.CreatorPageView{ID: idcodec.Encode(user), Name: p.Name, Bio: p.Bio, Public: p.Public, ShowAvatar: p.ShowAvatar, Works: []model.CreatorWorkView{}}
	if !public {
		v.Revision = p.Revision
	}
	if public && p.ShowAvatar {
		v.AvatarURL = "/api/v1/creators/" + v.ID + "/avatar"
	}
	for _, row := range rows {
		if row.UserID != user || public && !row.Public {
			continue
		}
		w := workView(row)
		if !public {
			w.AssetID = strconv.FormatUint(row.AssetID, 10)
			w.Src = s.media.FileURL(row.StorageKey)
		}
		v.Works = append(v.Works, w)
	}
	return v, nil
}

func workView(row repository.CreatorEntry) model.CreatorWorkView {
	id, author := idcodec.Encode(row.ID), idcodec.Encode(row.UserID)
	return model.CreatorWorkView{ID: id, AuthorID: author, Author: row.Author, Title: row.Title, Description: row.Description,
		Public: row.Public, Cover: row.Cover, Prompt: row.Prompt, Kind: row.Kind, AllowRemix: row.AllowRemix && row.Prompt != "",
		Featured: row.Featured, Src: "/api/v1/creators/" + author + "/works/" + id + "/media"}
}

// Save 完整提交一份作品集；重复素材、私有封面、空署名或无提示词同款均在写入前拒绝。
func (s *CreatorService) Save(ctx context.Context, user uint64, draft model.CreatorDraft) (*model.CreatorPageView, error) {
	// 1. 公开的描述与提示词只使用作者本次确认的字段，不读取任务输入。
	draft.Name = strings.TrimSpace(draft.Name)
	draft.Bio = strings.TrimSpace(draft.Bio)
	if draft.Name == "" || draft.Works == nil {
		return nil, errcode.ErrInvalidParams
	}
	seen := make(map[uint64]bool, len(draft.Works))
	cover := false
	for i := range draft.Works {
		w := &draft.Works[i]
		w.Title = strings.TrimSpace(w.Title)
		w.Prompt = strings.TrimSpace(w.Prompt)
		w.Description = strings.TrimSpace(w.Description)
		if seen[w.AssetID] || w.AssetID == 0 || w.Title == "" {
			return nil, errcode.ErrInvalidParams
		}
		if w.Cover && (cover || !w.Public) {
			return nil, errcode.ErrInvalidParams
		}
		if w.AllowRemix && w.Prompt == "" {
			return nil, errcode.ErrInvalidParams
		}
		seen[w.AssetID] = true
		cover = cover || w.Cover
	}
	// 2. 仓储在同一事务内检查版本与资产所有者，保存后重新读取当前状态。
	err := s.repo.Save(ctx, user, draft)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, errcode.ErrAssetNotFound
	}
	if err != nil {
		return nil, creatorError(err)
	}
	return s.Mine(ctx, user)
}

// Media 每次访问、拖动视频都重新确认页面和作品仍然可见。
func (s *CreatorService) Media(ctx context.Context, user, work uint64) (*provider.AssetFile, error) {
	assetID, err := s.repo.PublicAsset(ctx, user, work)
	if err != nil {
		return nil, creatorError(err)
	}
	file, err := s.media.Open(ctx, user, assetID)
	if err != nil {
		return nil, creatorError(err)
	}
	if file.Asset.UserID != user || (file.Asset.Kind != "image" && file.Asset.Kind != "video") {
		if closeErr := file.Body.Close(); closeErr != nil {
			return nil, errcode.ErrCreatorMissing
		}
		return nil, errcode.ErrCreatorMissing
	}
	return file, nil
}

// Avatar 头像必须由作者明确勾选展示，关闭主页后原地址失效。
func (s *CreatorService) Avatar(ctx context.Context, user uint64) (*provider.AssetFile, error) {
	u, err := s.repo.Avatar(ctx, user)
	if err != nil {
		return nil, creatorError(err)
	}
	body, err := s.media.OpenStored(ctx, u.AvatarStorageID, u.AvatarKey)
	if err != nil {
		return nil, errcode.ErrCreatorMissing
	}
	return &provider.AssetFile{Asset: &model.Asset{MimeType: mime.TypeByExtension(path.Ext(u.AvatarKey))}, Body: body}, nil
}

// Featured 只返回仍公开且被运营选中的内容。
func (s *CreatorService) Featured(ctx context.Context) ([]model.CreatorWorkView, error) {
	rows, err := s.repo.Featured(ctx)
	if err != nil {
		return nil, err
	}
	items := make([]model.CreatorWorkView, 0, len(rows))
	for _, row := range rows {
		if row.Public && row.Featured {
			items = append(items, workView(row))
		}
	}
	return items, nil
}

// SetFeatured 操作权限由后台路由统一校验。
func (s *CreatorService) SetFeatured(ctx context.Context, user, work uint64, on bool) error {
	return creatorError(s.repo.SetFeatured(ctx, user, work, on))
}
