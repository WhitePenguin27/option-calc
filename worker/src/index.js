/* 옵션 티어 리스트와 거래 게시판 서버 (Cloudflare Worker + D1) */
import calc from "../../options.js";
import * as discord from "./discord.js";
import {hmac, sha256, sameText, randomId, hashPassword} from "./crypto.js";

const {OPTIONS, PARTS, OTHER, isTool, maxOf, unitOf, quality} = calc;
const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const TIERS = ["S", "A", "B", "C", "D", "?"],      // "?" = 확인불가, null = 미정 (유효옵은 1 유효, 0 쓰레기, 2 확인불가, null 미정)
  PAGE = 36, MAX_ITEMS = 20, MAX_IMAGE = 200 * 1024, KEEP_REQUESTS = 30 * DAY, KEEP_ITEMS = 14 * DAY;      // 팔리지 않은 판매글은 2주 뒤 지운다

const UNITS = ["개", "세트"];
class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new Fail(status, message); };

/* ───────── 입력 검사 ───────── */
function text(v, label, max, required) {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, "").trim() : "";
  if (required && !s) fail(400, `${label}을(를) 입력해 주세요.`);
  if (s.length > max) fail(400, `${label}은(는) ${max}자까지 쓸 수 있습니다.`);
  return s;
}
function itemFields(b) {
  let price = b.price == null || b.price === "" ? null : b.price;
  if (b.part === OTHER) {                      // 낱개 값은 만원보다 쌀 수 있어 1원(0.0001)까지 받는다
    if (price !== null && !(typeof price === "number" && price >= 1e-4 && price <= 1e7)) fail(400, "가격은 0.0001 ~ 10000000(만원) 사이의 숫자로 입력해 주세요.");
    if (price !== null) price = Math.round(price * 1e4) / 1e4;
  } else if (price !== null && !(Number.isInteger(price) && price > 0 && price <= 1e7)) fail(400, "가격은 만원 단위의 정수로 입력해 주세요.");
  const rest = {unit: null, part: b.part, price, memo: text(b.memo, "메모", 200), name: text(b.name, "아이템 이름", 40, b.part === OTHER), gender: ["m", "f"].includes(b.gender) ? b.gender : null};
  if (b.part === OTHER) {                      // 옵션 없는 아이템: 이름이 꼭 있어야 하고, 수치 자리에 수량을 적는다. 가격은 단위(개, 세트) 하나의 값
    if (!(Number.isInteger(b.value) && b.value > 0 && b.value <= 99999)) fail(400, "수량은 1 ~ 99999 사이의 정수로 입력해 주세요.");
    if (b.unit != null && !UNITS.includes(b.unit)) fail(400, "판매 단위를 골라 주세요.");
    return {option: "", job: "", value: b.value, quality: -1, ...rest, unit: b.unit || UNITS[0]};
  }
  const o = Object.hasOwn(OPTIONS, b.option) ? OPTIONS[b.option] : fail(400, "옵션을 골라 주세요.");
  if (!PARTS.includes(b.part)) fail(400, "부위를 골라 주세요.");
  if (o.tool && !isTool(b.part)) fail(400, `${o.name}은(는) 도구에만 붙는 옵션입니다. 부위를 도구로 골라 주세요.`);
  if (typeof b.value !== "number" || !isFinite(b.value)) fail(400, `${o.name}의 수치를 입력해 주세요.`);
  const abs = Math.round(Math.abs(b.value) * 100) / 100;
  if (abs < o.lo - 1e-9 || abs > maxOf(o.name, b.part) + 1e-9) fail(400, `${o.name}의 수치는 ${o.lo} ~ ${maxOf(o.name, b.part)}${unitOf(o.name)} 사이여야 합니다.`);
  return {option: o.name, job: o.job, value: o.neg ? -abs : abs, quality: isTool(b.part) ? -1 : quality(o.name, abs), ...rest};
}
async function body(req) {
  if (+(req.headers.get("content-length") || 0) > 64 * 1024) fail(413, "보낸 내용이 너무 깁니다.");
  let b; try { b = await req.json(); } catch { fail(400, "요청을 읽지 못했습니다."); }
  return b && typeof b === "object" ? b : fail(400, "요청을 읽지 못했습니다.");
}

/* ───────── 횟수 제한 (IP는 해시로만, 기간이 지나면 지움) ───────── */
async function limit(c, name, max, ms) {
  const key = name + ":" + (await hmac(c.env.SECRET, "ip:" + c.ip)).slice(0, 24);
  await limitKey(c, key, max, ms);
}
async function limitKey(c, key, max, ms) {
  const r = await c.db.prepare(`INSERT INTO rates (key, n, reset) VALUES (?1, 1, ?2)
    ON CONFLICT (key) DO UPDATE SET n = CASE WHEN reset < ?3 THEN 1 ELSE n + 1 END, reset = CASE WHEN reset < ?3 THEN ?2 ELSE reset END
    RETURNING n, reset`).bind(key, c.now + ms, c.now).first();
  if (r.n > max) fail(429, `너무 자주 시도했습니다. ${Math.max(1, Math.ceil((r.reset - c.now) / MIN))}분 뒤에 다시 해 주세요.`);
}

