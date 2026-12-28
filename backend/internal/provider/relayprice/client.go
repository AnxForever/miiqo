// Package relayprice 读取米可两个中转站的公开售价，报价源和分组固定在服务端。
package relayprice

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"regexp"
	"slices"
	"sync"
	"time"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/outbound"
	"video-canvas/internal/provider/netguard"
)

const (
	maxResponse = 2 << 20
	videoModel  = "muse-video-2.0"
)

// Client 仅访问固定的 HTTPS 公开接口，不携带用户凭据。
type Client struct{ http *http.Client }

// New 创建禁用重定向的中转站报价客户端。
func New(ipAllowed func(net.IP) bool) *Client {
	cfg := &netguard.Config{IPAllowed: ipAllowed}
	cfg.ApplyDefaults()
	return &Client{http: outbound.Client("pricing.relay",
		netguard.NewClient(netguard.NewTransport(cfg), []string{"video.example.com", "image.example.com"}, 0))}
}

type relay struct {
	host   string
	group  string
	models []string
}
type statusResponse struct {
	Success bool `json:"success"`
	Data    struct {
		Currency string      `json:"quota_display_type"`
		Exchange json.Number `json:"usd_exchange_rate"`
	} `json:"data"`
}
type priceRow struct {
	Name   string      `json:"model_name"`
	Groups []string    `json:"enable_groups"`
	Type   *int        `json:"quota_type"`
	Price  json.Number `json:"model_price"`
	Mode   string      `json:"billing_mode"`
	Expr   string      `json:"billing_expr"`
}
type priceResponse struct {
	Success bool                   `json:"success"`
	Ratios  map[string]json.Number `json:"group_ratio"`
	Rows    []priceRow             `json:"data"`
}

// Fetch 分开读取两站。一站不可用时另一站仍可更新，缺报价的型号保留上次售价。
func (c *Client) Fetch(ctx context.Context) map[string]model.RelayRate {
	images := relay{"image.example.com", "生图", []string{"gpt-image-2", "gpt-image-2.5", "gpt-image-2.6", "muse-image-2.0"}}
	videos := relay{"video.example.com", "default", []string{videoModel}}
	var img map[string]model.RelayRate
	var wg sync.WaitGroup
	wg.Go(func() { img = c.load(ctx, images) })
	rates := c.load(ctx, videos)
	wg.Wait()
	for key, rate := range img {
		rates[key] = rate
	}
	return rates
}

// load 拒绝未知币种、失效分组和重复报价。单项无效时继续核对同站其他型号。
func (c *Client) load(ctx context.Context, r relay) map[string]model.RelayRate {
	ctx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()
	rates := make(map[string]model.RelayRate, len(r.models))
	for _, name := range r.models {
		rates[name] = model.RelayRate{Source: r.host, Status: "source_error"}
	}
	var status statusResponse
	var prices priceResponse
	if c.get(ctx, r.host+"/api/status", &status) != nil || !status.Success || status.Data.Currency != "CNY" {
		return rates
	}
	if c.get(ctx, r.host+"/api/pricing", &prices) != nil || !prices.Success || len(prices.Rows) == 0 {
		return rates
	}
	factor := positiveDecimal(status.Data.Exchange.String())
	ratio := positiveDecimal(prices.Ratios[r.group].String())
	if factor == nil || ratio == nil {
		return rates
	}
	factor.Mul(factor, ratio).Mul(factor, big.NewRat(model.CarrotsPerYuan, 1))
	for _, key := range r.models {
		rates[key] = r.lookup(prices.Rows, key, factor)
	}
	return rates
}

func (c *Client) get(ctx context.Context, path string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://"+path, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Cache-Control", "no-cache")
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("中转站响应 %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxResponse+1))
	if err != nil {
		return err
	}
	if len(raw) > maxResponse {
		return netguard.ErrResponseTooLarge
	}
	return json.Unmarshal(raw, out)
}

// lookup 只接受同名且属于指定分组的唯一报价。
func (r relay) lookup(rows []priceRow, name string, factor *big.Rat) model.RelayRate {
	rate := model.RelayRate{Source: r.host, Status: "missing"}
	for _, row := range rows {
		if row.Name != name || !slices.Contains(row.Groups, r.group) {
			continue
		}
		if rate.Status != "missing" {
			return model.RelayRate{Source: r.host, Status: "invalid"}
		}
		rate.Status = "invalid"
		amount := row.amount()
		if amount == nil {
			continue
		}
		units := amount.Mul(amount, factor)
		if !units.IsInt() || units.Cmp(big.NewRat(1_000_000, 1)) > 0 {
			continue
		}
		rate.Amount = int(units.Num().Int64())
		rate.Status = "quoted"
	}
	return rate
}

var decimalPattern = regexp.MustCompile(`^[0-9]{1,12}(?:\.[0-9]{1,18})?(?:[eE][+-]?[0-9]{1,2})?$`)

// positiveDecimal 按十进制原文精确换算，防止 0.02 被浮点尾差误判为非整数胡萝卜。
func positiveDecimal(raw string) *big.Rat {
	if !decimalPattern.MatchString(raw) {
		return nil
	}
	value, ok := new(big.Rat).SetString(raw)
	if !ok || value.Sign() <= 0 {
		return nil
	}
	return value
}

// 仅提取已知取整、上下限及计费维度完全相同的每秒单价。远端表达式只作为数据。
var videoRule = regexp.MustCompile(`^tier\("base",\s*u\("seconds"\)\s*==\s*nil\s*\?\s*0\.0\s*:\s*\(u\("seconds"\)\s*<=\s*0\s*\?\s*0\.0\s*:\s*max\(4\.0,\s*min\(60\.0,\s*floor\(u\("seconds"\)\s*\+\s*0\.5\)\)\)\s*\*\s*([0-9]+(?:\.[0-9]+)?)\)\)$`)

func (p priceRow) amount() *big.Rat {
	if p.Name == videoModel {
		match := videoRule.FindStringSubmatch(p.Expr)
		if p.Type == nil || *p.Type != 0 || p.Mode != "tiered_expr" || match == nil {
			return nil
		}
		return positiveDecimal(match[1])
	}
	if p.Type == nil || *p.Type != 1 || p.Mode != "" || p.Expr != "" {
		return nil
	}
	return positiveDecimal(p.Price.String())
}
