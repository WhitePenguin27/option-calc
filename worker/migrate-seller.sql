-- 2026-12-22: 비밀번호로 올린 글을 판매자별로 묶는 칸 추가. 이미 있는 데이터베이스에 한 번만 실행한다 (새로 만들 때는 schema.sql 에 들어 있음)
ALTER TABLE posts ADD COLUMN seller TEXT;
CREATE INDEX IF NOT EXISTS posts_seller ON posts (seller);
