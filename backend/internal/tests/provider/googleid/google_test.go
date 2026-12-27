package googleid_test

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/golang-jwt/jwt/v5"

	"video-canvas/internal/provider/googleid"
)

func TestGoogleIdentity(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	const clientID = "unit.apps.googleusercontent.com"
	verifier := googleid.New(clientID, &oidc.StaticKeySet{PublicKeys: []crypto.PublicKey{&key.PublicKey}})
	now := time.Now()
	for _, tc := range []struct {
		name      string
		overrides jwt.MapClaims
		accept    bool
	}{
		{"正确凭据", nil, true},
		{"受众不符", jwt.MapClaims{"aud": "wrong"}, false},
		{"签发方不符", jwt.MapClaims{"iss": "https://example.org"}, false},
		{"过期", jwt.MapClaims{"exp": now.Add(-time.Minute).Unix()}, false},
		{"第三方邮箱", jwt.MapClaims{"email": "user@example.org"}, false},
		{"未验证邮箱", jwt.MapClaims{"email_verified": false}, false},
		{"无主体", jwt.MapClaims{"sub": ""}, false},
		{"随机数不匹配", jwt.MapClaims{"nonce": "other"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			claims := jwt.MapClaims{"iss": "https://accounts.google.com", "aud": clientID, "sub": "user-id", "email": "Sky@gmail.com", "email_verified": true, "nonce": "once", "iat": now.Unix(), "exp": now.Add(time.Hour).Unix()}
			for name, value := range tc.overrides {
				claims[name] = value
			}
			raw, err := jwt.NewWithClaims(jwt.SigningMethodRS256, claims).SignedString(key)
			if err != nil {
				t.Fatal(err)
			}
			email, err := verifier.Verify(context.Background(), raw, "once")
			if tc.accept && (err != nil || email != "sky@gmail.com") {
				t.Fatal("有效凭据校验失败", err)
			}
			if !tc.accept && (err == nil || email != "") {
				t.Fatal("无效凭据不应返回邮箱")
			}
		})
	}
}