/* ───────── 로그인, 권한 ───────── */
const admins = env => (env.ADMIN_DISCORD_IDS || "").split(/[\s,]+/).filter(Boolean);
// 판매자 연동(authorization)과 관리자 로그인(x-admin)은 서로 다른 로그인이다. 같은 계정이라도 판매자로 연동한 것만으로는 관리자 권한이 없다.
async function sessionOf(c, table, header, form) {
  const m = form.exec(c.req.headers.get(header) || "");
  const u = m && await c.db.prepare(`SELECT u.* FROM ${table} s JOIN users u USING (discord_id) WHERE s.hash = ? AND s.expires > ?`).bind(await sha256(m[1]), c.now).first();
  return u ? {...u, session: m[1]} : null;
}
async function user(c) { return c.user !== undefined ? c.user : c.user = await sessionOf(c, "sessions", "authorization", /^Bearer ([0-9a-f]{64})$/); }
async function admin(c) {
  if (c.admin !== undefined) return c.admin;
  const a = await sessionOf(c, "admin_sessions", "x-admin", /^([0-9a-f]{64})$/);
  return c.admin = a && admins(c.env).includes(a.discord_id) ? a : null;      // 관리자 목록에서 빠지면 바로 권한이 사라진다
}
const needUser = async c => await user(c) || fail(401, "디스코드 연동이 필요합니다.");
// 비밀번호를 맞힌 사람에게 주는 관리 표: 글번호.만료.서명
const manageSig = (c, id, exp) => hmac(c.env.SECRET, `manage:${id}.${exp}`);
async function manageToken(c, id) { const exp = c.now + 2 * HOUR; return `${id}.${exp}.${await manageSig(c, id, exp)}`; }
async function needManage(c, post, ownerOnly) {
  if (!ownerOnly && await admin(c)) return;
  const u = await user(c);
  if (u && post.discord_id && post.discord_id === u.discord_id) return;
  const [id, exp, sig] = (c.req.headers.get("x-manage") || "").split(".");
  if (!post.discord_id && id === post.id && +exp > c.now && sameText(sig, await manageSig(c, id, exp))) return;
  fail(403, "이 글을 관리할 권한이 없습니다. 비밀번호를 다시 입력해 주세요.");
}
// 비밀번호로 올린 글을 묶는 코드. 닉네임과 비밀번호가 모두 같아야 같은 값이 나온다
const sellerCode = async (c, nick, password) => "p" + (await hmac(c.env.SECRET, `seller:${JSON.stringify([nick, password])}`)).slice(0, 16);
async function itemOf(c, id) {
  return await c.db.prepare("SELECT * FROM items WHERE id = ?").bind(id).first() || fail(404, "이미 지워진 판매글입니다.");
}
// 고른 세트 종류. 없으면 null (세트 없음)
const kindOf = async (c, id) => id == null ? null : Number.isInteger(id) && await c.db.prepare("SELECT id, name FROM set_kinds WHERE id = ?").bind(id).first() || fail(400, "없는 세트 종류입니다. 새로고침한 뒤 다시 골라 주세요.");
async function managedItem(c, id, ownerOnly) {
  const item = await itemOf(c, id), post = await c.db.prepare("SELECT * FROM posts WHERE id = ?").bind(item.post_id).first();
  await needManage(c, post, ownerOnly);
  return {...item, bundle: post.bundle, set_id: post.set_id};
}
// 세트면 세트의 모든 아이템, 아니면 그 아이템 하나
const together = async (c, item) => item.bundle ? (await c.db.prepare("SELECT * FROM items WHERE post_id = ? ORDER BY rowid").bind(item.post_id).all()).results : [item];
const LOT = "CASE WHEN p.bundle = 1 THEN p.id ELSE i.id END";      // 목록에서 한 칸으로 묶는 기준

const isPhone = s => /^\d[\d-]{1,13}\d$/.test(s) || fail(400, "전화번호는 숫자와 - 로만 적어 주세요.");
// 판매글의 연락 설정. 적지 않은 값은 번호 숨김, 알림 켬으로 본다
function contactFields(b) {
  const phone = text(b.phone, "전화번호", 15), via = b.via ?? [];
  if (phone) isPhone(phone);
  if (b.phone_show && !phone) fail(400, "노출할 전화번호를 적어 주세요.");
  if (!Array.isArray(via) || via.some(v => !VIA.includes(v))) fail(400, "없는 거래방식입니다.");
  return {phone: phone || null, phone_show: +!!b.phone_show, notify: +(b.notify !== false), via: VIA.filter(v => via.includes(v)).join()};
}

