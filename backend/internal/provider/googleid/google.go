// Package googleid 校验 Google Identity Services 返回的网页身份凭证。
package googleid

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
)

// Verifier 仅将 Google 自有并已验证的 Gmail 作为邮箱所有权证明。
type Verifier struct {
	clientID string
	tokens   *oidc.IDTokenVerifier
}

// New 将签发方和受众固定在服务端，公钥集由初始化层在进程内复用。
func New(clientID string, keys oidc.KeySet) *Verifier {
	return &Verifier{clientID: clientID, tokens: oidc.NewVerifier("https://accounts.google.com", keys, &oidc.Config{ClientID: clientID})}
}

// ClientID 返回用于官方登录按钮的公开客户端 ID。
func (v *Verifier) ClientID() string { return v.clientID }

// Verify 校验签名、签发方、有效期、客户端、随机数和邮箱归属。
func (v *Verifier) Verify(ctx context.Context, credential, nonce string) (string, error) {
	token, err := v.tokens.Verify(ctx, credential)
	if err != nil {
		return "", errors.New("invalid Google ID token")
	}
	now := time.Now()
	if token.Subject == "" || nonce == "" || token.Nonce != nonce || token.IssuedAt.Before(now.Add(-5*time.Minute)) || token.IssuedAt.After(now.Add(time.Minute)) {
		return "", errors.New("invalid Google sign-in request")
	}
	var claims struct {
		Email    string `json:"email"`
		Verified bool   `json:"email_verified"`
	}
	if err := token.Claims(&claims); err != nil || !claims.Verified {
		return "", errors.New("unverified Google email")
	}
	email := strings.ToLower(claims.Email)
	local, domain, ok := strings.Cut(email, "@")
	if !ok || local == "" || domain != "gmail.com" {
		return "", errors.New("expected a Gmail address")
	}
	return email, nil
}
