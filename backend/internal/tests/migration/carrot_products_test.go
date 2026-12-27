package migration_test

import (
	"testing"

	"video-canvas/internal/migration"
	"video-canvas/internal/model"
)

func TestCarrotProducts(t *testing.T) {
	for _, existing := range []bool{false, true} {
		db := isolatedDB(t)
		ctx := t.Context()
		if err := migration.Run(ctx, db, migration.Options{FS: migrationsExcept(t, "0098_")}); err != nil {
			t.Fatal(err)
		}
		if existing {
			err := db.Exec("INSERT INTO recharge_products(name,price_fen,base_credits,bonus_credits,on_sale) VALUES ('预售',199,15,11,false)").Error
			if err != nil {
				t.Fatal(err)
			}
		}
		for range 2 {
			if err := migration.Run(ctx, db, migration.Options{}); err != nil {
				t.Fatal(err)
			}
		}
		var products []model.RechargeProduct
		if err := db.Order("sort,id").Find(&products).Error; err != nil {
			t.Fatal(err)
		}
		if existing {
			if len(products) != 1 || products[0].OnSale || products[0].BonusCredits != 11 || products[0].PriceFen != 199 {
				t.Fatal(products)
			}
			continue
		}
		prices := []int{100, 500, 1000, 3000, 5000, 10000, 20000}
		if len(products) != len(prices) {
			t.Fatal(products)
		}
		for i, p := range products {
			if !p.OnSale || p.PriceFen != prices[i] || p.BaseCredits != p.PriceFen || p.BonusCredits != 0 {
				t.Fatal(p)
			}
		}
	}
}
