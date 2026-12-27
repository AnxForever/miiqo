-- 1 元兑换 100 根胡萝卜。只初始化空商城，已建商品、订单快照、余额和流水均由原有流程管理。
INSERT INTO system_settings (key, value, updated_by, updated_at)
VALUES ('pricing_credits_per_yuan', '100', 0, now())
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = 0, updated_at = now()
WHERE system_settings.value <> EXCLUDED.value;

INSERT INTO recharge_products
    (name, price_fen, base_credits, bonus_credits, sort, on_sale, version, created_at, updated_at)
SELECT fen || ' 根胡萝卜', fen, fen, 0, position, true, 1, now(), now()
FROM (VALUES (100, 1), (500, 2), (1000, 3), (3000, 4), (5000, 5), (10000, 6), (20000, 7))
    AS packages(fen, position)
WHERE NOT EXISTS (SELECT 1 FROM recharge_products);
