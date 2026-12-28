package payment_test

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"video-canvas/internal/payment"
	"video-canvas/internal/payment/epay"
)

type zpayTransport func(*http.Request) (*http.Response, error)

func (f zpayTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestZpay(t *testing.T) {
	cfg := payment.Config{"api_base": "https://zpayz.cn/submit.php", "pid": "1001", "key": epayVectorKey}
	t.Run("商户通过余额接口校验，不能用空响应或失败响应启用渠道", func(t *testing.T) {
		for _, tc := range []struct {
			body string
			ok   bool
		}{
			{`{"code":1,"balance":"0.00"}`, true},
			{`{"code":"1","balance":12.01}`, true},
			{`{"code":1}`, false},
			{`{"code":0,"msg":"商户不匹配"}`, false},
			{`{"code":1,"balance":"1.00","pid":"another"}`, false},
		} {
			cli := &http.Client{Transport: zpayTransport(func(r *http.Request) (*http.Response, error) {
				q := r.URL.Query()
				if r.Method != "GET" || r.URL.Host != "zpayz.cn" || r.URL.Path != "/api.php" || q.Get("act") != "balance" || q.Get("pid") != "1001" || q.Get("key") != epayVectorKey {
					t.Error("unexpected verification request")
				}
				return &http.Response{StatusCode: 200, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(tc.body))}, nil
			})}
			err := epay.New(cli).Probe(context.Background(), cfg)
			if (err == nil) != tc.ok {
				t.Fatal(tc.body, err)
			}
		}
	})
	t.Run("支付宝跳转由商户订单号关联，回跳网址不带参数", func(t *testing.T) {
		req := payment.CreateReq{OrderNo: "VC123456", Method: "alipay", Subject: "Miiqo 胡萝卜充值 · 100 根", AmountFen: 100, NotifyURL: "https://miiqo.cn/api/v1/payment/notify/epay", ReturnURL: "https://miiqo.cn/pay/return?order_no=VC123456"}
		checkout, err := epay.New(nil).CreateOrder(t.Context(), cfg, req)
		if err != nil {
			t.Fatal(err)
		}
		u, err := url.Parse(checkout.Value)
		if err != nil {
			t.Fatal(err)
		}
		q := u.Query()
		if checkout.Mode != payment.CheckoutRedirect || u.Host != "zpayz.cn" || u.Path != "/submit.php" || q.Get("type") != "alipay" || q.Get("name") != req.Subject || q.Get("money") != "1.00" || q.Get("out_trade_no") != req.OrderNo || q.Get("notify_url") != req.NotifyURL || q.Get("return_url") != "https://miiqo.cn/pay/return" || q.Get("sign") == "" || q.Has("key") {
			t.Fatal("unexpected checkout")
		}
	})
}
