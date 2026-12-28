package repository_test

import (
	"errors"
	"testing"

	"video-canvas/internal/model"
	"video-canvas/internal/repository"
)

func TestCreatorPortfolioRealDB(t *testing.T) {
	db := isolatedDB(t, &model.User{}, &model.Asset{}, &model.CreatorPage{}, &model.CreatorWork{})
	ctx := t.Context()
	for _, name := range []string{"first", "second"} {
		user := model.User{Username: name, Status: model.UserStatusActive}
		if err := db.Create(&user).Error; err != nil {
			t.Fatal(err)
		}
		for _, kind := range []string{"image", "video"} {
			a := model.Asset{UserID: user.ID, Kind: kind, StorageKey: name + "/" + kind, MimeType: kind + "/webp", Source: model.AssetSourceGenerated}
			if err := db.Create(&a).Error; err != nil {
				t.Fatal(err)
			}
		}
	}
	repo := repository.NewCreatorRepository(db)
	req := model.CreatorDraft{Name: "日落", Works: []model.CreatorWorkDraft{
		{AssetID: 1, Title: "镜头一", Public: true, Cover: true, Prompt: "远景", AllowRemix: true},
		{AssetID: 2, Title: "私有视频"},
	}}
	if err := repo.Save(ctx, 1, req); err != nil {
		t.Fatal(err)
	}
	if _, _, err := repo.Read(ctx, 1, true); !errors.Is(err, repository.ErrNotFound) {
		t.Fatal("主页应默认关闭")
	}
	if err := repo.Save(ctx, 1, req); !errors.Is(err, repository.ErrRevisionConflict) {
		t.Fatal("重复提交必须冲突")
	}
	req.Public = true
	req.Revision = 1
	if err := repo.Save(ctx, 1, req); err != nil {
		t.Fatal(err)
	}
	p, items, err := repo.Read(ctx, 1, true)
	if err != nil || p.Revision != 2 || len(items) != 1 || items[0].Kind != "image" {
		t.Fatalf("公开范围 %v %+v", err, items)
	}
	id := items[0].ID
	if _, err := repo.PublicAsset(ctx, 2, id); !errors.Is(err, repository.ErrNotFound) {
		t.Fatal("不同作者不能套用作品号")
	}
	if asset, err := repo.PublicAsset(ctx, 1, id); err != nil || asset != 1 {
		t.Fatalf("读取作品 %v %d", err, asset)
	}
	if err := repo.SetFeatured(ctx, 1, id, true); err != nil {
		t.Fatal(err)
	}
	if list, err := repo.Featured(ctx); err != nil || len(list) != 1 {
		t.Fatalf("精选 %v %d", err, len(list))
	}
	bad := model.CreatorDraft{Name: "冒用", Public: true, Works: req.Works}
	if err := repo.Save(ctx, 2, bad); !errors.Is(err, repository.ErrNotFound) {
		t.Fatal("不能发布他人的资产")
	}
	if _, _, err := repo.Read(ctx, 2, false); !errors.Is(err, repository.ErrNotFound) {
		t.Fatal("失败应回滚资料")
	}
	req.Public = false
	req.Revision = 2
	if err := repo.Save(ctx, 1, req); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.PublicAsset(ctx, 1, id); !errors.Is(err, repository.ErrNotFound) {
		t.Fatal("撤回后媒体仍可读")
	}
	if list, err := repo.Featured(ctx); err != nil || len(list) != 0 {
		t.Fatal("精选仍可见")
	}
	req.Revision = 3
	req.Public = true
	if err := repo.Save(ctx, 1, req); err != nil {
		t.Fatal(err)
	}
	if list, err := repo.Featured(ctx); err != nil || len(list) != 0 {
		t.Fatal("再次发布需要重新选择精选")
	}
	if err := db.Delete(&model.Asset{}, 1).Error; err != nil {
		t.Fatal(err)
	}
	if _, items, err := repo.Read(ctx, 1, true); err != nil || len(items) != 0 {
		t.Fatal("已删除素材仍在主页")
	}
	if err := db.Model(&model.User{}).Where("id=?", 1).Update("status", model.UserStatusDisabled).Error; err != nil {
		t.Fatal(err)
	}
	if _, _, err := repo.Read(ctx, 1, true); !errors.Is(err, repository.ErrNotFound) {
		t.Fatal("停用账号应隐藏")
	}
}