/* ───────── 기능 ───────── */
const routes = [];
const on = (method, path, fn) => routes.push([method, new RegExp("^/api" + path.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), fn]);

on("GET", "/me", async c => {
  const u = await user(c), a = await admin(c);
  const last = u && await c.db.prepare("SELECT phone FROM posts WHERE discord_id = ? AND phone IS NOT NULL ORDER BY created DESC LIMIT 1").bind(u.discord_id).first();
  if (u && !u.code) {                          // 판매자 링크용 코드는 처음 한 번만 만든다
    await c.db.prepare("UPDATE users SET code = ? WHERE discord_id = ? AND code IS NULL").bind(randomId(6), u.discord_id).run();
    u.code = (await c.db.prepare("SELECT code FROM users WHERE discord_id = ?").bind(u.discord_id).first()).code;
  }
  const sets = (await c.db.prepare("SELECT id, name FROM set_kinds ORDER BY id").all()).results;
  return {sets, discord: discord.ready(c.env), app: c.env.DISCORD_CLIENT_ID || null, user: u && {name: u.name, dm: !!u.dm_ok, phone: last?.phone || null, code: u.code}, admin: a && {name: a.name}};
});
on("POST", "/logout", async c => {
  const u = await user(c);
  if (u) await c.db.prepare("DELETE FROM sessions WHERE hash = ?").bind(await sha256(u.session)).run();
  return {};
});
on("POST", "/admin/logout", async c => {
  const a = await admin(c);
  if (a) await c.db.prepare("DELETE FROM admin_sessions WHERE hash = ?").bind(await sha256(a.session)).run();
  return {};
});
on("POST", "/me/test-dm", async c => {
  const u = await needUser(c);
  await limitKey(c, "testdm:" + u.discord_id, 5, 10 * MIN);
  const ok = await discord.dm(c.env, u.discord_id, {content: "거래 게시판 알림 시험입니다. 구매 요청이 오면 여기로 보내 드립니다."});
  await c.db.prepare("UPDATE users SET dm_ok = ? WHERE discord_id = ?").bind(+ok, u.discord_id).run();
  return {ok};
});

/* 디스코드 연동. 결과는 주소 뒤 # 부분으로만 돌려줘 서버 기록에 남지 않는다. */
const VIA = ["discord", "phone"];
const PAGES = {trade: "trade.html", "admin-trade": "trade.html", "admin-tiers": "tiers.html"}, isAdminLogin = back => back.startsWith("admin-");
on("GET", "/auth/discord", async c => {
  if (!discord.ready(c.env)) fail(503, "디스코드 연동이 아직 준비되지 않았습니다.");
  const nonce = c.url.searchParams.get("nonce") || "", back = c.url.searchParams.get("back");
  if (!/^[0-9a-f]{32}$/.test(nonce) || !Object.hasOwn(PAGES, back)) fail(400, "잘못된 연동 요청입니다.");
  const s = `${nonce}.${back}.${c.now + 10 * MIN}`;
  return Response.redirect(discord.authorizeUrl(c.env, c.url.origin, `${s}.${await hmac(c.env.SECRET, "state:" + s)}`, isAdminLogin(back)), 302);
});
on("GET", "/auth/callback", async c => {
  const [nonce, back, exp, sig] = (c.url.searchParams.get("state") || "").split(".");
  if (!Object.hasOwn(PAGES, back) || !(+exp > c.now) || !sameText(sig, await hmac(c.env.SECRET, `state:${nonce}.${back}.${exp}`)))
    fail(400, "연동 시간이 지났습니다. 사이트에서 다시 시도해 주세요.");
  const go = q => new Response(null, {status: 302, headers: {location: c.env.SITE_URL + PAGES[back] + "#" + new URLSearchParams(q), "cache-control": "no-store", "referrer-policy": "no-referrer"}});
  const code = c.url.searchParams.get("code");
  if (!code) return go({login: "cancel"});
  const asAdmin = isAdminLogin(back), who = await discord.login(c.env, c.url.origin, code);
  if (!who) return go({login: "fail"});
  const token = randomId(32);
  if (asAdmin) {
    if (!admins(c.env).includes(who.id)) return go({login: "notadmin"});
    await c.db.batch([
      c.db.prepare("INSERT INTO users (discord_id, name) VALUES (?1, ?2) ON CONFLICT (discord_id) DO UPDATE SET name = ?2").bind(who.id, who.name),
      c.db.prepare("INSERT INTO admin_sessions (hash, discord_id, expires) VALUES (?, ?, ?)").bind(await sha256(token), who.id, c.now + 30 * DAY)]);
    return go({login: "admin", nonce, token});
  }
  const had = await c.db.prepare("SELECT dm_ok FROM users WHERE discord_id = ?").bind(who.id).first();
  const ok = had?.dm_ok ? true : await discord.dm(c.env, who.id, {content: "거래 게시판에 연동했습니다. 내 판매글에 구매 요청이 오면 여기로 보내 드립니다."});
  await c.db.batch([
    c.db.prepare("INSERT INTO users (discord_id, name, dm_ok) VALUES (?1, ?2, ?3) ON CONFLICT (discord_id) DO UPDATE SET name = ?2, dm_ok = ?3").bind(who.id, who.name, +ok),
    c.db.prepare("INSERT INTO sessions (hash, discord_id, expires) VALUES (?, ?, ?)").bind(await sha256(token), who.id, c.now + 30 * DAY),
  ]);
  return go({login: "ok", nonce, token});
});

