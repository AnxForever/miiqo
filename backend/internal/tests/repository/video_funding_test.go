package repository_test

import (
	"errors"
	"testing"
	"time"

	"gorm.io/datatypes"

	"video-canvas/internal/model"
	. "video-canvas/internal/repository"
)

func TestVideoFunding(t *testing.T) {
	db := isolatedDB(t, &model.CreditLedger{}, &model.PaymentOrder{}, &model.AIChannel{}, &model.AISecret{})
	r := NewGenerationTaskRepository(db)
	now := time.Now()
	for j := 1; j <= 4; j++ {
		id := uint64(j)
		order := model.PaymentOrder{ID: id, UserID: 1, OrderNo: string(rune('a' + j)), IdempotencyKey: string(rune('a' + j)), AmountFen: 80, PaidAmountFen: 80, Credits: 100, Status: model.PayOrderCredited, CreditedAt: &now, ProductSnapshot: datatypes.JSON(`{}`)}
		switch j {
		case 2:
			order.Status = "pending"
		case 3:
			order.UserID = 2
		case 4:
			order.PaidAmountFen = 10
		}
		if err := db.Create(&order).Error; err != nil {
			t.Fatal(err)
		}
		if err := db.Create(&model.CreditLedger{UserID: 1, Type: model.LedgerRecharge, Amount: 100, PaymentOrderID: &id}).Error; err != nil {
			t.Fatal(err)
		}
	}
	rows, err := r.VideoCreditEvents(t.Context(), 1)
	if err != nil || len(rows) != 4 {
		t.Fatal(err, rows)
	}
	for i, row := range rows {
		if (i == 0 && row.Principal != 80) || (i != 0 && row.Principal != 0) {
			t.Fatal(rows)
		}
	}
	if _, err := r.PaidVideoChannel(t.Context()); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
}
