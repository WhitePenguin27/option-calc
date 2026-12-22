/* 아이템 정보 창 캡처에서 옵션과 수치 읽기. 계산기(index.html)와 거래 게시판(trade.html)이 함께 씀. options.js 다음에 불러온다. */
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
// 결과의 unsure: 수치를 사람이 한 번 더 봐야 함
async function readCapture(img) {
  const w = await getWorker(), out = {option: null, value: null, name: "", gender: guessGender(img), unsure: true};
  for (const mode of ["rgb", "inv", "band"]) {
    const lines = (await w.recognize(variant(img, mode))).data.text.split("\n").map(l => l.trim()).filter(Boolean), r = parseLines(lines);
    out.option = out.option || r.option;
    if (r.value != null && out.unsure) { const sure = sureValue(lines, r.value); if (sure || out.value == null) { out.value = r.value; out.unsure = !sure; } }
    if (!out.name && mode !== "band") out.name = guessName(lines);
    if (out.option && !out.unsure) break;
  }
  if (out.option && out.value != null) { const v = fixValue(out.option, out.value); if (Math.abs(v) !== Math.abs(out.value)) out.unsure = true; out.value = v; }
  return out;
}
