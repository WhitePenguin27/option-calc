/* 아이템 정보 창 캡처에서 옵션과 수치 읽기. 계산기(calc.html)와 거래 게시판(trade.html)이 함께 씀. options.js 다음에 불러온다. */
/* ───────── 글자 인식 결과 해석 ───────── */
const PCT = /([+\-–−]?)\s*(\d+(?:[.,]\d+)?)\s*%/g;
const norm = s => s.replace(/[^0-9A-Za-z가-힣]/g, "");
const NORM_NAMES = NAMES.map(n => [n, norm(n)]);
function lcs(a, b) {
  let prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = [0];
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return prev[b.length];
}
function matchOption(line) {
  const t = norm(line.replace(PCT, ""));
  if (t.length < 3) return [null, 0];
  let best = null, score = 0;
  for (const [name, nn] of NORM_NAMES) {
    let s = 2 * lcs(t, nn) / (t.length + nn.length);
    if (t.includes(nn)) s = Math.max(s, 0.9 + 0.1 * nn.length / t.length);
    if (s > score) { best = name; score = s; }
  }
  return [best, score];
}
function parseLines(lines) {
  lines = lines.map(l => l.trim()).filter(Boolean);
  const cands = lines.concat(lines.slice(0, -1).map((l, i) => l + " " + lines[i + 1]));
  let best = null, score = 0, bi = -1;
  cands.forEach((ln, i) => { const [n, s] = matchOption(ln); if (s > score + 1e-9) { best = n; score = s; bi = i; } });
  if (score < 0.62) best = null;
  let value = null;
  const order = (bi >= 0 ? [cands[bi]] : []).concat(lines.slice().reverse());
  for (const ln of order) {
    const m = [...ln.matchAll(PCT)];
    if (m.length) { value = parseFloat(m[m.length - 1][2].replace(",", ".")); break; }
  }
  if (value != null && best) value = fixValue(best, value);
  return {option: best, value};
}

// 범위를 벗어난 수치 보정: "+9%"의 +를 숫자로 읽거나(99, 49) 소수점을 놓친(67) 경우
function fixValue(name, v) {
  if (OPTIONS[name].tool) return Math.abs(v);
  const o = OPTIONS[name], ok = x => x >= o.lo - 1e-9 && x <= o.hi + 1e-9;
  v = Math.abs(v);
  if (!ok(v)) {
    const plus = !o.neg && (/확률$/.test(name) || name === "깔끔 수당" || name === "기여 보너스");
    const cands = [];
    let t = String(v);
    if (plus || o.neg) while (t.length > 1 && t[1] !== ".") { t = t.slice(1); cands.push(parseFloat(t)); }
    cands.push(v / 10, v / 100);
    const f = cands.find(x => !isNaN(x) && ok(x));
    if (f != null) v = +f.toFixed(2);
  }
  return o.neg ? -v : v;
}

/* ───────── 캡처 읽기 (Tesseract.js, 브라우저 안에서만 처리) ───────── */
let workerP = null;
function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("load")); document.head.appendChild(s); }); }
function getWorker() {
  if (!workerP) workerP = (async () => {
    if (!window.Tesseract) await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");
    const w = await Tesseract.createWorker("kor");
    await w.setParameters({tessedit_pageseg_mode: "6"});
    return w;
  })().catch(e => { workerP = null; throw e; });
  return workerP;
}
function loadImage(file) { return new Promise((ok, no) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); ok(im); }; im.onerror = no; im.src = u; }); }
function variant(img, mode) {          // 인식률을 높이려고 크기를 키우고, 밝기를 뒤집거나 옵션 줄 부근만 잘라 다시 읽음
  const big = Math.max(img.width, img.height), k = Math.min(mode === "rgb" ? 2 : 3, 3200 / big);
  const sy = mode === "band" ? img.height * 0.45 : 0, sh = mode === "band" ? img.height * 0.4 : img.height;
  const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(sh * k);
  const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
  if (mode !== "rgb") g.filter = "grayscale(1) invert(1) contrast(1.6)";
  g.drawImage(img, 0, sy, img.width, sh, 0, 0, c.width, c.height);
  return c;
}
function thumbOf(img) { const k = Math.min(1, 320 / img.width), c = document.createElement("canvas"); c.width = img.width * k; c.height = img.height * k; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.85); }