/* 티어 */
on("GET", "/tiers", async c => {
  const [t, n] = await c.db.batch([
    c.db.prepare("SELECT option, tier, valid, comment, updated FROM tiers"),
    c.db.prepare(`SELECT i.option, COUNT(DISTINCT ${LOT}) AS n FROM items i JOIN posts p ON p.id = i.post_id WHERE i.sold = 0 AND i.option <> '' GROUP BY i.option`)]);
  return {tiers: t.results, selling: Object.fromEntries(n.results.map(r => [r.option, r.n]))};
});
on("PUT", "/tiers", async c => {
  if (!await admin(c)) fail(403, "티어는 관리자만 고칠 수 있습니다.");
  const b = await body(c.req);
  if (!Object.hasOwn(OPTIONS, b.option)) fail(400, "없는 옵션입니다.");
  if (b.tier !== null && !TIERS.includes(b.tier)) fail(400, "없는 티어입니다.");
  if (![null, 0, 1, 2].includes(b.valid)) fail(400, "유효옵 값이 잘못됐습니다.");
  const row = {option: b.option, tier: b.tier, valid: b.valid, comment: text(b.comment, "코멘트", 300), updated: c.now};
  await c.db.prepare(`INSERT INTO tiers (option, tier, valid, comment, updated) VALUES (?1, ?2, ?3, ?4, ?5)
    ON CONFLICT (option) DO UPDATE SET tier = ?2, valid = ?3, comment = ?4, updated = ?5`).bind(...Object.values(row)).run();
  return row;
});

/* 세트 종류: 관리자만 편집. 바꿀 때마다 새 목록을 돌려준다 */
const setKinds = async (c, method, id) => {
  if (!await admin(c)) fail(403, "세트 종류는 관리자만 고칠 수 있습니다.");
  let n = 0;
  if (method === "DELETE") n = (await c.db.batch([      // 이 종류로 올라온 세트는 지우지 않고 '세트 없음'으로 바꾼다
    c.db.prepare("UPDATE posts SET set_id = NULL WHERE set_id = ?").bind(id), c.db.prepare("DELETE FROM set_kinds WHERE id = ?").bind(id)]))[0].meta.changes;
  else {
    const name = text((await body(c.req)).name, "세트 이름", 20, true).replace(/\s+/g, " ");
    if (name === "세트 없음") fail(400, "'세트 없음'은 이미 기본으로 들어 있습니다.");
    if (await c.db.prepare("SELECT 1 FROM set_kinds WHERE name = ? AND id IS NOT ?").bind(name, id ?? null).first()) fail(409, "같은 이름의 세트가 이미 있습니다.");
    if (id === undefined) await c.db.prepare("INSERT INTO set_kinds (name) VALUES (?)").bind(name).run();
    else if (!(await c.db.prepare("UPDATE set_kinds SET name = ? WHERE id = ?").bind(name, id).run()).meta.changes) fail(404, "이미 삭제된 세트 종류입니다.");
  }
  return {changed: n, sets: (await c.db.prepare("SELECT id, name FROM set_kinds ORDER BY id").all()).results};
};
on("POST", "/sets", c => setKinds(c, "POST"));
on("PUT", "/sets/:id", (c, {id}) => setKinds(c, "PUT", +id || 0));
on("DELETE", "/sets/:id", (c, {id}) => setKinds(c, "DELETE", +id || 0));

