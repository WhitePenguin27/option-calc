# 옷 연성 옵션 계산기

스크린샷을 올리거나 옵션과 수치를 입력하면 품질과 나올 확률을 계산하는 비공식 계산기입니다.

사이트: https://whitepenguin27.github.io/option-calc/

- 품질 = (수치 − 최소) ÷ (최대 − 최소)
- 옵션과 수치의 확률은 모두 공식 확률표(https://bongnudo.com/wiki/probability, 2026-12-16) 기준입니다. 뽑기 기록은 공식 확률과 비교해 보여 주는 데만 씁니다.
- 스크린샷 글자 인식은 브라우저 안에서만 처리합니다(Tesseract.js).

## 파일

- `index.html` 메인 페이지와 사용 방법 안내
- `calc.html` 계산기
- `records.html` 뽑기 기록 (품질 1% 단위 그래프, 전체 기록과 품질 막대)
- `simulation.html` 연성 시뮬레이션 (직접 뽑아 보기, 원하는 옵션이 나올 때까지)
- `tiers.html` 옵션 티어 리스트 (유효옵, 티어, 코멘트. 관리자만 수정)
- `trade.html` 거래 게시판 (캡처로 판매글 등록, 옵션 없는 기타 아이템 등록, 검색, 구매 요청)
- `options.js` 옵션 확률표, 확률 모델, 공용 계산 (모든 페이지와 서버가 함께 사용)
- `theme.js` 화이트(기본)·다크 테마 전환. 색은 `style.css` 맨 위에 테마별로 모여 있음
- `recognize.js` 캡처 글자 인식 (계산기와 거래 게시판이 함께 사용)
- `autocapture.js` 게임 화면 캡처(Alt+PrtSc)를 돌아오는 순간 자동으로 읽고, 화면 전체에서 아이템 창만 찾아 자름 (계산기와 거래 게시판이 함께 사용)
- `api.js` 서버 주소와 디스코드 연동 (티어 리스트와 거래 게시판이 함께 사용)
- `worker/` 티어 리스트와 거래 게시판의 서버 (Cloudflare Worker + D1)
- `style.css` 공용 스타일
- `stats.json` 통계 자료(뽑기 기록)

관리자 로그인 버튼은 관리자만 아는 주소(`tiers.html#열쇠`, `trade.html#열쇠`)로 들어갔을 때만 두 페이지 맨 아래에 나타납니다. 열쇠를 바꾸려면 새 열쇠의 SHA-256 을 `api.js` 의 `ADMIN_KEY_HASH` 에 넣습니다. 관리자 로그인은 판매자의 디스코드 연동과 따로 동작합니다. 관리자는 티어 수정, 세트 종류 편집(거래 게시판의 "세트 종류 관리"), 다른 사람 판매글의 수정과 삭제를 할 수 있고 남이 받은 구매 요청은 볼 수 없습니다.

## 고친 뒤 올리기 전에

`style.css`, `options.js`, `recognize.js`, `api.js` 를 고쳤으면 아래를 실행합니다. HTML 이 부르는 주소 뒤의 `?v=` 값이 바뀌어, 방문자 브라우저가 예전 파일을 붙들고 있지 않게 됩니다.

```
python tools/stamp.py
```

## 통계 자료 갱신

`stats.json` 은 `옵션 확률표.xlsx` 의 뽑기 기록에서 만듭니다.

```
python tools/export_stats.py "옵션 확률표.xlsx" stats.json
```

## 서버 처음 올리기

티어 리스트와 거래 게시판은 서버가 있어야 동작합니다. Cloudflare 무료 요금제로 충분하며 카드 등록은 필요 없습니다. 명령은 모두 `worker` 폴더에서 실행합니다.

1. **디스코드 앱 만들기** (https://discord.com/developers/applications)
   - New Application 으로 앱을 만들고, OAuth2 화면에서 Client ID 와 Client Secret 을, Bot 화면에서 Token 을 챙깁니다.
   - Installation 화면에서 User Install 을 켭니다. 연동하는 사람은 디스코드 서버에 들어오지 않고, 앱만 자기 계정에 추가합니다. 그 상태에서 봇이 DM을 보냅니다.
   - 디스코드 설정의 개발자 모드를 켜고, 내 프로필을 우클릭해 내 사용자 ID 를 복사합니다.
2. **서버 만들기**
   ```
   npm install
   npx wrangler login
   npx wrangler d1 create option-trade
   ```
   마지막 명령이 알려 주는 `database_id` 를 `wrangler.toml` 에 넣고 표를 만듭니다.
   ```
   npm run db:remote
   npm run deploy
   ```
   끝나면 `https://option-trade.….workers.dev` 주소가 나옵니다.
3. **비밀 값 넣기**: `npx wrangler secret put 이름` 을 하나씩 실행하고 값을 붙여넣습니다. 이 값들은 파일이나 깃허브에 적지 않습니다.

   | 이름 | 값 |
   | --- | --- |
   | `SECRET` | 아무도 모르는 긴 무작위 글자. 바꾸면 기존 판매글 비밀번호가 모두 맞지 않게 됩니다 |
   | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN` | 1에서 챙긴 값 |
   | `ADMIN_DISCORD_IDS` | 관리자의 디스코드 사용자 ID. 여러 명이면 쉼표로 구분 |
4. **디스코드에 돌아올 주소 등록**: OAuth2 화면의 Redirects 에 `https://option-trade.….workers.dev/api/auth/callback` 을 추가합니다.
5. **사이트에 서버 주소 넣기**: `api.js` 의 `SERVER` 에 2에서 나온 주소를 넣고 `python tools/stamp.py` 를 실행한 뒤 올립니다.

## 내 컴퓨터에서 시험하기

```
cd worker
copy dev.vars.example .dev.vars
npm run db:local
node mock-discord.mjs        (다른 창: 가짜 디스코드. http://localhost:8799/as?user=admin 으로 로그인할 사람을 바꿈)
npm run dev                  (다른 창: 서버)
python -m http.server 8080   (다른 창, 사이트 폴더에서)
```

`npm test` 는 서버의 모든 기능을 임시 DB 와 가짜 디스코드로 확인합니다(가짜 디스코드 창은 끄고 실행).
