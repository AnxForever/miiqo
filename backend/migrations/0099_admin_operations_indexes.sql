-- 经营概览按入账时间和注册时间聚合；部分索引只覆盖实际会进入日报的行。
CREATE INDEX idx_payment_orders_credited_at ON payment_orders (credited_at)
WHERE status = 'credited' AND credited_at IS NOT NULL;

CREATE INDEX idx_users_created_at ON users (created_at);
