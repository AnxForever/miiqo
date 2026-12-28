package repository_test

import (
	"testing"

	"video-canvas/internal/model"
	. "video-canvas/internal/repository"
)

func TestRegistrationAddress(t *testing.T) {
	db := isolatedDB(t, &model.User{})
	mkUser(t, db, "member", "first.last+old@gmail.com", model.RoleUser, model.UserStatusActive)
	repo := NewUserRepository(db)
	for email, want := range map[string]bool{"firstlast@gmail.com": true, "first.l.ast@GMAIL.COM": true, "other@gmail.com": false, "first.last@qq.com": false} {
		if exists, err := repo.EmailExists(t.Context(), email); err != nil || exists != want {
			t.Fatal(email, exists, err)
		}
	}
	if _, err := repo.GetByEmail(t.Context(), "firstlast@gmail.com"); err == nil {
		t.Fatal("注册去重不应改变登录匹配")
	}
}
