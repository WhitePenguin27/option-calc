CREATE TABLE IF NOT EXISTS tiers (
  option TEXT PRIMARY KEY, tier TEXT, valid INTEGER, comment TEXT NOT NULL DEFAULT '', updated INTEGER NOT NULL
);
-- code: 판매자 링크(trade.html?seller=코드)에 쓰는 임의의 글자. 디스코드 ID 는 밖으로 내보내지 않는다
CREATE TABLE IF NOT EXISTS users (
  discord_id TEXT PRIMARY KEY, name TEXT NOT NULL, dm_ok INTEGER NOT NULL DEFAULT 0, code TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS users_code ON users (code);
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY, discord_id TEXT NOT NULL, expires INTEGER NOT NULL
);
-- 관리자 로그인은 판매자 연동과 따로 둔다
CREATE TABLE IF NOT EXISTS admin_sessions (
  hash TEXT PRIMARY KEY, discord_id TEXT NOT NULL, expires INTEGER NOT NULL
);
-- seller: 비밀번호로 올린 글의 판매자 링크 코드. 닉네임과 비밀번호가 같으면 같은 코드가 된다 (서버 비밀 값으로 만들어 거꾸로 풀 수 없음)
-- 판매글 하나에 아이템 여러 개. discord_id 가 있으면 디스코드로, 없으면 비밀번호로 관리
-- phone_show: 1 이면 번호를 누구나 봄. notify: 0 이면 연동돼 있어도 DM 을 보내지 않음. via: 거래방식 (discord, phone 을 쉼표로)
-- bundle: 1 이면 이 글의 아이템을 모두 한 번에 파는 세트. 가격, 메모, 판매완료는 세트의 모든 아이템에 같은 값을 적는다
-- set_id: 세트 종류 (set_kinds). NULL 이면 세트 없음
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY, nick TEXT NOT NULL, discord_id TEXT, pw_salt TEXT, pw_hash TEXT, created INTEGER NOT NULL,
  phone TEXT, phone_show INTEGER NOT NULL DEFAULT 0, notify INTEGER NOT NULL DEFAULT 1, via TEXT NOT NULL DEFAULT '', seller TEXT, bundle INTEGER NOT NULL DEFAULT 0, set_id INTEGER
);
-- 세트 종류. 관리자가 거래 게시판에서 추가, 수정, 삭제한다
CREATE TABLE IF NOT EXISTS set_kinds (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE);
CREATE INDEX IF NOT EXISTS posts_seller ON posts (seller);
-- part: 머리, 상의, 하의, 신발, 곡괭이, 삽, 낚시대, 도끼. 도구의 quality 는 -1 (최대치를 몰라 계산하지 않음)
--       기타 = 옵션 없는 아이템. option 과 job 은 빈 글자, value 는 수량, quality 는 -1
-- unit: 기타 아이템의 판매 단위 (개, 세트). 가격은 이 단위 하나의 값이다. 다른 부위는 NULL
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY, post_id TEXT NOT NULL, option TEXT NOT NULL, job TEXT NOT NULL, value REAL NOT NULL, quality REAL NOT NULL,
  price INTEGER, memo TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', gender TEXT, part TEXT, has_image INTEGER NOT NULL DEFAULT 0, sold INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, unit TEXT
);
CREATE INDEX IF NOT EXISTS items_list ON items (sold, created);
CREATE INDEX IF NOT EXISTS items_post ON items (post_id);
CREATE TABLE IF NOT EXISTS images (item_id TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY, item_id TEXT NOT NULL, nick TEXT NOT NULL, phone TEXT NOT NULL, message TEXT NOT NULL,
  delivered INTEGER NOT NULL DEFAULT 0, /* 1 전달함, 0 전달 못함, 2 판매자가 알림을 끔 */ created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS requests_item ON requests (item_id, created);
CREATE TABLE IF NOT EXISTS rates (key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset INTEGER NOT NULL);