/* 판매글 목록과 검색 */
const SORTS = {new: "i.created DESC, i.id", cheap: "i.price IS NULL, i.price, i.id", quality: "i.quality DESC, i.id"};
on("GET", "/items", async c => {
  const p = c.url.searchParams, where = [], args = [];
  const add = (sql, ...a) => { where.push(sql); args.push(...a); };
  const number = k => { const v = p.get(k); return v && isFinite(+v) ? +v : null; };
  const me = await user(c), mine = p.get("mine") === "1" ? await needUser(c) : null;
  if (mine) add("p.discord_id = ?", mine.discord_id);
  let seller;
  if (p.get("seller")) {
    const code = p.get("seller"), byPw = code.startsWith("p");
    seller = byPw ? await c.db.prepare("SELECT nick FROM posts WHERE seller = ? LIMIT 1").bind(code).first() : await c.db.prepare("SELECT u.discord_id, p.nick FROM users u LEFT JOIN posts p ON p.discord_id = u.discord_id WHERE u.code = ? ORDER BY p.created DESC LIMIT 1").bind(code).first();
    if (byPw) add("p.seller = ?", code); else add("p.discord_id = ?", seller ? seller.discord_id : "");
  }
  if (p.get("id")) add("i.id = ?", p.get("id"));
  else if (p.get("hidesold") === "1" || !mine && p.get("sold") !== "1") add("i.sold = 0");
  for (const w of (p.get("q") || "").slice(0, 60).split(/\s+/).filter(Boolean).slice(0, 5))
    add("instr(lower(replace(i.option || '|' || i.job || '|' || p.nick || '|' || i.name || '|' || i.memo || '|' || ifnull(i.part, '') || iif(p.bundle = 1, '|' || ifnull(k.name, '') || '세트', ''), ' ', '')), lower(?)) > 0", w);
  if (p.get("job")) add("i.job = ?", p.get("job"));
  if (p.get("part") === "세트") add("p.bundle = 1");
  if (p.get("set") === "none") add("p.bundle = 1 AND k.id IS NULL"); else if (number("set") !== null) add("p.bundle = 1 AND p.set_id = ?", number("set"));
  if (PARTS.includes(p.get("part"))) add("i.part = ?", p.get("part"));
  if (["m", "f"].includes(p.get("gender"))) add("i.gender = ?", p.get("gender"));
  if (TIERS.includes(p.get("tier"))) add("t.tier = ?", p.get("tier"));
  if (p.get("valid") === "1") add("t.valid = 1");
  if (number("minq") !== null) add("i.quality >= ?", number("minq") / 100 - 1e-9);
  if (number("maxp") !== null) add("i.price <= ?", number("maxp"));
  const from = `FROM items i JOIN posts p ON p.id = i.post_id LEFT JOIN tiers t ON t.option = i.option LEFT JOIN set_kinds k ON k.id = p.set_id ${where.length ? "WHERE " + where.join(" AND ") : ""}`;
  const page = Math.min(Math.max(Math.floor(number("page") || 0), 0), 1000);
  // 세트는 조건에 맞는 아이템이 하나라도 있으면 한 칸으로 나온다. MAX 덕분에 나머지 칸은 품질이 가장 높은 아이템의 값이다
  const [rows, count] = await c.db.batch([
    c.db.prepare(`SELECT MAX(i.quality), p.bundle, k.id AS set_id, k.name AS set_name, i.id, i.post_id AS post, i.option, i.value, i.price, i.memo, i.name, i.gender, i.part, i.unit, i.has_image AS image, i.sold, i.created, p.nick, p.via,
      CASE WHEN p.phone_show = 1 AND i.sold = 0 THEN p.phone END AS phone,
      p.discord_id IS NOT NULL AS discord, t.tier, t.valid ${me ? ", p.discord_id IS ? AS own, CASE WHEN p.discord_id IS ? THEN CASE WHEN p.bundle = 1 THEN (SELECT COUNT(*) FROM items x JOIN requests r ON r.item_id = x.id WHERE x.post_id = p.id) ELSE (SELECT COUNT(*) FROM requests r WHERE r.item_id = i.id) END END AS requests" : ""}
      ${from} GROUP BY ${LOT} ORDER BY i.sold, ${SORTS[Object.hasOwn(SORTS, p.get("sort")) ? p.get("sort") : "new"]} LIMIT ${PAGE} OFFSET ${page * PAGE}`).bind(...(me ? [me.discord_id, me.discord_id] : []), ...args),
    c.db.prepare(`SELECT COUNT(DISTINCT ${LOT}) AS n ${from}`).bind(...args)]);
  const sets = rows.results.filter(r => r.bundle).map(r => r.post);
  const parts = sets.length ? (await c.db.prepare(`SELECT i.post_id AS post, i.id, i.option, i.value, i.name, i.gender, i.part, i.unit, i.has_image AS image, t.tier, t.valid
    FROM items i LEFT JOIN tiers t ON t.option = i.option WHERE i.post_id IN (${sets.map(() => "?").join()}) ORDER BY i.rowid`).bind(...sets).all()).results.sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part)) : [];      // 머리, 상의, 하의, 신발 순
  const items = rows.results.map(({bundle, set_id, set_name, "MAX(i.quality)": _, ...r}) => bundle ? {...r, set_id, set_name, set: parts.filter(x => x.post === r.post).map(({post, ...x}) => x)} : r);
  return {items, seller: seller === undefined ? undefined : seller && {nick: seller.nick}, total: count.results[0].n, more: (page + 1) * PAGE < count.results[0].n};
});

