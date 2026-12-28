package repository

import (
	"context"

	"gorm.io/gorm"

	"video-canvas/internal/model"
)

const relaySyncKey = "pricing_relay_sync"

// LastRelaySync 只取最后一次完成的核价报告。未执行过时返回空字符串。
func (r *AIConfigRepository) LastRelaySync(ctx context.Context) (string, error) {
	var row model.SystemSetting
	err := r.db.WithContext(ctx).Where("key = ?", relaySyncKey).Limit(1).Find(&row).Error
	return row.Value, err
}

// ApplyRelayPrices 与定价设置共用事务锁。网络请求在锁外，报告和每个模型各自比较快照，防止旧请求覆盖新配置。
func (r *AIConfigRepository) ApplyRelayPrices(ctx context.Context, previous, report string, actor uint64, changes []SaveModelInput) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("SELECT pg_advisory_xact_lock(73102601)").Error; err != nil {
			return err
		}
		repo := NewAIConfigRepository(tx)
		current, err := repo.LastRelaySync(ctx)
		if err != nil {
			return err
		}
		if current != previous {
			return ErrRevisionConflict
		}
		for _, change := range changes {
			// 助手审批单专有的重放校验不适用于同步任务，审计在同一外层事务中写入。
			audit := change.Audit
			change.Audit = nil
			if _, err := repo.SaveModel(ctx, change); err != nil {
				return err
			}
			if err := tx.Create(audit).Error; err != nil {
				return err
			}
		}
		return NewSystemSettingRepository(tx).SetMany(ctx, map[string]string{relaySyncKey: report}, actor)
	})
}
