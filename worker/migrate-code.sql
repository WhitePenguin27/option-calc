-- 2026-12-22: 판매자 링크용 코드 칸 추가. 이미 있는 데이터베이스에 한 번만 실행한다 (새로 만들 때는 schema.sql 에 들어 있음)
ALTER TABLE users ADD COLUMN code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_code ON users (code);
