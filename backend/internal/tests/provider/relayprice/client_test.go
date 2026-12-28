package relayprice_test

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"

	"video-canvas/internal/provider/relayprice"
)

type feed func(*http.Request) (*http.Response, error)

func (f feed) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestRelayCatalog(t *testing.T) {
	const expr = `tier("base", u("seconds") == nil ? 0.0 : (u("seconds") <= 0 ? 0.0 : max(4.0, min(60.0, floor(u("seconds") + 0.5))) * 0.04))`
	for _, tc := range []struct {
		name, price, mode, group, expr, expected string
		amount                                   int
	}{
		{"decimal", "0.02", "", "生图", expr, "quoted", 2},
		{"fraction", "0.015", "", "生图", expr, "invalid", 0},
		{"zero", "0", "", "生图", expr, "invalid", 0},
		{"negative", "-1", "", "生图", expr, "invalid", 0},
		{"changed mode", "0.02", "tiered_expr", "生图", expr, "invalid", 0},
		{"wrong group", "0.02", "", "会员", expr, "missing", 0},
		{"video rule changed", "0.02", "", "生图", strings.Replace(expr, "60.0", "15.0", 1), "quoted", 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			client := relayprice.New(nil)
			client.SetTransportForTest(feed(func(r *http.Request) (*http.Response, error) {
				body := `{"success":true,"data":{"quota_display_type":"CNY","usd_exchange_rate":1}}`
				if r.URL.Path == "/api/pricing" {
					body = `{"success":true,"group_ratio":{"生图":1,"default":1},"data":[{"model_name":"gpt-image-2","quota_type":1,"billing_mode":"` + tc.mode + `","enable_groups":["` + tc.group + `"],"model_price":` + tc.price + `},{"model_name":"muse-video-2.0","quota_type":0,"billing_mode":"tiered_expr","enable_groups":["default"],"billing_expr":"` + strings.ReplaceAll(tc.expr, `"`, `\"`) + `"}]}`
				}
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body)), Header: http.Header{}}, nil
			}))
			rates := client.Fetch(context.Background())
			if got := rates["gpt-image-2"]; got.Status != tc.expected || got.Amount != tc.amount {
				t.Fatal(got)
			}
			video := rates["muse-video-2.0"]
			if tc.expr == expr && video.Amount != 4 || tc.expr != expr && video.Status != "invalid" {
				t.Fatal(video)
			}
			if rates["muse-image-2.0"].Status != "missing" {
				t.Fatal(rates)
			}
		})
	}
}

func TestRelayFailureIsolation(t *testing.T) {
	client := relayprice.New(nil)
	client.SetTransportForTest(feed(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host == "video.example.com" {
			return nil, errors.New("offline")
		}
		body := `{"success":true,"data":{"quota_display_type":"CNY","usd_exchange_rate":2}}`
		if r.URL.Path == "/api/pricing" {
			body = `{"success":true,"group_ratio":{"生图":0.5},"data":[
    {"model_name":"gpt-image-2","quota_type":1,"enable_groups":["生图"],"model_price":0.03},
    {"model_name":"gpt-image-2","quota_type":1,"enable_groups":["生图"],"model_price":0.04},
    {"model_name":"gpt-image-2.5","quota_type":1,"enable_groups":["生图"],"model_price":0.05}]}`
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body)), Header: http.Header{}}, nil
	}))
	rates := client.Fetch(context.Background())
	if rates["gpt-image-2"].Status != "invalid" || rates["gpt-image-2.5"].Amount != 5 || rates["muse-video-2.0"].Status != "source_error" {
		t.Fatal(rates)
	}
}