// 옷 이름은 "의류" 줄 바로 위에 있다. 아이템 그림이 섞여 틀릴 수 있어 짐작으로만 쓴다.
function guessName(lines) {
  const at = lines.findIndex(l => /의[류큐]/.test(l)), cands = at > 0 ? lines.slice(0, at).reverse() : lines.slice(0, 2);
  for (const l of cands) {
    if (/연성|착용|%/.test(l)) continue;
    const words = l.replace(/[^0-9A-Za-z가-힣 ]/g, " ").trim().split(/\s+/).filter(w => /[가-힣]{2}|^\d+$/.test(w));
    if (words.some(w => /[가-힣]/.test(w))) return words.join(" ").slice(0, 40);
  }
  return "";
}
// 이름 옆 성별 표시의 색: 하늘색이면 남, 분홍색이면 여
function guessGender(img) {
  const c = document.createElement("canvas"), w = c.width = Math.round(img.width * .66), h = c.height = Math.round(img.height * .32), g = c.getContext("2d");
  g.drawImage(img, 0, 0, w, h, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data; let m = 0, f = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 2] > 170 && d[i + 2] - d[i] > 70 && d[i + 1] > 110) m++;
    else if (d[i] > 190 && d[i] - d[i + 1] > 70 && d[i + 2] - d[i + 1] > 20) f++;
  }
  return Math.max(m, f) < 12 ? null : m >= f ? "m" : "f";
}
// 읽은 수치를 그대로 믿어도 되는지. "1%"의 %가 "9%"로 읽히는 일이 잦아(1% → 19%), 9로 끝나는 정수와 범위에 맞춰 고친 값은 의심한다.
function sureValue(lines, v) {
  const seen = lines.flatMap(l => [...l.matchAll(PCT)].map(m => m[2].replace(",", ".")));
  return seen.some(t => parseFloat(t) === Math.abs(v) && !/^\d+9$/.test(t));
}
/* 창의 위치를 알면 옵션 이름, 수치, 옷 이름을 따로 잘라 한 줄씩 읽는다. 창 전체를 읽는 것보다 훨씬 정확하다.
   창 찾기는 autocapture.js 의 findItemWindows. 못 찾으면 null 을 돌려주고 readCapture 가 전체를 읽는다. */