on("POST", "/posts", async c => {
  const b = await body(c.req), u = await user(c), nick = text(b.nick, "닉네임", 20, true), k = contactFields(b);
  if (!Array.isArray(b.items) || !b.items.length) fail(400, "판매할 아이템을 하나 이상 넣어 주세요.");
  if (b.items.length > MAX_ITEMS) fail(400, `한 번에 ${MAX_ITEMS}개까지 올릴 수 있습니다.`);
  const bundle = +!!b.bundle, kind = bundle ? await kindOf(c, b.set_id) : null;
  if (bundle && b.items.length < 2) fail(400, "세트에는 아이템을 두 개 이상 넣어 주세요.");
  const items = b.items.map(i => ({id: randomId(8), ...itemFields({...i, ...(bundle && {price: b.price, memo: b.memo})})}));
  let salt = null, hash = null, code = null;
  if (!u) {
    if (typeof b.password !== "string" || b.password.length < 4 || b.password.length > 64) fail(400, "비밀번호는 4 ~ 64자로 정해 주세요.");
    salt = randomId(16);
  }
  await limit(c, "post", 10, HOUR);
  if (!u) { hash = await hashPassword(c.env.SECRET, salt, b.password); code = await sellerCode(c, nick, b.password); }
  const id = randomId(8);
  await c.db.batch([
    c.db.prepare("INSERT INTO posts (id, nick, discord_id, pw_salt, pw_hash, created, phone, phone_show, notify, via, seller, bundle, set_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, nick, u ? u.discord_id : null, salt, hash, c.now, k.phone, k.phone_show, k.notify, k.via, code, bundle, kind && kind.id),
    ...items.map(i => c.db.prepare("INSERT INTO items (id, post_id, option, job, value, quality, price, memo, name, gender, part, unit, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(i.id, id, i.option, i.job, i.value, i.quality, i.price, i.memo, i.name, i.gender, i.part, i.unit, c.now))]);
  return {post: id, items: items.map(i => i.id), manage: u ? null : await manageToken(c, id)};
});
// 연동하지 않은 판매자: 닉네임과 비밀번호로 내 판매자 링크 찾기
on("POST", "/seller", async c => {
  const b = await body(c.req), nick = text(b.nick, "닉네임", 20, true);
  if (typeof b.password !== "string" || !b.password || b.password.length > 64) fail(400, "비밀번호를 적어 주세요.");
  await limit(c, "seller", 8, 15 * MIN);
  await limitKey(c, "seller:" + (await sha256(nick)).slice(0, 24), 60, 15 * MIN);
  const code = await sellerCode(c, nick, b.password);
  if (!await c.db.prepare("SELECT 1 FROM posts WHERE seller = ? LIMIT 1").bind(code).first()) fail(404, "닉네임이나 비밀번호가 맞지 않거나, 올린 판매글이 없습니다.");
  return {code};
});
on("POST", "/posts/:id/unlock", async (c, {id}) => {
  const b = await body(c.req);
  await limit(c, "pw:" + id, 8, 15 * MIN);
  await limitKey(c, "pw:" + id, 60, 15 * MIN);
  const post = await c.db.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first() || fail(404, "이미 지워진 판매글입니다.");
  if (post.discord_id) fail(403, "디스코드로 올린 글입니다. 올린 계정으로 연동하면 관리할 수 있습니다.");
  if (typeof b.password !== "string" || b.password.length > 64 || !sameText(post.pw_hash, await hashPassword(c.env.SECRET, post.pw_salt, b.password))) fail(403, "비밀번호가 맞지 않습니다.");
  return {manage: await manageToken(c, id)};
});

/* 연락 설정: 숨긴 번호가 들어 있어 올린 사람만 보고 고친다 (관리자도 못 봄) */
const ownPost = async (c, id) => {
  const post = await c.db.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first() || fail(404, "이미 지워진 판매글입니다.");
  await needManage(c, post, true); return post;
};
on("GET", "/posts/:id/contact", async (c, {id}) => {
  const p = await ownPost(c, id), n = await c.db.prepare("SELECT COUNT(*) AS n FROM items WHERE post_id = ?").bind(id).first();
  return {phone: p.phone, phone_show: p.phone_show, notify: p.notify, via: p.via, items: n.n};
});
on("PUT", "/posts/:id/contact", async (c, {id}) => {
  await ownPost(c, id);
  const k = contactFields(await body(c.req));
  await c.db.prepare("UPDATE posts SET phone = ?, phone_show = ?, notify = ?, via = ? WHERE id = ?").bind(k.phone, k.phone_show, k.notify, k.via, id).run();
  return k;
});

on("PATCH", "/items/:id", async (c, {id}) => {
  const old = await managedItem(c, id), b = await body(c.req);
  // 세트는 items 로 아이템별 내용을, 나머지 값으로 세트 전체의 가격, 메모, 판매완료를 고친다
  const all = await together(c, old), edits = old.bundle ? (Array.isArray(b.items) ? b.items : []) : [{...b, id}];
  const kind = old.bundle ? await kindOf(c, b.set_id === undefined ? old.set_id : b.set_id) : null;
  const next = all.map(o => {
    const {option, value, price, memo, name, gender, part, unit} = o, e = edits.find(x => x && x.id === o.id);
    const shared = old.bundle ? {price: b.price === undefined ? price : b.price, memo: b.memo === undefined ? memo : b.memo} : {};
    return {id: o.id, ...itemFields({option, value, price, memo, name, gender, part, unit, ...e, ...shared})};
  });
  const sold = b.sold == null ? old.sold : +!!b.sold;
  // 오래된 판매완료 글을 다시 팔면 그때부터 2주를 센다 (바로 지워지지 않게)
  const created = old.sold && !sold && old.created < c.now - KEEP_ITEMS ? c.now : old.created;
  await c.db.batch([...(old.bundle ? [c.db.prepare("UPDATE posts SET set_id = ? WHERE id = ?").bind(kind && kind.id, old.post_id)] : []), ...next.map(f => c.db.prepare("UPDATE items SET option = ?, job = ?, value = ?, quality = ?, price = ?, memo = ?, name = ?, gender = ?, part = ?, unit = ?, sold = ?, created = ? WHERE id = ?")
    .bind(f.option, f.job, f.value, f.quality, f.price, f.memo, f.name, f.gender, f.part, f.unit, sold, created, f.id))]);
  const out = ({id, option, value, name, gender, part, unit}) => ({id, option, value, name, gender, part, unit}), {price, memo} = next[0];
  return old.bundle ? {price, memo, sold, set_id: kind && kind.id, set_name: kind && kind.name, set: next.map(out)} : {...out(next[0]), price, memo, sold};
});
on("DELETE", "/items/:id", async (c, {id}) => {
  const item = await managedItem(c, id), ids = (await together(c, item)).map(i => i.id), list = ids.map(() => "?").join();      // 세트는 통째로 지운다
  await c.db.batch([
    c.db.prepare(`DELETE FROM requests WHERE item_id IN (${list})`).bind(...ids), c.db.prepare(`DELETE FROM images WHERE item_id IN (${list})`).bind(...ids),
    c.db.prepare(`DELETE FROM items WHERE id IN (${list})`).bind(...ids),
    c.db.prepare("DELETE FROM posts WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM items WHERE post_id = ?1)").bind(item.post_id)]);
  return {};
});

/* 캡처 이미지 */
function imageType(b) {
  const s = String.fromCharCode(...b.slice(0, 12));
  return s.startsWith("\x89PNG") ? "image/png" : s.startsWith("\xff\xd8\xff") ? "image/jpeg" : s.startsWith("RIFF") && s.endsWith("WEBP") ? "image/webp" : null;
}
on("PUT", "/items/:id/image", async (c, {id}) => {
  await managedItem(c, id);
  if (+(c.req.headers.get("content-length") || 0) > MAX_IMAGE) fail(413, "캡처 용량이 너무 큽니다.");
  const data = new Uint8Array(await c.req.arrayBuffer()), type = imageType(data);
  if (data.length > MAX_IMAGE) fail(413, "캡처 용량이 너무 큽니다.");
  if (!type) fail(400, "PNG, JPG, WEBP 이미지만 올릴 수 있습니다.");
  await c.db.batch([
    c.db.prepare("INSERT OR REPLACE INTO images (item_id, type, data) VALUES (?, ?, ?)").bind(id, type, data.buffer),
    c.db.prepare("UPDATE items SET has_image = 1 WHERE id = ?").bind(id)]);
  return {};
});
on("GET", "/items/:id/image", async (c, {id}) => {
  const r = await c.db.prepare("SELECT type, data FROM images WHERE item_id = ?").bind(id).first() || fail(404, "캡처가 없습니다.");
  return new Response(new Uint8Array(r.data), {headers: {"content-type": r.type, "cache-control": "public, max-age=86400", "content-security-policy": "default-src 'none'"}});
});

/* 구매 요청 */
on("POST", "/items/:id/requests", async (c, {id}) => {
  const b = await body(c.req), nick = text(b.nick, "닉네임", 20, true), phone = text(b.phone, "전화번호", 15, true), message = text(b.message, "요청 문구", 300, true);
  isPhone(phone);
  const item = await itemOf(c, id);
  if (item.sold) fail(409, "이미 판매가 끝난 아이템입니다.");
  await limit(c, "req", 10, 10 * MIN);
  const post = await c.db.prepare("SELECT p.discord_id, p.notify, p.bundle, k.name AS set_name FROM posts p LEFT JOIN set_kinds k ON k.id = p.set_id WHERE p.id = ?").bind(item.post_id).first();
  await limit(c, "req:" + (post.bundle ? item.post_id : id), 3, HOUR);
  const rid = randomId(8);
  await c.db.prepare("INSERT INTO requests (id, item_id, nick, phone, message, created) VALUES (?, ?, ?, ?, ?, ?)").bind(rid, id, nick, phone, message, c.now).run();
  let sent = false;
  if (post.discord_id && !post.notify) await c.db.prepare("UPDATE requests SET delivered = 2 WHERE id = ?").bind(rid).run();
  else if (post.discord_id) {
    sent = await discord.dm(c.env, post.discord_id, discord.requestMessage(c.env, item, {nick, phone, message}, post.bundle ? await together(c, {...item, bundle: 1}) : null, post.set_name));
    await c.db.batch([c.db.prepare("UPDATE requests SET delivered = ? WHERE id = ?").bind(+sent, rid),
      c.db.prepare("UPDATE users SET dm_ok = ? WHERE discord_id = ?").bind(+sent, post.discord_id)]);
  }
  return {sent};
});
on("GET", "/items/:id/requests", async (c, {id}) => {
  const ids = (await together(c, await managedItem(c, id, true))).map(i => i.id);          // 전화번호가 들어 있어 관리자에게도 보이지 않는다
  return {requests: (await c.db.prepare(`SELECT nick, phone, message, delivered, created FROM requests WHERE item_id IN (${ids.map(() => "?").join()}) ORDER BY created DESC LIMIT 100`).bind(...ids).all()).results};
});

/* ───────── 2주 지난 판매글 지우기 ───────── */
// 판매완료 글과 관리자 계정으로 올린 글은 남긴다. 캡처와 받은 구매 요청도 함께 지운다
function expireItems(env, now) {
  const keep = admins(env), old = `SELECT i.id FROM items i JOIN posts p ON p.id = i.post_id WHERE i.sold = 0 AND i.created < ? AND ifnull(p.discord_id, '') NOT IN (${keep.map(() => "?").join()})`;
  return [`DELETE FROM requests WHERE item_id IN (${old})`, `DELETE FROM images WHERE item_id IN (${old})`, `DELETE FROM items WHERE id IN (${old})`]
    .map(q => env.DB.prepare(q).bind(now - KEEP_ITEMS, ...keep))
    .concat(env.DB.prepare("DELETE FROM posts WHERE created < ? AND NOT EXISTS (SELECT 1 FROM items WHERE post_id = posts.id)").bind(now - KEEP_ITEMS));
}

/* ───────── 들어오는 요청 처리 ───────── */
async function handle(req, env) {
  const c = {req, env, url: new URL(req.url), db: env.DB, now: Date.now(), ip: req.headers.get("cf-connecting-ip") || "local"};
  if (!env.SECRET) fail(503, "서버 설정(SECRET)이 아직 끝나지 않았습니다.");
  for (const [method, re, fn] of routes) {
    const m = method === req.method && re.exec(c.url.pathname);
    if (m) { const r = await fn(c, m.groups || {}); return r instanceof Response ? r : Response.json(r, {headers: {"cache-control": "no-store"}}); }
  }
  fail(404, "없는 주소입니다.");
}
export default {
  async fetch(req, env) {
    let res;
    if (req.method === "OPTIONS") res = new Response(null, {status: 204});
    else try { res = await handle(req, env); } catch (e) {
      if (!(e instanceof Fail)) console.error(e);
      res = Response.json({error: e instanceof Fail ? e.message : "서버에서 문제가 생겼습니다. 잠시 뒤 다시 해 주세요."}, {status: e.status || 500, headers: {"cache-control": "no-store"}});
    }
    res = new Response(res.body, res);
    res.headers.set("access-control-allow-origin", new URL(env.SITE_URL).origin);
    res.headers.set("access-control-allow-headers", "authorization, content-type, x-manage, x-admin");
    res.headers.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE");
    res.headers.set("access-control-max-age", "86400");
    res.headers.set("vary", "origin");
    res.headers.set("x-content-type-options", "nosniff");
    return res;
  },
  async scheduled(_, env) {
    const now = Date.now();
    await env.DB.batch([
      ...expireItems(env, now),
      env.DB.prepare("DELETE FROM requests WHERE created < ?").bind(now - KEEP_REQUESTS),
      env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(now),
      env.DB.prepare("DELETE FROM admin_sessions WHERE expires < ?").bind(now),
      env.DB.prepare("DELETE FROM rates WHERE reset < ?").bind(now)]);
  }
};
