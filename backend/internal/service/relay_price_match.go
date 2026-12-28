package service

import (
	"context"
	"encoding/json"
	"strconv"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/configbody"
	"video-canvas/internal/provider/modelcfg"
	"video-canvas/internal/repository"
)

// relayBinding 严格匹配本地型号、渠道和上游型号。订阅模型、其他渠道或复杂定价不套用同名价格。
func relayBinding(cfg *modelcfg.ModelConfig) (string, bool) {
	if len(cfg.Channels) != 1 || cfg.Pricing.Pending || len(cfg.Pricing.Tiers) != 0 {
		return "", false
	}
	ref := cfg.Channels[0]
	switch cfg.Key {
	case "gpt-image-2", "gpt-image-2.5", "gpt-image-2.6":
		return "unit", cfg.Kind == modelcfg.KindImage && cfg.Pricing.Billing == modelcfg.BillingPerCall && ref.Channel == "11lab-image" && ref.UpstreamModel == cfg.Key
	case "muse-image":
		return "unit", cfg.Kind == modelcfg.KindImage && cfg.Pricing.Billing == modelcfg.BillingPerCall && ref.Channel == "muse" && ref.UpstreamModel == "muse-image-2.0"
	case "muse-video":
		return "per_second", cfg.Kind == modelcfg.KindVideo && cfg.Pricing.Billing == modelcfg.BillingPerSecond && ref.Channel == "muse" && ref.UpstreamModel == "muse-video-2.0" && relayDuration(cfg)
	}
	return "", false
}

// relayDuration 确保所有可选时长都落在中转站按整秒线性计费的区间。
func relayDuration(cfg *modelcfg.ModelConfig) bool {
	d, ok := cfg.Capabilities.Params.Get(modelcfg.DurationParam)
	return ok && d.Type == "number" && d.Min != nil && *d.Min >= 4 && d.Max != nil && *d.Max <= 60
}

func (s *RelayPriceService) compare(ctx context.Context, row repository.PublishedModel, rates map[string]model.RelayRate, actor uint64) (model.RelayPriceItem, *repository.SaveModelInput) {
	item := model.RelayPriceItem{Key: row.Key, Label: row.Key, Status: "invalid"}
	cfg, issues := modelcfg.ParseModel(row.Body)
	if cfg == nil || len(issues) > 0 || cfg.Key != row.Key || cfg.Kind != row.Kind {
		return item, nil
	}
	p := cfg.Pricing
	item.Label, item.Billing, item.Amount = cfg.Label, p.Billing, p.Unit
	if p.Billing == modelcfg.BillingPerSecond {
		item.Amount = p.PerSecond
	}
	if p.Token != nil {
		item.Input, item.Output = p.Token.In, p.Token.Out
	}
	item.Before = item.Amount
	field, ok := relayBinding(cfg)
	if !ok {
		if field == "" {
			item.Status = "manual"
		}
		return item, nil
	}
	rate := rates[cfg.Channels[0].UpstreamModel]
	item.Source = rate.Source
	switch rate.Status {
	case "missing", "source_error", "invalid":
		item.Status = rate.Status
		return item, nil
	case "quoted":
		if rate.Amount <= 0 {
			return item, nil
		}
	default:
		item.Status = "source_error"
		return item, nil
	}
	if item.Amount == rate.Amount {
		item.Status = "unchanged"
		return item, nil
	}
	body, err := replaceRelayAmount(row.Body, field, rate.Amount)
	if err != nil {
		return item, nil
	}
	ptr, err := s.ai.checkEnableable(ctx, row.Key, body)
	if err != nil {
		return item, nil
	}
	item.Amount, item.Status = rate.Amount, "updated"
	detail, err := json.Marshal(item)
	if err != nil {
		return model.RelayPriceItem{Key: row.Key, Label: row.Key, Status: "invalid"}, nil
	}
	return item, &repository.SaveModelInput{
		BaseSHA256: configbody.ModelSHA256(row.Body, row.Enabled), ExpectedEnabled: &row.Enabled,
		Pointer: ptr, Body: body, CreatedBy: actor, Note: "中转站价格同步 " + item.Source,
		Audit: &model.AIAuditLog{ActorID: actor, Action: model.AuditModelUpdate, TargetType: "model", TargetKey: row.Key, DetailJSON: model.JSONText(detail)},
	}
}

// replaceRelayAmount 只替换售价数字。保留成本、其他扩展字段和有序的 capabilities.params。
func replaceRelayAmount(body []byte, field string, amount int) ([]byte, error) {
	var root, pricing map[string]json.RawMessage
	if err := json.Unmarshal(body, &root); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(root["pricing"], &pricing); err != nil {
		return nil, err
	}
	if pricing[field] == nil {
		return nil, repository.ErrRevisionConflict
	}
	pricing[field] = json.RawMessage(strconv.Itoa(amount))
	data, err := json.Marshal(pricing)
	if err != nil {
		return nil, err
	}
	root["pricing"] = data
	return json.Marshal(root)
}