async function readParts(img) {
  if (typeof findItemWindows === "undefined") return null;
  const W = img.width, H = img.height, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d", {willReadFrequently: true}); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, W, H).data, f = findItemWindows(d, W, H)[0]; if (!f) return null;
  const n = f.n, px = (x, y) => (y * W + x) * 4, mint = i => d[i + 1] > 85 && d[i + 1] - d[i] > 38 && d[i + 1] - d[i + 2] > 8;
  // 잘라서 글자 높이가 약 60픽셀이 되게 키우고 흰 바탕 검은 글자로
  const cut = (x, y, w, h, filter, size = 110) => {
    const k = Math.max(1, size / n), m = 24, o = document.createElement("canvas"), q = o.getContext("2d"); o.width = Math.round(w * k) + m * 2; o.height = Math.round(h * k) + m * 2;
    q.fillStyle = "#fff"; q.fillRect(0, 0, o.width, o.height); q.imageSmoothingQuality = "high"; q.filter = filter; q.drawImage(c, x, y, w, h, m, m, w * k, h * k); return o;
  };
  const INV = "grayscale(1) invert(1) contrast(1.8) brightness(1.15)";
  // 수치: 옵션 줄 오른쪽의 민트색 글자. 세로로 빈 칸마다 나눠 앞의 + 와 뒤의 % 를 뗀다
  const y0 = f.top + 2, y1 = f.top + n - 2, segs = [];
  for (let x = Math.round(f.bx + f.plate * .45), s = null; x < Math.min(W, f.bx + f.plate + 1); x++) {
    let a = null, b = null; for (let y = y0; y < y1; y++) if (mint(px(x, y))) { a ??= y; b = y; }
    if (a != null) { if (!s) segs.push(s = {x, r: x, a, b}); else { s.r = x; s.a = Math.min(s.a, a); s.b = Math.max(s.b, b); } } else s = null;
  }
  for (let i = segs.length - 1; i > 0; i--) if (segs[i].x - segs[i - 1].r > n * .3) { segs.splice(0, i); break; }      // 옵션 이름 글자의 색 번짐은 떨어져 있다
  if (segs.length < 2) return null;
  const x0 = segs[0].x, tall = Math.max(...segs.map(s => s.b - s.a + 1)), pct = segs.pop();
  if (pct.r - pct.x < tall * .7) return null;                       // 마지막이 % 나 "번" 이 아니면(글자가 붙었거나 잘렸으면) 믿지 않는다
  if (segs.length > 1 && segs[0].b - segs[0].a + 1 < tall * .8 && segs[0].r - segs[0].x > tall * .3) segs.shift();
  const w = await getWorker(), line = async (cv, only, mode = "7") => {
    await w.setParameters({tessedit_pageseg_mode: mode, tessedit_char_whitelist: only || ""});
    try { return (await w.recognize(cv)).data.text.trim(); } finally { await w.setParameters({tessedit_pageseg_mode: "6", tessedit_char_whitelist: ""}); }
  };
  const vx = segs[0].x - 1, vw = segs[segs.length - 1].r - vx + 2, dot = segs.findIndex(s => s.b - s.a + 1 < tall * .4);
  // 소수점 자리와 숫자 개수는 모양으로 안다. 읽은 것과 다르면 크기를 바꿔 다시 읽고, 끝내 다르면 비워 둔다
  const digits = segs.length - (dot >= 0 ? 1 : 0); let value = null;
  for (const [size, mode] of [[110, "7"], [70, "7"], [80, "8"], [160, "8"], [60, "10"]]) {
    const raw = await line(cut(vx, y0, vw, y1 - y0, INV, size), "0123456789.", mode), t = raw.replace(/[^0-9]/g, "");
    if (t.length !== digits) continue;
    if (dot < 0 && digits > 1) { if (/^\d+\.\d$/.test(raw)) { value = parseFloat(raw); break; } continue; }      // "7." 처럼 붙어 있으면 점까지 읽혀야 믿는다
    value = parseFloat(dot > 0 ? t.slice(0, dot) + "." + t.slice(dot) : t); break;
  }
  const ox = f.bx + Math.round(n * .15), [option, score] = matchOption(await line(cut(ox, y0, x0 - ox - 2, y1 - y0, INV)));
  // 옷 이름: 창 맨 윗줄. 바로 뒤에 성별 표시(하늘색/분홍색)가 있다
  let name = "", gender = null;
  if (f.head != null) {
    const l = Math.round(f.left + n * .3), wide = f.right - f.left;
    const white = i => { const hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]); return lo > 165 && hi - lo < 45; };
    // 이름은 위에서 첫 번째 흰 글자 줄. "2026 크리스마스"처럼 작은 색 글자가 그 위에 한 줄 더 있기도 하다
    let a = null, b = null;
    for (let y = Math.round(f.head + n * .3), gap = 0; y < f.head + n * 2 && y < H; y++) {
      let m = 0; for (let x = l; x < f.left + wide * .55; x++) if (white(px(x, y))) m++;
      if (m >= 2) { a ??= y; b = y; gap = 0; } else if (a != null && ++gap > n * .1) { if (b - a >= n * .22) break; a = b = null; gap = 0; }
    }
    if (a == null) { a = Math.round(f.head + n * .55); b = Math.round(f.head + n * 1.05); }
    const over = a - f.head > n * .7, y0 = Math.max(0, a - Math.round(n * .15)), y1 = Math.min(H, b + Math.round(n * .2));
    const col = {m: [], f: []};
    for (let x = l; x < f.left + wide * .74; x++) for (let y = y0; y < y1; y++) { const i = px(x, y); if (d[i + 2] > 150 && d[i + 2] - d[i] > 70 && d[i + 1] > 100) col.m.push(x); else if (d[i] > 190 && d[i] - d[i + 1] > 70 && d[i + 2] - d[i + 1] > 20) col.f.push(x); }
    gender = col.m.length >= 8 ? "m" : col.f.length >= 8 ? "f" : null;
    // 글자가 끝나는 곳: 넓은 빈칸이 나오면 그 뒤는 아이템 그림이다
    const lineEnd = (p, q, hit) => { let e = l; for (let x = l; x < f.left + wide * .66 && x - e < n * .6; x++) for (let y = p; y <= q; y++) if (hit(px(x, y))) { e = x; break; } return e + 3; };
    const clean = t => t.replace(/[^0-9A-Za-z가-힣 ]/g, " ").replace(/\s+/g, " ").trim();
    const e = gender ? Math.min(...col[gender]) - 2 : lineEnd(a, b, white);
    if (e - l > n * .3) name = clean(await line(cut(l, y0, e - l, y1 - y0, INV)));
    if (over && name) {
      const p = Math.round(f.head + n * .25), q = a - Math.round(n * .08), tint = i => Math.max(d[i], d[i + 1], d[i + 2]) > 150, z = lineEnd(p, q, tint), SOFT = "grayscale(1) invert(1) contrast(2.2) brightness(1.25)";
      if (z - l > n) {
        let t = clean(await line(cut(l, p, z - l, q - p, SOFT)));
        if (/^\d{4} /.test(t)) {                      // 연도는 6을 4로 읽는 일이 있어 숫자만 따로 한 번 더 읽는다
          let p2 = p; while (p2 < q) { let m = 0; for (let x = l; x < z; x++) if (tint(px(x, p2))) m++; if (m >= n * .3) break; p2++; }      // 왼쪽 위 모서리 빗금을 건너뛴다
          let s = null, e = l; for (let x = l, gap = 0; x < z; x++) { let hit = false; for (let y = p2; y <= q && !hit; y++) hit = tint(px(x, y)); if (hit) { s ??= x; e = x; gap = 0; } else if (s != null && ++gap >= Math.max(3, n * .1)) break; }
          const top = Math.max(0, p2 - 2), x1 = Math.max(0, (s ?? l) - 2), yr = await line(cut(x1, top, e - x1 + 3, q - top, INV), "0123456789"); if (/^20\d\d$/.test(yr)) t = yr + t.slice(4);
        }
        if (/[가-힣]{2}/.test(t)) name = t + " " + name;
      }
    }
    name = name.replace(/곡.이(?![가-힣])/, "곡괭이").slice(0, 40);      // "괭"은 자주 틀리는 글자
  }
  return {option: score >= .62 ? option : null, value, name, gender};
}
// 결과의 unsure: 수치를 사람이 한 번 더 봐야 함
async function readCapture(img) {
  const w = await getWorker(), out = {option: null, value: null, name: "", part: null, gender: guessGender(img), unsure: true};
  const p = await readParts(img).catch(() => null);
  if (p) {
    out.option = p.option; out.name = p.name; out.part = guessPart(p.name); out.gender = p.gender || out.gender;
    if (p.option && p.value != null) { const o = OPTIONS[p.option]; if (p.value >= o.lo - 1e-9 && p.value <= maxOf(p.option, out.part) + 1e-9) { out.value = o.neg ? -p.value : p.value; out.unsure = false; return out; }
      // 옷의 최대치를 넘으면 이름을 못 읽은 도구일 수 있다. 옷 범위에 맞춰 고치지 않고 읽은 그대로 둔다
      if (!out.part && !o.tool && p.value > o.hi && p.value <= 100) { out.value = o.neg ? -p.value : p.value; return out; } }
  }
  for (const mode of ["rgb", "inv", "band"]) {
    const lines = (await w.recognize(variant(img, mode))).data.text.split("\n").map(l => l.trim()).filter(Boolean), r = parseLines(lines);
    out.option = out.option || r.option;
    if (r.value != null && out.unsure) { const sure = sureValue(lines, r.value); if (sure || out.value == null) { out.value = r.value; out.unsure = !sure; } }
    if (!out.name && mode !== "band") out.name = guessName(lines);
    if (out.option && !out.unsure) break;
  }
  out.part = guessPart(out.name);
  if (isTool(out.part) || out.option && OPTIONS[out.option].tool) { out.unsure = true; return out; }            // 도구는 범위를 몰라 수치를 고치지 않고 확인만 부탁한다
  if (out.option && out.value != null) { const v = fixValue(out.option, out.value); if (Math.abs(v) !== Math.abs(out.value)) out.unsure = true; out.value = v;
    const o = OPTIONS[out.option], m = Math.abs(v); if (m < o.lo - 1e-9 || m > o.hi + 1e-9) { out.value = null; out.unsure = true; } }      // 나올 수 없는 수치는 비워 두고 직접 적게 한다
  return out;
}
