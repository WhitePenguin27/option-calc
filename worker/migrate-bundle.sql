-- 2026-12-23: 세트 판매 칸과 세트 종류 표 추가. 이미 있는 데이터베이스에 한 번만 실행한다 (새로 만들 때는 schema.sql 에 들어 있음)
ALTER TABLE posts ADD COLUMN bundle INTEGER NOT NULL DEFAULT 0;
ALTER TABLE posts ADD COLUMN set_id INTEGER;
CREATE TABLE IF NOT EXISTS set_kinds (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE);
INSERT INTO set_kinds (name) VALUES ('벨벳 크리스마스');
