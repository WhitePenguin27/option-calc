/* 티어 리스트(tiers.html)와 거래 게시판(trade.html)이 함께 쓰는 서버 연결, 디스코드 연동 */
// 서버(worker)를 올린 뒤 나오는 주소를 넣습니다. 예: "https://option-trade.내이름.workers.dev"
const SERVER = "https://option-trade.whitepenguin27.workers.dev";
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const API = LOCAL ? "http://localhost:8787/api" : SERVER && SERVER + "/api";
const NO_SERVER = "아직 서버를 연결하지 않아 이 기능을 쓸 수 없습니다.";
const TIERS = ["S", "A", "B", "C", "D"], UNKNOWN = "?";      // UNKNOWN = 확인불가. 아직 손대지 않은 미정(null)과 다르다

const store = {
  get: (s, k) => { try { return s.getItem(k); } catch (e) { return null; } },
  set: (s, k, v) => { try { v == null ? s.removeItem(k) : s.setItem(k, v); } catch (e) {} },
};
const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, text, fn) => { const b = mk("button", "btn " + cls, text); b.type = "button"; b.addEventListener("click", fn); return b; };
function field(label, ctl, cls) { const f = mk("label", "field " + (cls || "")); f.append(mk("span", "", label), ctl); return f; }
function input(attrs) { const i = mk(attrs.rows ? "textarea" : "input", "ctl"); Object.assign(i, attrs); return i; }
function select(options, value) { const s = mk("select", "ctl"); options.forEach(([v, t]) => s.add(new Option(t, v))); if (value != null) s.value = value; return s; }
function optionSelect(value, blank) {
  const s = mk("select", "ctl"); let og = null;
  if (blank) s.add(new Option(blank, ""));
  NAMES.forEach(n => { const j = OPTIONS[n].job; if (!og || og.label !== j) { og = mk("optgroup"); og.label = j; s.appendChild(og); } og.appendChild(new Option(n + (OPTIONS[n].tool ? " (도구)" : ""), n)); });
  s.value = value || ""; return s;
}
const JOBS = [...new Set(RAW.map(r => r[0]))];
const tierMark = t => { const e = mk("span", "tier t-" + t, t); e.title = t + "티어"; return e; };

async function api(method, path, data, manage) {
  if (!API) throw new Error(NO_SERVER);
  const headers = {}, token = store.get(localStorage, "trade-session"), adm = store.get(localStorage, "trade-admin"), raw = data instanceof Blob;
  if (token) headers.authorization = "Bearer " + token;
  if (adm) headers["x-admin"] = adm;                 // 관리자 로그인은 판매자 연동과 따로 보관한다
  if (manage) headers["x-manage"] = manage;
  if (data) headers["content-type"] = raw ? data.type : "application/json";
  let r, j;
  try { r = await fetch(API + path, {method, headers, body: raw ? data : data && JSON.stringify(data)}); j = await r.json(); }
  catch (e) { throw new Error("서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요."); }
  if (!r.ok) { const e = new Error(j.error || "요청을 처리하지 못했습니다."); e.status = r.status; throw e; }
  return j;
}

/* 디스코드 연동: 연동하고 돌아온 주소의 # 뒤에서 결과를 받는다. nonce 가 이 브라우저에서 시작한 것과 같을 때만 받아들인다. */
const loginResult = (() => {
  const q = new URLSearchParams(location.hash.slice(1)), kind = q.get("login");
  if (!kind) return null;
  history.replaceState(null, "", location.pathname + location.search);
  const nonce = store.get(sessionStorage, "trade-nonce"); store.set(sessionStorage, "trade-nonce", null);
  if ((kind === "ok" || kind === "admin") && nonce && nonce === q.get("nonce") && /^[0-9a-f]{64}$/.test(q.get("token"))) {
    store.set(localStorage, kind === "admin" ? "trade-admin" : "trade-session", q.get("token"));
    return {ok: true, text: kind === "admin" ? "관리자로 로그인했습니다." : "디스코드를 연동했습니다."};
  }
  if (kind === "notadmin") return {ok: false, text: "이 디스코드 계정은 관리자가 아닙니다."};
  return {ok: false, text: kind === "cancel" ? "디스코드 연동을 취소했습니다." : "디스코드를 연동하지 못했습니다. 다시 시도해 주세요."};
})();
function startLogin(back) {
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
  store.set(sessionStorage, "trade-nonce", nonce);
  location.href = `${API}/auth/discord?nonce=${nonce}&back=${back}`;
}
async function adminLogout() { try { await api("POST", "/admin/logout"); } catch (e) {} store.set(localStorage, "trade-admin", null); location.reload(); }
// 관리자 로그인 버튼은 관리자만 아는 주소(tiers.html#열쇠)로 들어왔을 때만 보인다. 여기에는 열쇠의 SHA-256 만 둔다.
// 버튼을 숨길 뿐이고, 실제 권한은 서버가 디스코드 계정으로 확인한다.
const ADMIN_KEY_HASH = "e199291bacb15b1b4fb9388a5a0c99131b2a01bc7251d5e4cbb35c8f7fad17e3", pageKey = location.hash.slice(1);
addEventListener("hashchange", () => { if (location.hash) location.reload(); });      // 열린 페이지에서 주소만 바꿔 넣은 경우
async function knowsAdminAddress() {
  if (!pageKey || !window.crypto || !crypto.subtle) return false;
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pageKey));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("") === ADMIN_KEY_HASH;
}
// 두 페이지 아래쪽의 관리자 로그인·로그아웃. page 는 돌아올 페이지(trade 또는 tiers)
async function adminLink(box, conf, page) {
  if (!conf.admin) store.set(localStorage, "trade-admin", null);
  if (conf.admin) box.appendChild(btn("text", "관리자 로그아웃", adminLogout));
  else if (conf.discord && await knowsAdminAddress()) box.appendChild(btn("text", "관리자 로그인", () => startLogin("admin-" + page)));
}
async function logout() { try { await api("POST", "/logout"); } catch (e) {} store.set(localStorage, "trade-session", null); location.reload(); }
