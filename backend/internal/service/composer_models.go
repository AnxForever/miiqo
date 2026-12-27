package service

import (
	"context"
	"slices"

	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/provider"
	"video-canvas/internal/provider/modelcfg"
)

// ComposerModels 返回首页与对话输入框共用的媒体模型。访客只需要公开能力和售价。
func ComposerModels(ctx context.Context, registry provider.Registry, kind string) ([]provider.ModelInfo, error) {
	// 1. 限定创作模式，避免空种类返回文本和 Agent 模型。
	switch kind {
	case modelcfg.KindImage, modelcfg.KindVideo, modelcfg.KindAudio:
	default:
		return nil, errcode.ErrInvalidParams
	}
	models, err := registry.ListModels(ctx, kind)
	if err != nil {
		return nil, err
	}

	// 2. 沿用上架顺序，排除独立工具，按副本补齐输入框能力。
	items := make([]provider.ModelInfo, 0, len(models))
	for _, m := range models {
		if m.Kind != kind || m.Capabilities.AudioOperation != "" {
			continue
		}
		m.Pricing = m.Pricing.Public()
		m.Capabilities = composerCapabilities(kind, m.Capabilities.Public())
		items = append(items, m)
	}
	return items, nil
}

// composerCapabilities 让单张图片模型也能由对话服务按张拆单。
// 已配置的数量与供应商参数优先，清单和任务校验共用同一份规则。
func composerCapabilities(kind string, caps modelcfg.Capabilities) modelcfg.Capabilities {
	if kind != modelcfg.KindImage || modelcfg.FanoutParam(caps) != "" {
		return caps
	}
	for _, name := range []string{"count", "n", "num_images"} {
		if _, exists := caps.Params.Get(name); exists {
			return caps
		}
	}
	caps.Params = append(slices.Clip(caps.Params), modelcfg.ParamEntry{
		Name: "count", ParamField: modelcfg.ParamField{
			Type: modelcfg.ParamEnum, Label: "生成数量", Unit: "张", Open: true, Fanout: true,
			Options: []any{1, 2, 4}, Default: 1,
		},
	})
	return caps
}
