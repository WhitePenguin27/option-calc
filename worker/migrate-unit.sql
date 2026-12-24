-- 2026-12-24: 기타 아이템의 판매 단위 칸 추가. 이미 있는 데이터베이스에 한 번만 실행한다 (새로 만들 때는 schema.sql 에 들어 있음)
ALTER TABLE items ADD COLUMN unit TEXT;
