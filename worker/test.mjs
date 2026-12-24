/* 서버 전체 흐름 시험: 가짜 디스코드 + 임시 DB 로 실제 Worker 를 띄워 확인한다.  npm test */
import {spawn, execSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import {server} from "./mock-discord.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "trade-test-")), PORT = 8791, B = `http://127.0.0.1:${PORT}/api`, D = "http://127.0.0.1:8799";
const wr = "node node_modules/wrangler/bin/wrangler.js";
execSync(`${wr} d1 execute option-trade --local --persist-to "${dir}" --file schema.sql`, {stdio: "ignore"});
const w = spawn("node", ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", PORT, "--ip", "127.0.0.1", "--inspector-port", "9239", "--persist-to", dir, "--env-file", "dev.vars.example", "--test-scheduled"], {stdio: ["ignore", "pipe", "pipe"]});
let log = ""; w.stdout.on("data", d => log += d); w.stderr.on("data", d => log += d);
const call = async (method, p, data, h = {}) => {
  const raw = data instanceof Uint8Array, r = await fetch(B + p, {method, redirect: "manual", headers: h, body: raw ? data : data && JSON.stringify(data)});
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return {s: r.status, j, h: r.headers};
};
const login = async (who, back = "trade") => {
  await fetch(`${D}/as?user=${who}`);
  const nonce = "ab".repeat(16), a = await call("GET", `/auth/discord?nonce=${nonce}&back=${back}`);
  const b = await fetch(a.h.get("location"), {redirect: "manual"}), cb = new URL(b.headers.get("location"));
  const f = await call("GET", "/auth/callback" + cb.search), q = new URLSearchParams(f.h.get("location").split("#")[1]);
  if (q.get("login") === "notadmin") return null;
  assert.equal(q.get("nonce"), nonce); return back === "trade" ? {authorization: "Bearer " + q.get("token")} : {"x-admin": q.get("token")};
};
let n = 0; const ok = (name, c) => { assert.ok(c, name); n++; console.log("  ok", name); };
try {
  for (let i = 0; ; i++) { try { await fetch(B + "/me"); break; } catch { if (i > 60) throw new Error("서버가 뜨지 않음\n" + log); await new Promise(r => setTimeout(r, 500)); } }
  const item = {option: "시공 시간 감소", value: 4, price: 500, name: "검은색 정장 바지", part: "하의", gender: "m", memo: "직거래"};
  // 비밀번호 판매글
  const post = await call("POST", "/posts", {nick: "홍길동", password: "1234", items: [item, {option: "가꾸기 뜰 확률", value: 3, part: "머리"}]});
  ok("비밀번호로 등록", post.s === 200 && post.j.items.length === 2);
  const [a, neg] = post.j.items, M = {"x-manage": post.j.manage};
  ok("비밀번호 없이 등록 거절", (await call("POST", "/posts", {nick: "x", items: [item]})).s === 400);
  ok("범위 밖 수치 거절", (await call("POST", "/posts", {nick: "x", password: "1234", items: [{...item, value: 9}]})).s === 400);
  ok("프로토타입 이름 옵션 거절", (await call("POST", "/posts", {nick: "x", password: "1234", items: [{...item, option: "constructor"}]})).s === 400);
  let l = await call("GET", "/items");
  ok("목록에 보임, 감소형은 음수", l.j.total === 2 && l.j.items.find(i => i.id === neg).value === -3);
  ok("목록에 비밀 정보 없음", !/pw_|discord_id|notify|phone_show/.test(JSON.stringify(l.j)));
  ok("권한 없이 수정 거절", (await call("PATCH", "/items/" + a, {price: 1})).s === 403);
  ok("틀린 비밀번호 거절", (await call("POST", `/posts/${post.j.post}/unlock`, {password: "9999"})).s === 403);
  const un = await call("POST", `/posts/${post.j.post}/unlock`, {password: "1234"});
  ok("맞는 비밀번호로 관리", un.s === 200 && (await call("PATCH", "/items/" + a, {price: 450}, {"x-manage": un.j.manage})).j.price === 450);
  ok("변조한 관리 표 거절", (await call("PATCH", "/items/" + a, {price: 1}, {"x-manage": un.j.manage.replace(/.$/, c => c === "0" ? "1" : "0")})).s === 403);
  for (let i = 0; i < 8; i++) await call("POST", `/posts/${post.j.post}/unlock`, {password: "no" + i});
  ok("비밀번호 반복 시도 차단", (await call("POST", `/posts/${post.j.post}/unlock`, {password: "1234"})).s === 429);
  // 이미지
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0, 1]);
  ok("이미지 저장", (await call("PUT", `/items/${a}/image`, png, M)).s === 200 && (await call("GET", `/items/${a}/image`)).h.get("content-type") === "image/png");
  ok("HTML을 이미지로 올리기 거절", (await call("PUT", `/items/${a}/image`, new TextEncoder().encode("<html><script>"), M)).s === 400);
  // 검색
  const find = async q => (await call("GET", "/items?" + new URLSearchParams(q))).j.total;
  ok("옵션·옷 이름·닉네임 검색(띄어쓰기 무시)", await find({q: "시공시간"}) === 1 && await find({q: "정장바지"}) === 1 && await find({q: "홍길동 가꾸기"}) === 1 && await find({q: "없음"}) === 0);
  ok("조건 검색", await find({job: "건설"}) === 1 && await find({gender: "m"}) === 1 && await find({minq: 70}) === 1 && await find({maxp: 400}) === 0 && await find({maxp: 450}) === 1);
  ok("부위로 검색", await find({part: "하의"}) === 1 && await find({part: "머리"}) === 1 && await find({part: "삽"}) === 0 && await find({q: "하의"}) === 1);
  ok("부위 없으면 거절", (await call("POST", "/posts", {nick: "x", password: "1234", items: [{...item, part: undefined}]})).s === 400);
  const tool = await call("POST", "/posts", {nick: "도구", password: "1234", items: [{...item, part: "곡괭이", value: 12.5, name: "강철 곡괭이"}]}), TM = {"x-manage": tool.j.manage}, ti = tool.j.items?.[0];
  ok("도구는 옷의 최대치를 넘겨도 등록", tool.s === 200 && (await call("GET", "/items?part=" + encodeURIComponent("곡괭이"))).j.items[0].value === 12.5);
  ok("도구는 최소 품질 검색에서 빠짐", await find({part: "곡괭이", minq: 1}) === 0);
  ok("도구를 옷으로 바꾸면 범위 검사", (await call("PATCH", "/items/" + ti, {part: "상의"}, TM)).s === 400 && (await call("PATCH", "/items/" + ti, {part: "상의", value: 3}, TM)).j.part === "상의");
  ok("100% 넘는 도구 거절", (await call("PATCH", "/items/" + ti, {part: "삽", value: 101}, TM)).s === 400);
  const hit = {option: "바위마다 정타", value: 2, part: "곡괭이", name: "2026 크리스마스 곡괭이"};
  ok("도구 전용 옵션은 도구에만", (await call("PATCH", "/items/" + ti, {...hit, part: "상의"}, TM)).s === 400 && (await call("PATCH", "/items/" + ti, hit, TM)).j.value === 2 && await find({job: "광부", q: "바위마다"}) === 1 && await find({q: "바위마다", minq: 0}) === 0);
  await call("DELETE", "/items/" + ti, null, TM);
  ok("특수문자 검색 안전", await find({q: "%' OR 1=1 --"}) === 0);
  // 구매 요청 (디스코드 아님)
  const buy = {nick: "구매자", phone: "123-4567", message: "구매 원합니다 @everyone"};
  ok("요청 저장, 디스코드로는 안 감", (await call("POST", `/items/${a}/requests`, buy)).j.sent === false);
  ok("요청은 판매자만 봄", (await call("GET", `/items/${a}/requests`)).s === 403 && (await call("GET", `/items/${a}/requests`, null, M)).j.requests[0].phone === "123-4567");
  ok("이상한 전화번호 거절", (await call("POST", `/items/${a}/requests`, {...buy, phone: "abc"})).s === 400);
  // 디스코드
  const admin = await login("admin", "admin-tiers"), joins = (await fetch(D + "/dms").then(r => r.json()));
  ok("관리자 로그인은 신원 확인만, 앱 추가나 DM 없음", joins.asked.at(-1).scope === "identify" && !joins.asked.at(-1).integration_type && joins.joined.length === 0 && joins.dms.length === 0);
  ok("관리자 아닌 계정은 관리자 로그인 거절", await login("seller", "admin-trade") === null);
  const seller = await login("seller"), adminAsSeller = await login("admin"), blocked = await login("blocked");
  ok("연동 시 서버 참가 없이 앱 추가 + 확인 DM", await fetch(D + "/dms").then(r => r.json()).then(d => d.joined.length === 0 && d.asked.every(a => !a.scope.includes("guilds")) && d.asked.at(-1).scope === "identify applications.commands" && d.asked.at(-1).integration_type === "1" && d.dms.some(m => m.to === "1000002")));
  ok("DM 가능 여부 표시", (await call("GET", "/me", null, seller)).j.user.dm === true && (await call("GET", "/me", null, blocked)).j.user.dm === false);
  const dp = await call("POST", "/posts", {nick: "판매자", items: [item]}, seller), di = dp.j.items[0];
  ok("비밀번호 없이 디스코드로 등록", dp.s === 200 && dp.j.manage === null);
  ok("구매 요청 DM 전달", (await call("POST", `/items/${di}/requests`, buy)).j.sent === true);
  const m = (await fetch(D + "/dms").then(r => r.json())).dms.at(-1);
  ok("DM 내용과 멘션 차단", m.to === "1000002" && m.embeds[0].fields[0].value === "구매자" && m.embeds[0].fields[1].value === "123-4567" && m.embeds[0].description.includes("구매 원합니다") && m.allowed_mentions.parse.length === 0);
  const hp = await call("POST", "/posts", {nick: "판매자", items: [hit]}, seller); await call("POST", `/items/${hp.j.items[0]}/requests`, buy);
  ok("DM에 단위를 '번'으로 표시", (await fetch(D + "/dms").then(r => r.json())).dms.at(-1).content.endsWith("바위마다 정타 2번"));
  await call("DELETE", "/items/" + hp.j.items[0], null, seller);
  const bp = await call("POST", "/posts", {nick: "차단", items: [item]}, blocked);
  ok("DM이 막히면 sent=false 로 저장", (await call("POST", `/items/${bp.j.items[0]}/requests`, buy)).j.sent === false && (await call("GET", `/items/${bp.j.items[0]}/requests`, null, blocked)).j.requests.length === 1);
  ok("내 판매글과 요청 수", (await call("GET", "/items?mine=1", null, seller)).j.items[0].requests === 1);
  ok("남의 글 수정 거절", (await call("PATCH", "/items/" + di, {sold: true}, blocked)).s === 403);
  ok("판매완료 처리와 숨김", (await call("PATCH", "/items/" + di, {sold: true}, seller)).j.sold === 1 && await find({nickless: 1}) === 3 && (await call("POST", `/items/${di}/requests`, buy)).s === 409);
  // 판매자 링크
  const code = (await call("GET", "/me", null, seller)).j.user.code, sl = await call("POST", "/posts", {nick: "판매자", items: [item, {...item, value: 2}]}, seller), by = async (q, h) => (await call("GET", "/items?" + new URLSearchParams(q), null, h)).j;
  ok("판매자 코드는 한 번 만들면 그대로, 디스코드 ID 아님", /^[0-9a-f]{12}$/.test(code) && (await call("GET", "/me", null, seller)).j.user.code === code && (await call("GET", "/me", null, blocked)).j.user.code !== code);
  ok("링크로 그 판매자의 판매 중인 글만", await by({seller: code}).then(r => r.total === 2 && r.seller.nick === "판매자" && r.items.every(i => sl.j.items.includes(i.id)) && !/discord_id|1000002/.test(JSON.stringify(r))));
  ok("판매자 안에서 검색, 없는 코드는 빈 목록", (await by({seller: code, minq: 60})).total === 1 && await by({seller: "없음"}).then(r => r.total === 0 && r.seller === null) && await by({seller: "1000002"}).then(r => r.total === 0));
  for (const i of sl.j.items) await call("DELETE", "/items/" + i, null, seller);
  // 연동하지 않은 판매자: 닉네임과 비밀번호가 같은 글만 한 링크로
  const noRates = () => execSync(`${wr} d1 execute option-trade --local --persist-to "${dir}" --command "DELETE FROM rates"`, {stdio: "ignore"}); noRates();
  const pwPost = async (nick, password) => { const r = await call("POST", "/posts", {nick, password, items: [item]}); return {id: r.j.items[0], h: {"x-manage": r.j.manage}}; }, findPw = (nick, password) => call("POST", "/seller", {nick, password});
  const pa = await pwPost("묶음", "abcd"), pb = await pwPost(" 묶음 ", "abcd"), pc = await pwPost("묶음", "다른비번"), pd = await pwPost("딴사람", "abcd"), f1 = await findPw("묶음", "abcd"), pwList = await by({seller: f1.j.code});
  ok("닉네임과 비밀번호가 같은 글만 묶임", /^p[0-9a-f]{16}$/.test(f1.j.code) && pwList.total === 2 && pwList.seller.nick === "묶음" && [pa, pb].every(x => pwList.items.some(i => i.id === x.id)) && !/seller"?:"p|pw_|hash|salt/.test(JSON.stringify(pwList)));
  ok("비밀번호가 다르면 다른 링크, 틀리면 거절", (await findPw("묶음", "다른비번")).j.code !== f1.j.code && (await findPw("묶음", "zzzz")).s === 404 && (await findPw("없는사람", "abcd")).s === 404 && (await findPw("묶음", "")).s === 400);
  ok("디스코드로 올린 글은 비밀번호 찾기에 안 나옴", (await findPw("판매자", "abcd")).s === 404);
  let blockedAt = 0; for (let i = 0; i < 10 && !blockedAt; i++) if ((await findPw("묶음", "x" + i)).s === 429) blockedAt = i + 1;
  ok("비밀번호 찾기 반복 시도 차단", blockedAt > 0);
  for (const x of [pa, pb, pc, pd]) await call("DELETE", "/items/" + x.id, null, x.h);
  // 연락 설정
  const seen = async id => (await call("GET", "/items?id=" + id)).j.items[0], dmCount = async () => (await fetch(D + "/dms").then(r => r.json())).dms.length;
  const cp = await call("POST", "/posts", {nick: "연락", items: [item], phone: "816-5356", phone_show: false, notify: false, via: ["phone", "discord"]}, seller), ci = cp.j.items[0], cu = `/posts/${cp.j.post}/contact`;
  ok("숨긴 전화번호는 목록에 없음, 거래방식은 보임", !JSON.stringify(await seen(ci)).includes("816-5356") && (await seen(ci)).via === "discord,phone");
  ok("전화번호로는 검색되지 않음", await find({q: "816-5356"}) === 0);
  const before = await dmCount();
  ok("알림을 끄면 연동돼 있어도 DM이 안 가고 요청은 남음", (await call("POST", `/items/${ci}/requests`, buy)).j.sent === false && await dmCount() === before && (await call("GET", `/items/${ci}/requests`, null, seller)).j.requests[0].delivered === 2);
  ok("알림을 꺼도 DM 가능 상태는 그대로, 지난 번호를 기억", await call("GET", "/me", null, seller).then(r => r.j.user.dm === true && r.j.user.phone === "816-5356") && (await call("GET", "/me", null, blocked)).j.user.phone === null);
  ok("연락 설정은 올린 사람만", (await call("GET", cu)).s === 403 && (await call("GET", cu, null, admin)).s === 403 && (await call("PUT", cu, {}, blocked)).s === 403 && (await call("GET", cu, null, seller)).j.phone === "816-5356");
  ok("노출과 알림을 켜면 번호가 보이고 DM이 감", (await call("PUT", cu, {phone: "816-5356", phone_show: true, notify: true, via: ["phone"]}, seller)).s === 200 && (await seen(ci)).phone === "816-5356" && (await seen(ci)).via === "phone" && (await call("POST", `/items/${ci}/requests`, buy)).j.sent === true && await dmCount() === before + 1);
  ok("판매완료 글은 번호를 숨김", (await call("PATCH", "/items/" + ci, {sold: true}, seller)).s === 200 && (await seen(ci)).phone === null);
  ok("잘못된 연락 설정 거절", (await call("PUT", cu, {phone_show: true}, seller)).s === 400 && (await call("PUT", cu, {phone: "abc"}, seller)).s === 400 && (await call("PUT", cu, {via: ["mail"]}, seller)).s === 400);
  await call("DELETE", "/items/" + ci, null, seller);
  // 세트 판매
  noRates();
  const four = [["머리", 1], ["상의", 2], ["하의", 4], ["신발", 3]].map(([part, value]) => ({...item, part, value, name: part + "옷", price: 5, memo: "낱개메모"}));
  ok("아이템 하나로는 세트 거절", (await call("POST", "/posts", {nick: "세트상", bundle: true, items: [item]}, seller)).s === 400);
  const sp = await call("POST", "/posts", {nick: "세트상", bundle: true, price: 900, memo: "일괄만", items: four}, seller), [s1, s2, s3] = sp.j.items, sets = async q => (await by({q: "세트상", ...q}, seller));
  ok("세트는 목록에 한 칸, 구성 4개와 세트 가격", await sets({}).then(r => r.total === 1 && r.items.length === 1 && r.items[0].set.length === 4 && r.items[0].price === 900 && r.items[0].memo === "일괄만" && r.items[0].set.map(x => x.part).join() === "머리,상의,하의,신발" && !/discord_id|1000002/.test(JSON.stringify(r))));
  ok("세트 안의 아이템 조건으로도 찾고 구성은 전부 나옴", await sets({part: "신발"}).then(r => r.total === 1 && r.items[0].set.length === 4) && (await sets({part: "세트"})).total === 1 && await find({q: "세트상 세트"}) === 1 && (await sets({part: "삽"})).total === 0 && (await sets({maxp: 899})).total === 0 && (await sets({minq: 70})).total === 1);
  ok("일반 글에는 세트 표시 없음", (await call("GET", "/items?id=" + a)).j.items[0].set === undefined && !("bundle" in (await call("GET", "/items?id=" + a)).j.items[0]));
  ok("공유 주소는 세트의 어느 아이템으로도 열림", (await call("GET", "/items?id=" + s3)).j.items[0].set.length === 4);
  const dm0 = await dmCount(), sr = await call("POST", `/items/${s2}/requests`, buy), sd = (await fetch(D + "/dms").then(r => r.json())).dms.at(-1);
  ok("세트 구매 요청 DM은 한 번, 구성과 가격 포함", sr.j.sent && await dmCount() === dm0 + 1 && sd.content.endsWith("세트 4개") && sd.embeds[0].fields[2].value === "900만원" && sd.embeds[0].fields[3].value.split("\n").length === 4);
  ok("세트 요청은 세트 전체로 셈", (await sets({})).items[0].requests === 1 && (await call("GET", `/items/${s1}/requests`, null, seller)).j.requests.length === 1 && (await call("GET", `/items/${s1}/requests`, null, blocked)).s === 403);
  const se = await call("PATCH", "/items/" + s1, {price: 800, memo: "수정", items: [{id: s2, value: 1.5, price: 1}, {id: a, value: 1}]}, seller);
  ok("세트 수정: 가격과 메모는 전체, 수치는 그 아이템만", se.s === 200 && se.j.price === 800 && await sets({}).then(r => r.items[0].price === 800 && r.items[0].memo === "수정" && Math.abs(r.items[0].set[1].value) === 1.5 && Math.abs(r.items[0].set[0].value) === 1) && Math.abs((await call("GET", "/items?id=" + a)).j.items[0].value) === 4);
  ok("세트 안에 틀린 값이 있으면 아무것도 안 바뀜", (await call("PATCH", "/items/" + s1, {price: 1, items: [{id: s2, value: 99}]}, seller)).s === 400 && (await sets({})).items[0].price === 800);
  ok("남은 세트를 수정·삭제할 수 없음", (await call("PATCH", "/items/" + s1, {price: 1}, blocked)).s === 403 && (await call("DELETE", "/items/" + s1, null, blocked)).s === 403);
  ok("판매완료는 세트 전체", (await call("PATCH", "/items/" + s3, {sold: true}, seller)).j.sold === 1 && (await sets({hidesold: 1})).total === 0 && (await sets({sold: 1})).total === 1 && (await call("POST", `/items/${s1}/requests`, buy)).s === 409);
  await call("PATCH", "/items/" + s1, {sold: false}, seller);
  const kinds = async () => (await call("GET", "/me")).j.sets;
  ok("세트 종류 추가는 관리자만", (await call("POST", "/sets", {name: "x"})).s === 403 && (await call("POST", "/sets", {name: "x"}, seller)).s === 403 && (await call("POST", "/sets", {name: "x"}, adminAsSeller)).s === 403 && (await kinds()).length === 0);
  const velvet = "벨벳 크리스마스", vk = (await call("POST", "/sets", {name: velvet}, admin)).j.sets[0].id;
  ok("관리자가 세트 종류 추가, 같은 이름과 빈 이름 거절", (await kinds())[0].name === velvet && (await call("POST", "/sets", {name: " 벨벳  크리스마스 "}, admin)).s === 409 && (await call("POST", "/sets", {name: " "}, admin)).s === 400 && (await call("POST", "/sets", {name: "세트 없음"}, admin)).s === 400);
  const vp = await call("POST", "/posts", {nick: "세트상", bundle: true, set_id: vk, items: four}, seller), v1 = vp.j.items[0];
  ok("세트 종류로 거르기, 고르지 않으면 세트 없음", await sets({set: vk}).then(r => r.total === 1 && r.items[0].set_name === velvet) && await sets({set: "none"}).then(r => r.total === 1 && r.items[0].post === sp.j.post && r.items[0].set_name === null) && await find({set: "none", q: "홍길동"}) === 0 && await find({q: "벨벳크리스마스세트"}) === 1);
  ok("없는 세트 종류 거절", (await call("POST", "/posts", {nick: "x", bundle: true, set_id: 999, items: four}, seller)).s === 400 && (await call("PATCH", "/items/" + s1, {set_id: "a"}, seller)).s === 400);
  await call("POST", `/items/${v1}/requests`, buy);
  ok("DM에 세트 종류 표시", (await fetch(D + "/dms").then(r => r.json())).dms.at(-1).content.endsWith("벨벳 크리스마스 세트 4개"));
  ok("판매자가 세트 종류 수정, 다른 것만 고치면 그대로", (await call("PATCH", "/items/" + v1, {price: 5}, seller)).j.set_name === velvet && (await call("PATCH", "/items/" + v1, {set_id: null}, seller)).j.set_name === null && (await sets({set: "none"})).total === 2 && (await call("PATCH", "/items/" + v1, {set_id: vk}, seller)).j.set_id === vk);
  ok("이름을 고치면 올라온 세트에도 반영", (await call("PUT", "/sets/" + vk, {name: "새 이름"}, seller)).s === 403 && (await call("PUT", "/sets/" + vk, {name: "새 이름"}, admin)).s === 200 && (await sets({set: vk})).items[0].set_name === "새 이름" && (await call("PUT", "/sets/999", {name: "없음"}, admin)).s === 404);
  ok("종류를 지우면 세트는 남고 세트 없음으로", (await call("DELETE", "/sets/" + vk, null, seller)).s === 403 && await call("DELETE", "/sets/" + vk, null, admin).then(r => r.j.changed === 1 && r.j.sets.length === 0) && (await sets({set: "none"})).total === 2);
  await call("DELETE", "/items/" + vp.j.items[0], null, seller);
  await call("PUT", `/items/${s2}/image`, png, seller);
  ok("세트 삭제는 통째로, 캡처와 요청도 함께", (await call("DELETE", "/items/" + s1, null, seller)).s === 200 && (await sets({sold: 1})).total === 0 && (await call("GET", `/items/${s2}/image`)).s === 404 && (await call("GET", `/items/${s3}/requests`, null, seller)).s === 404);
  // 기타: 옵션 없는 아이템
  noRates();
  const misc = {part: "기타", name: "연성석", value: 50, price: 30}, mp = await call("POST", "/posts", {nick: "잡화", items: [misc, {part: "기타", name: "빈 병", value: 1}]}, seller), mi = mp.j.items?.[0];
  const mv = await seen(mi), dmText = async () => JSON.stringify((await fetch(D + "/dms").then(r => r.json())).dms.at(-1));
  ok("옵션 없는 기타 아이템 등록", mp.s === 200 && mv.option === "" && mv.value === 50 && mv.name === "연성석" && mv.part === "기타");
  ok("기타는 이름과 1 이상 정수 개수가 필요", (await Promise.all([{name: " "}, {value: 0}, {value: 1.5}, {value: undefined}, {value: 1e6}].map(x => call("POST", "/posts", {nick: "x", password: "1234", items: [{...misc, ...x}]})))).every(r => r.s === 400));
  ok("판매 단위: 안 적으면 개, 세트도 가능, 없는 단위는 거절", mv.unit === "개" && (await call("PATCH", "/items/" + mi, {unit: "세트"}, seller)).j.unit === "세트" && (await seen(mi)).unit === "세트" && (await call("PATCH", "/items/" + mi, {unit: "상자"}, seller)).s === 400);
  await call("POST", `/items/${mi}/requests`, buy); ok("DM에 세트당 가격", /연성석 50세트/.test(await dmText()) && /세트당 30만원/.test(await dmText())); await call("PATCH", "/items/" + mi, {unit: "개"}, seller);
  ok("기타는 만원보다 싼 값도 됨, 옷은 여전히 정수만", (await call("PATCH", "/items/" + mi, {price: 0.05}, seller)).j.price === 0.05 && (await seen(mi)).price === 0.05 && (await call("PATCH", "/items/" + mi, {price: 0}, seller)).s === 400 && (await call("POST", "/posts", {nick: "x", password: "1234", items: [{...item, price: 0.5}]})).s === 400);
  ok("옷에는 단위를 남기지 않음", (await call("PATCH", "/items/" + mi, {option: "시공 시간 감소", value: 4, part: "하의", price: 3, unit: "세트"}, seller)).j.unit === null && (await call("PATCH", "/items/" + mi, misc, seller)).j.unit === "개");
  ok("기타로 거르기와 이름 검색, 품질 검색에서는 빠짐", await find({part: "기타"}) === 2 && await find({q: "연성석"}) === 1 && await find({part: "기타", minq: 0}) === 0);
  ok("티어 리스트의 판매 수에는 안 들어감", !("" in (await call("GET", "/tiers")).j.selling));
  ok("기타 수정, 옵션 아이템으로 바꾸고 되돌리기", (await call("PATCH", "/items/" + mi, {value: 40}, seller)).j.value === 40 && (await call("PATCH", "/items/" + mi, {option: "시공 시간 감소", value: 4, part: "하의"}, seller)).j.option === "시공 시간 감소" && (await call("PATCH", "/items/" + mi, misc, seller)).j.option === "");
  ok("기타 구매 요청 DM", (await call("POST", `/items/${mi}/requests`, buy)).j.sent === true && /구매 요청이 왔습니다: 연성석 50개/.test(await dmText()));
  const mix = await call("POST", "/posts", {nick: "잡화", bundle: true, price: 10, items: [misc, item]}, seller), ms = (await call("GET", "/items?id=" + mix.j.items[0])).j.items[0].set;
  ok("옵션 아이템과 섞어 세트로 판매, 기타는 맨 뒤", mix.s === 200 && ms.map(x => x.part).join() === "하의,기타" && (await call("POST", `/items/${mix.j.items[0]}/requests`, buy)).j.sent === true && /기타: 연성석 50개/.test(await dmText()));
  for (const x of [...mp.j.items, mix.j.items[0]]) await call("DELETE", "/items/" + x, null, seller);
  noRates();
  // 티어
  const t = {option: "시공 시간 감소", tier: "S", valid: 1, comment: "좋음"};
  ok("관리자 아니면 티어 수정 거절", (await call("PUT", "/tiers", t)).s === 403 && (await call("PUT", "/tiers", t, seller)).s === 403);
  ok("관리자 티어 수정", (await call("PUT", "/tiers", t, admin)).s === 200 && (await call("GET", "/tiers")).j.tiers[0].comment === "좋음");
  ok("티어·유효옵으로 검색", await find({tier: "S", valid: 1}) === 2 && await find({tier: "A"}) === 0);
  await call("PUT", "/tiers", {option: "가꾸기 뜰 확률", tier: "?", valid: 2, comment: ""}, admin);
  ok("확인불가 저장과 검색", await find({tier: "?"}) === 1 && await find({valid: 1}) === 2 && (await call("PUT", "/tiers", {...t, valid: 3}, admin)).s === 400);
  // 위조, 정리, 삭제
  ok("위조한 연동 state 거절", (await call("GET", "/auth/callback?code=admin&state=" + "ab".repeat(16) + ".trade.9999999999999.00")).s === 400);
  ok("관리자도 남의 구매 요청은 못 봄", (await call("GET", `/items/${bp.j.items[0]}/requests`, null, admin)).s === 403);
  ok("같은 계정도 판매자 연동만으로는 관리자 권한 없음", (await call("PUT", "/tiers", t, adminAsSeller)).s === 403 && (await call("PATCH", "/items/" + bp.j.items[0], {price: 1}, adminAsSeller)).s === 403 && (await call("DELETE", "/items/" + neg, null, adminAsSeller)).s === 403);
  ok("로그인 표를 서로 바꿔 쓸 수 없음", (await call("PUT", "/tiers", t, {"x-admin": adminAsSeller.authorization.slice(7)})).s === 403 && (await call("GET", "/items?mine=1", null, {authorization: "Bearer " + admin["x-admin"]})).s === 401);
  ok("상태에 판매자와 관리자를 따로 표시", await call("GET", "/me", null, {...seller, ...admin}).then(r => r.j.user.name === "판매자" && r.j.admin.name === "관리자") && (await call("GET", "/me", null, adminAsSeller)).j.admin === null);
  ok("관리자는 비밀번호 글과 디스코드 글 수정 가능", (await call("PATCH", "/items/" + neg, {price: 7}, admin)).j.price === 7 && (await call("PATCH", "/items/" + bp.j.items[0], {memo: "정리"}, admin)).j.memo === "정리");
  l = await call("GET", "/items?q=" + encodeURIComponent("건설"), null, blocked);
  ok("내 글만 own, 요청 수도 내 글만", l.j.items.filter(i => i.own).map(i => i.id).join() === bp.j.items[0] && l.j.items.every(i => i.own ? i.requests === 1 : i.requests === null));
  ok("관리자는 남의 글 삭제 가능", (await call("DELETE", "/items/" + bp.j.items[0], null, admin)).s === 200);
  ok("삭제하면 이미지도 사라짐", (await call("DELETE", "/items/" + a, null, M)).s === 200 && (await call("GET", `/items/${a}/image`)).s === 404);
  ok("정기 정리 실행", (await fetch(`http://127.0.0.1:${PORT}/cdn-cgi/handler/scheduled`)).status === 200);
  // 2주 지난 판매글: 일반 글만 지우고, 새 글·판매완료·관리자 글은 남긴다
  const one = async h => { const r = await call("POST", "/posts", {nick: "기한", ...(h ? {} : {password: "1234"}), items: [item]}, h); return {id: r.j.items[0], post: r.j.post, h: h || {"x-manage": r.j.manage}}; };
  noRates();      // 위에서 쓴 등록 횟수 비우기
  const oldPw = await one(), oldDc = await one(seller), fresh = await one(seller), done = await one(seller), boss = await one(adminAsSeller), edge = await one(seller);
  await call("PUT", `/items/${oldPw.id}/image`, png, oldPw.h); await call("POST", `/items/${oldDc.id}/requests`, buy); await call("PATCH", "/items/" + done.id, {sold: true}, seller);
  const age = (list, days) => execSync(`${wr} d1 execute option-trade --local --persist-to "${dir}" --command "UPDATE items SET created = ${Date.now() - days * 864e5} WHERE id IN (${list.map(x => `'${x.id}'`)}); UPDATE posts SET created = ${Date.now() - days * 864e5} WHERE id IN (${list.map(x => `'${x.post}'`)})"`, {stdio: "ignore"});
  age([oldPw, oldDc, done, boss], 14.1); age([edge], 13.9);
  const sweep = () => fetch(`http://127.0.0.1:${PORT}/cdn-cgi/handler/scheduled`), left = async x => (await call("GET", "/items?id=" + x.id)).j.total === 1; await sweep();
  ok("2주 지난 판매글은 캡처, 구매 요청과 함께 삭제", !await left(oldPw) && !await left(oldDc) && (await call("GET", `/items/${oldPw.id}/image`)).s === 404 && (await call("GET", `/items/${oldDc.id}/requests`, null, seller)).s === 404);
  ok("새 글, 13.9일 된 글, 판매완료 글, 관리자 글은 남음", await left(fresh) && await left(edge) && await left(done) && await left(boss));
  const has = async q => (await by(q, seller)).items.some(i => i.id === done.id);
  ok("판매 완료 보이기와 안보기 (내 판매글 포함)", await has({q: "기한", sold: 1}) && !await has({q: "기한", hidesold: 1}) && await has({q: "기한", mine: 1}) && !await has({q: "기한", mine: 1, hidesold: 1}));
  await call("PATCH", "/items/" + done.id, {sold: false}, seller); await sweep();
  ok("오래된 판매완료 글을 다시 팔면 새로 2주", await left(done));
  await call("POST", "/admin/logout", null, admin);
  ok("관리자 로그아웃", (await call("PUT", "/tiers", t, admin)).s === 403);
  await call("POST", "/logout", null, seller);
  ok("연동 해제", (await call("GET", "/me", null, seller)).j.user === null);
  console.log(`\n${n}개 모두 통과`);
} catch (e) { console.error(e, log.slice(-1500)); process.exitCode = 1; }
finally {
  if (process.platform === "win32") { try { execSync(`taskkill /pid ${w.pid} /T /F`, {stdio: "ignore"}); } catch {} } else w.kill();
  server.close(); await new Promise(r => setTimeout(r, 800)); try { rmSync(dir, {recursive: true, force: true}); } catch {}
}
