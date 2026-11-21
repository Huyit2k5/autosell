UPDATE "stores"
SET
  "name" = 'TwoChickens',
  "address" = CASE "address"
    WHEN 'Quầy nhận đồ Quán Hà (địa chỉ mẫu)' THEN 'Quầy nhận đồ TwoChickens (địa chỉ mẫu)'
    WHEN 'Quầy nhận đồ Quán Hà' THEN 'Quầy nhận đồ TwoChickens'
    ELSE "address"
  END
WHERE "slug" = 'quan-ha' AND "name" = 'Quán Hà';
