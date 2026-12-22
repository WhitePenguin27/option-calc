-- 2026-12-22: 판매글 연락 설정 칸 추가. 이미 있는 데이터베이스에 한 번만 실행한다 (새로 만들 때는 schema.sql 에 들어 있음)
ALTER TABLE posts ADD COLUMN phone TEXT;
ALTER TABLE posts ADD COLUMN phone_show INTEGER NOT NULL DEFAULT 0;
ALTER TABLE posts ADD COLUMN notify INTEGER NOT NULL DEFAULT 1;
ALTER TABLE posts ADD COLUMN via TEXT NOT NULL DEFAULT '';
