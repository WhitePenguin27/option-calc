/* 게임 화면 캡처(Alt+PrtSc)를 자동으로 읽기. 계산기(calc.html)와 거래 게시판(trade.html)이 함께 씀. recognize.js 다음에 불러온다.
   웹사이트는 게임 안에서 누른 키를 알 수 없어서, 이 창으로 돌아온 순간 클립보드에 새 캡처가 있는지 확인한다. */

/* 큰 화면에서 아이템 정보 창 찾기. 옵션 줄은 늘 같은 모양이다: 왼쪽 민트색 세로선 + 어두운 판(27,34,32).
   그 줄에서 시작해 창의 테두리 선을 찾는다. 설명이나 장착·버리기 칸이 있으면 창이 길어지므로 높이를 정해 두지 않는다. 넓은 것부터 [{x, y, w, h}] 를 돌려준다. */
function findItemWindows(d, W, H) {
  const mint = i => d[i + 1] > 90 && d[i + 1] - d[i] > 40 && d[i + 1] - d[i + 2] > 10;
  const base = i => Math.abs(d[i] - 27) < 8 && Math.abs(d[i + 1] - 34) < 8 && Math.abs(d[i + 2] - 32) < 8;
  const at = (x, y) => (y * W + x) * 4, found = [];
  const run = new Uint16Array(W);
  const plate = (x, y) => { let e = x + 6, miss = 0; for (let k = e; k < W && miss < 3; k++) if (base(at(k, y))) { e = k; miss = 0; } else miss++; return e - x; };
  // 판 안에 옵션 이름(흰 글자)과 오른쪽 수치(민트색 글자)가 있어야 한다
  const words = (x, top, w, n) => {
    let white = 0, num = 0;
    for (let y = top + 2; y < top + n - 2; y++) for (let k = x + 8; k < x + w; k++) { const i = at(k, y); if (d[i] > 140 && d[i + 1] > 140 && d[i + 2] > 140) white++; else if (k > x + w * .5 && mint(i)) num++; }
    const area = w * n; return white > area * .005 && white < area * .4 && num > area * .004 && num < area * .3;
  };
  const lum = (x, y) => { const i = at(x, y); return (d[i] + d[i + 1] + d[i + 2]) / 3; };
  // 옵션 줄(왼쪽 x, 위 top, 너비 w, 높이 n)을 담은 창의 테두리. 선은 바로 안쪽(k 픽셀)보다 밝다. 바깥은 배경이라 비교하지 않는다.
  function frame(x, top, w, n) {
    const k = Math.max(3, Math.round(n * .1)), end = top + n;
    const side = (from, dir) => {                      // 옵션 줄 옆의 세로 테두리
      let best = 12, bx = Math.round(from + dir * n * .4);
      for (let i = Math.round(n * .12); i < n * .8; i++) {
        const c = from + dir * i; if (c < 0 || c >= W) break;
        let sum = 0, m = 0; for (let y = top; y < end; y += 2, m++) sum += Math.min(60, lum(c, y) - lum(c - dir * k, y));
        if (sum / m > best) { best = sum / m; bx = c; } else if (best > 20 && sum / m < best * .3) break;
      }
      return bx;
    };
    const L = Math.max(0, side(x, -1)), R = Math.min(W - 1, side(x + w, 1));
    const line = (y, dir, a, b) => {                   // 가로로 이어진 선의 비율. dir: 안쪽 방향
      if (y < 0 || y >= H || y + dir * k < 0 || y + dir * k >= H) return 0;
      let hit = 0, m = 0, run = 0; const long = n * .6 / 2;      // 짧게 끊기는 것은 글자라서 세지 않는다
      for (let c = Math.round(a); c < b; c += 2, m++) if (lum(c, y) - lum(c, y + dir * k) > 14) run++; else { if (run >= long) hit += run; run = 0; }
      return (run >= long ? hit + run : hit) / m;
    };
    // 창 안의 구분선이면 양옆 테두리가 그 위로도 이어진다. 오른쪽은 아이템 그림에 가릴 수 있어, 위아래 색만 다른 경계면인지도 본다
    const inside = y => {
      let l = 0, r = 0, m = 0, flat = 0, q = 0;
      for (let v = Math.round(y - n * .15); v > y - n && v >= 0; v--, m++) {
        if (Math.max(lum(L, v), lum(Math.min(W - 1, L + 1), v)) - lum(Math.min(W - 1, L + k + 2), v) > 14) l++;
        if (Math.max(lum(R, v), lum(Math.max(0, R - 1), v)) - lum(Math.max(0, R - k - 1), v) > 14) r++;
      }
      for (let c = Math.round(L + n * .6); y >= k && c < R - n; c += 2, q++) if (Math.abs(lum(c, y - k) - lum(c, y)) < 9) flat++;
      return m > 0 && l / m > .8 && (r / m > .6 || flat / q > .6);
    };
    let t = null, b = null;
    for (let y = Math.round(top - n * 2.8); y > top - n * 10 && y >= 0; y--) if (line(y, 1, L + n * .6, R - 2) > .45 && !inside(y)) { t = y; while (line(t - 1, 1, L + n * .6, R - 2) > .45) t--; break; }
    const below = (from, to) => { for (let y = Math.round(from); y < to && y < H; y++) if (line(y, -1, L + 3, R - n * .5) > .7) return y; return null; };
    b = below(end + n * .1, end + n * 1.1);
    if (b != null) {                                   // 이 선 아래가 고르게 까만 판이면 장착·버리기 칸이 더 있다
      let dark = 0, m = 0; const y = Math.round(b + n * .4); if (y < H) for (let c = Math.round(L + n * .2); c < L + (R - L) * .4; c++, m++) if (lum(c, y) < 18) dark++;
      let edge = 0; for (let i = 0; i < 5; i++) { const e = Math.round(b + n * (.3 + i * .15)); if (e < H && Math.max(lum(L, e), lum(Math.min(W - 1, L + 1), e)) - lum(L + k + 1, e) > 14) edge++; }
      if (m && dark / m > .85 && edge >= 4) b = below(b + n * .5, b + n * 3.6) ?? b;
    }
    // 아이템 그림이 창 위로 조금 튀어나온다
    const l = Math.max(0, Math.round(L - n * .12)), r = Math.min(W, Math.round(R + n * .12) + 1);
    const y0 = Math.max(0, Math.round(t != null ? t - n * .35 : top - n * 3.85)), y1 = Math.min(H, Math.round(b != null ? b + n * .12 : end + n * .55) + 1);
    return {x: l, y: y0, w: r - l, h: y1 - y0, left: L, right: R, head: t, sure: t != null && b != null};
  }
  for (let y = 0; y <= H; y++) for (let x = 0; x < W - 12; x++) {
    if (y < H && mint(at(x, y)) && (base(at(x + 3, y)) || base(at(x + 5, y)) || base(at(x + 8, y)))) { run[x]++; continue; }
    const n = run[x]; run[x] = 0;
    if (n < 16 || n > 200) continue;
    const top = y - n, pad = Math.max(2, Math.round(n * .08)), ws = [plate(x, top + pad), plate(x, y - 1 - pad)], w = Math.max(...ws);      // "번"처럼 높은 글자가 한쪽 줄을 끊을 수 있어 긴 쪽을 쓴다
    if (Math.min(...ws) < n * 4 || w > n * 14 || found.some(f => Math.abs(f.bx - x) < n && Math.abs(f.top - top) < n) || !words(x, top, w, n)) continue;
    found.push({...frame(x, top, w, n), bx: x, top, plate: w, n});
  }
  return found.sort((a, b) => b.plate - a.plate);
}
const isScreen = img => img.width > 640 || img.height > 520;      // 아이템 창만 자른 캡처보다 크면 화면 전체로 본다
// 화면 전체 캡처면 아이템 정보 창만 잘라 돌려준다. 못 찾으면 null, 이미 잘린 캡처면 그대로.
function cropItem(img) {
  if (!isScreen(img)) return img;
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const g = c.getContext("2d", {willReadFrequently: true}); g.drawImage(img, 0, 0);
  const f = findItemWindows(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)[0];
  if (!f) return null;
  const o = document.createElement("canvas"); o.width = f.w; o.height = f.h; o.getContext("2d").drawImage(c, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
  return o;
}
const NO_WINDOW = "캡처에서 아이템 정보 창을 찾지 못했습니다. 아이템에 마우스를 올려 창이 보일 때 캡처해 주세요.";

/* 켜고 끄는 판. onImage(파일) 은 새 캡처가 들어올 때마다 불린다. */
function captureBox(onImage) {
  const el = (t, c, s) => { const e = document.createElement(t); if (c) e.className = c; if (s != null) e.textContent = s; return e; };
  const box = el("div", "cap"), b = el("button", "btn slim", "게임 캡처 자동 입력 켜기"), body = el("div", "cap-on"), say = el("p", "cap-say");
  b.type = "button"; b.setAttribute("aria-pressed", "false"); body.hidden = true; say.setAttribute("role", "status");
  const steps = el("ol"), li = (...a) => { const e = el("li"); e.append(...a); steps.appendChild(e); };
  li("게임에서 아이템에 마우스를 올립니다."); li(el("kbd", "", "Alt"), " ", el("kbd", "", "PrtSc"), " 를 누릅니다.");
  const last = el("li"); steps.appendChild(last);
  body.append(steps, el("p", "cap-tip", "모니터가 하나면 Alt+Tab으로 오가고, 둘 이상이면 이 창을 한 번 클릭하면 됩니다. 끌 때까지 반복해서 넣을 수 있습니다."), say);
  box.append(b, body);
  let on = false, auto = false, busy = false, seen = "", left = 0;
  const tell = (t, err) => { say.textContent = t; say.classList.toggle("err", !!err); };
  const mark = img => { const c = document.createElement("canvas"); c.width = 96; c.height = 54; const g = c.getContext("2d"); g.drawImage(img, 0, 0, 96, 54); return `${img.width}x${img.height}:` + g.getImageData(0, 0, 96, 54).data.join(); };
  async function read() {                              // 클립보드에서 그림만 꺼낸다. 글자는 읽지 않는다.
    for (const it of await navigator.clipboard.read()) { const t = it.types.find(t => t.startsWith("image/")); if (t) { const blob = await it.getType(t); return {blob, img: await loadImage(blob)}; } }
    return null;
  }
  async function check() {
    if (!on || !auto || busy || !document.hasFocus()) return;
    busy = true;
    try {
      let got = null;
      for (let i = 0; i < 4; i++) {                    // 캡처가 클립보드에 늦게 들어올 수 있어 잠깐 더 기다린다
        await new Promise(r => setTimeout(r, i ? 350 : 120));
        if (!on || !document.hasFocus()) return;
        got = await read(); if (got && mark(got.img) !== seen) break; got = null;
      }
      if (!got) return void (Date.now() - left < 6e5 && left && tell("새 캡처가 없습니다. 게임에서 Alt+PrtSc를 누르고 돌아와 주세요."));
      seen = mark(got.img);
      if (!cropItem(got.img)) return tell(NO_WINDOW, true);
      tell("캡처를 넣었습니다. 다음 아이템도 같은 방법으로 넣으세요."); onImage(new File([got.blob], "capture.png", {type: got.blob.type}));
    } catch (e) { if (e.name === "NotAllowedError" && document.hasFocus()) manual("클립보드 권한이 꺼져 있습니다. 돌아와서 Ctrl+V를 누르거나, 주소창 왼쪽의 사이트 설정에서 클립보드를 허용해 주세요."); }
    finally { busy = false; }
  }
  function manual(why) { auto = false; last.replaceChildren("이 창으로 돌아와 ", el("kbd", "", "Ctrl"), " ", el("kbd", "", "V"), " 를 누릅니다."); tell(why); }
  function set(v) { on = v; body.hidden = !v; b.textContent = v ? "자동 입력 끄기" : "게임 캡처 자동 입력 켜기"; b.setAttribute("aria-pressed", v); box.classList.toggle("on", v); }
  b.addEventListener("click", async () => {
    if (on) return set(false);
    set(true); auto = true; left = 0; last.replaceChildren("이 창으로 돌아오면 자동으로 입력됩니다."); tell("");
    let lasting = false; try { lasting = !!(await navigator.permissions.query({name: "clipboard-read"})); } catch (e) {}
    if (!lasting || !navigator.clipboard || !navigator.clipboard.read) return manual("이 브라우저는 자동으로 읽기를 지원하지 않습니다. 크롬이나 엣지에서는 붙여넣기 없이 바로 입력됩니다.");
    busy = true; tell("브라우저가 클립보드 권한을 물으면 허용을 눌러 주세요.");
    try { const old = await read(); seen = old ? mark(old.img) : ""; tell("준비됐습니다. 게임으로 가서 캡처해 주세요."); }
    catch (e) { if (e.name === "NotAllowedError") manual("클립보드 권한을 허용하지 않아 자동으로 읽을 수 없습니다. 돌아와서 Ctrl+V를 누르면 똑같이 입력됩니다."); else { seen = ""; tell("준비됐습니다. 게임으로 가서 캡처해 주세요."); } }
    finally { busy = false; }
  });
  addEventListener("blur", () => { left = Date.now(); });
  addEventListener("focus", check);
  addEventListener("keyup", e => { if (e.key === "PrintScreen") { left = Date.now(); check(); } });      // 이 창이 선택된 채로 화면 전체를 캡처한 경우
  addEventListener("paste", e => { const f = on && [...(e.clipboardData ? e.clipboardData.files : [])].find(f => f.type.startsWith("image/")); if (f) loadImage(f).then(i => { seen = mark(i); }, () => {}); }, true);
  return box;
}
if (typeof module !== "undefined") module.exports = {findItemWindows};
