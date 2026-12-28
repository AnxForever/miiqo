package repository

import (
	"context"
	"database/sql"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"video-canvas/internal/model"
)

// CreatorEntry 在作品可见性和素材归属均满足时才有结果。存储字段只供服务层打开文件。
type CreatorEntry struct {
	model.CreatorWork
	Kind       string
	StorageKey string
	Author     string
}

// CreatorRepository reads and writes creator portfolio records.
type CreatorRepository struct{ db *gorm.DB }

// NewCreatorRepository creates a creator portfolio repository.
func NewCreatorRepository(db *gorm.DB) *CreatorRepository { return &CreatorRepository{db: db} }

// creatorRows 是主页、详情、精选和媒体共用的读取范围。下架、停用和资源删除立即生效。
func creatorRows(db *gorm.DB, public bool) *gorm.DB {
	q := db.Table("creator_works AS w").
		Select("w.*, a.kind, a.storage_key, p.name AS author").
		Joins("JOIN creator_pages p ON p.user_id=w.user_id AND p.deleted_at IS NULL").
		Joins("JOIN users u ON u.id=w.user_id AND u.deleted_at IS NULL AND u.status=?", model.UserStatusActive).
		Joins("JOIN assets a ON a.id=w.asset_id AND a.user_id=w.user_id").
		Where("w.deleted_at IS NULL AND a.kind IN ? AND a.storage_key <> ''", []string{"image", "video"})
	if public {
		q = q.Where("p.public AND w.public")
	}
	return q
}

// Read 在同一快照中取回展示资料和所属作品。
func (r *CreatorRepository) Read(ctx context.Context, user uint64, public bool) (*model.CreatorPage, []CreatorEntry, error) {
	var page model.CreatorPage
	var works []CreatorEntry
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		q := tx.Model(&model.CreatorPage{}).Select("creator_pages.*").
			Joins("JOIN users u ON u.id=creator_pages.user_id AND u.status=? AND u.deleted_at IS NULL", model.UserStatusActive).
			Where("creator_pages.user_id=?", user)
		if public {
			q = q.Where("creator_pages.public")
		}
		if err := q.Take(&page).Error; err != nil {
			return translate(err)
		}
		return creatorRows(tx, public).Where("w.user_id=?", user).Order("w.id DESC").Scan(&works).Error
	}, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	return &page, works, err
}

// PublicAsset 每次取媒体重新验证作品仍然公开，不能拿其他作者的作品号替换路径。
func (r *CreatorRepository) PublicAsset(ctx context.Context, user, work uint64) (uint64, error) {
	var row CreatorEntry
	err := creatorRows(r.db.WithContext(ctx), true).Where("w.user_id=? AND w.id=?", user, work).Take(&row).Error
	return row.AssetID, translate(err)
}

// Avatar 仅解析主动公开的头像，存储地址不下发到浏览器。
func (r *CreatorRepository) Avatar(ctx context.Context, user uint64) (*model.User, error) {
	var u model.User
	err := r.db.WithContext(ctx).Model(&model.User{}).Select("users.avatar_key, users.avatar_storage_id").
		Joins("JOIN creator_pages p ON p.user_id=users.id AND p.public AND p.show_avatar AND p.deleted_at IS NULL").
		Where("users.id=? AND users.status=? AND users.avatar_key<>''", user, model.UserStatusActive).Take(&u).Error
	return &u, translate(err)
}

// Save 整批保存，版本不符或素材不可用时回滚全部写入。
func (r *CreatorRepository) Save(ctx context.Context, user uint64, input model.CreatorDraft) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := saveCreatorPage(tx, user, input); err != nil {
			return err
		}
		ids := make([]uint64, 0, len(input.Works))
		for _, w := range input.Works {
			ids = append(ids, w.AssetID)
		}
		if len(ids) > 0 {
			var assets []model.Asset
			err := tx.Select("id").Clauses(clause.Locking{Strength: "SHARE"}).
				Where("user_id=? AND id IN ? AND kind IN ? AND storage_key<>''", user, ids, []string{"image", "video"}).
				Order("id ASC").Find(&assets).Error
			if err != nil {
				return err
			}
			if len(assets) != len(ids) {
				return ErrNotFound
			}
		}
		return saveCreatorWorks(tx, user, input)
	})
}

func saveCreatorPage(tx *gorm.DB, user uint64, input model.CreatorDraft) error {
	p := model.CreatorPage{UserID: user, Name: input.Name, Bio: input.Bio, Public: input.Public, ShowAvatar: input.ShowAvatar, Revision: input.Revision + 1}
	var result *gorm.DB
	if input.Revision == 0 {
		result = tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&p)
	} else {
		result = tx.Model(&model.CreatorPage{}).Where("user_id=? AND revision=?", user, input.Revision).
			Select("Name", "Bio", "Public", "ShowAvatar", "Revision").Updates(&p)
	}
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected != 1 {
		return ErrRevisionConflict
	}
	return nil
}

// saveCreatorWorks 保留已有作品的分享地址。移除只删除发布记录，素材与生成历史由原模块管理。
func saveCreatorWorks(tx *gorm.DB, user uint64, input model.CreatorDraft) error {
	var current []model.CreatorWork
	if err := tx.Where("user_id=?", user).Find(&current).Error; err != nil {
		return err
	}
	byAsset := make(map[uint64]model.CreatorWork, len(current))
	for _, work := range current {
		byAsset[work.AssetID] = work
	}
	for _, draft := range input.Works {
		old := byAsset[draft.AssetID]
		delete(byAsset, draft.AssetID)
		w := model.CreatorWork{BaseModel: old.BaseModel, UserID: user, AssetID: draft.AssetID,
			Title: draft.Title, Description: draft.Description, Prompt: draft.Prompt, Public: draft.Public, Cover: draft.Cover, AllowRemix: draft.AllowRemix}
		w.Featured = old.Featured && input.Public && w.Public && w.Title == old.Title && w.Description == old.Description && w.Prompt == old.Prompt && w.AllowRemix == old.AllowRemix
		if w.ID == 0 {
			if err := tx.Create(&w).Error; err != nil {
				return err
			}
		} else if w != old {
			if err := tx.Model(&w).Where("user_id=?", user).Select("Title", "Description", "Prompt", "Public", "Cover", "AllowRemix", "Featured").Updates(&w).Error; err != nil {
				return err
			}
		}
	}
	for _, w := range byAsset {
		if err := tx.Where("user_id=? AND id=?", user, w.ID).Delete(&model.CreatorWork{}).Error; err != nil {
			return err
		}
	}
	return nil
}

// Featured 运营选中并且作者仍公开的作品。
func (r *CreatorRepository) Featured(ctx context.Context) ([]CreatorEntry, error) {
	var rows []CreatorEntry
	err := creatorRows(r.db.WithContext(ctx), true).Where("w.featured").Order("w.updated_at DESC,w.id DESC").Limit(40).Scan(&rows).Error
	return rows, err
}

// SetFeatured 与作者保存使用相同的加锁顺序，防止撤回与推荐交错。
func (r *CreatorRepository) SetFeatured(ctx context.Context, user, work uint64, on bool) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var page model.CreatorPage
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("user_id=? AND public", user).Take(&page).Error; err != nil {
			return translate(err)
		}
		var row CreatorEntry
		if err := creatorRows(tx, true).Where("w.user_id=? AND w.id=?", user, work).Take(&row).Error; err != nil {
			return translate(err)
		}
		return tx.Model(&model.CreatorWork{}).Where("user_id=? AND id=?", user, work).Update("featured", on).Error
	})
}
