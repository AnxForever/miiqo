package relayprice

import "net/http"

// SetTransportForTest 让测试替换外部响应，保留正式的超时和重定向策略。
func (c *Client) SetTransportForTest(transport http.RoundTripper) { c.http.Transport = transport }
