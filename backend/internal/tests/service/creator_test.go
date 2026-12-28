package service_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/repository"
	"video-canvas/internal/service"
)

type creatorFake struct {
	service.CreatorRepo
	page  model.CreatorPage
	work  repository.CreatorEntry
	saves int
}

func (f *creatorFake) Read(_ context.Context, id uint64, public bool) (*model.CreatorPage, []repository.CreatorEntry, error) {
	if id != f.page.UserID || (public && !f.page.Public) {
		return nil, nil, repository.ErrNotFound
	}
	return &f.page, []repository.CreatorEntry{f.work}, nil
}
func (f *creatorFake) Save(_ context.Context, _ uint64, _ model.CreatorDraft) error {
	f.saves++
	return repository.ErrRevisionConflict
}

func TestCreatorPrivacy(t *testing.T) {
	f := &creatorFake{page: model.CreatorPage{UserID: 17, Name: "纸船", Public: true, Revision: 3},
		work: repository.CreatorEntry{CreatorWork: model.CreatorWork{BaseModel: model.BaseModel{ID: 13}, AssetID: 90991, UserID: 17, Public: true, Title: "河岸"}, Kind: "image", StorageKey: "private/scene.webp"}}
	s := service.NewCreatorService(f, nil)
	p, err := s.Public(t.Context(), 17)
	if err != nil || len(p.Works) != 1 || p.Works[0].Title != "河岸" {
		t.Fatalf("公开作品不可见: %#v %v", p, err)
	}
	raw, _ := json.Marshal(p)
	for _, secret := range []string{"private/", "90991", "asset_id", "email", "username", "storage_key", "revision", "prompt"} {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("公开信息泄露 %s", secret)
		}
	}
	f.work.Public = false
	p, err = s.Public(t.Context(), 17)
	if err != nil || len(p.Works) > 0 {
		t.Fatal("私有作品不应返回")
	}
	f.page.Public = false
	if _, err := s.Public(t.Context(), 17); !errors.Is(err, errcode.ErrCreatorMissing) {
		t.Fatal("撤回后必须无法访问")
	}
}

func TestCreatorAtomicValidation(t *testing.T) {
	f := &creatorFake{}
	s := service.NewCreatorService(f, nil)
	w := model.CreatorWorkDraft{AssetID: 1, Title: "灯塔", Public: true}
	for _, items := range [][]model.CreatorWorkDraft{{w, w}, {{AssetID: 1, Title: " ", Public: true}}, {{AssetID: 1, Title: "测试", AllowRemix: true}}, {{AssetID: 1, Title: "测试", Cover: true}}} {
		if _, err := s.Save(t.Context(), 1, model.CreatorDraft{Name: "小夏", Works: items}); err == nil {
			t.Fatal("异常内容被接受")
		}
	}
	if f.saves != 0 {
		t.Fatal("无效内容触发写入")
	}
	if _, err := s.Save(t.Context(), 1, model.CreatorDraft{Name: "小夏", Works: []model.CreatorWorkDraft{w}}); !errors.Is(err, errcode.ErrCreatorConflict) {
		t.Fatal("过期版本应提示刷新")
	}
}
