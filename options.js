/* 계산기(calc.html), 뽑기 기록(records.html), 시뮬레이션(simulation.html)이 함께 쓰는 옵션 데이터, 확률 모델, 표시 함수 */
/* ───────── 데이터: [직업, 옵션, 나올 확률(%), 최대치(%), 감소형?]  최소치는 모두 0.1 ───────── */
const RAW = [
 ["광부","곡괭이질 시간 감소",1.1628,4],["광부","정타 +3 확률",1.1628,20],["광부","노다지 확률 증가",1.1628,30],
 ["광부","광석 하나 더 확률",1.1628,2],["광부","주괴 하나 더 확률",1.1628,3],["광부","제련 시간 감소",1.1628,10],
 ["약초꾼","캐는 시간 감소",1.1628,15],["약초꾼","2개짜리 흙더미 확률",1.1628,6],["약초꾼","약초 하나 더 확률",1.1628,2],
 ["약초꾼","산삼 한 뿌리 더 확률",1.1628,13],["약초꾼","귀한 약초 확률",1.1628,6],["약초꾼","산삼 확률 증가",1.1628,15],
 ["나무꾼","한 방 확률",0.99668,7],["나무꾼","피해 +1 확률",0.99668,20],["나무꾼","통나무 끌기 시간 감소",0.99668,7],
 ["나무꾼","나무 하나 더 확률",0.99668,2],["나무꾼","섬유, 고무, 과일 확률",0.99668,9],["나무꾼","고목 확률",0.99668,1],
 ["나무꾼","큰 나무 확률",0.99668,10],
 ["낚시꾼","대물 확률 증가",1.1628,15],["낚시꾼","초대물 확률",1.1628,7],["낚시꾼","좋은 물고기 확률 증가",1.1628,15],
 ["낚시꾼","입질 대기 시간 감소",1.1628,6],["낚시꾼","물고기 한 마리 더 확률",1.1628,2],["낚시꾼","미끼 아낄 확률",1.1628,16],
 ["농사꾼","농사 동작 시간 감소",1.3953,10],["농사꾼","가꾸기 뜰 확률",1.3953,7,true],["농사꾼","작물 하나 더 확률",1.3953,2],
 ["농사꾼","대풍 확률",1.3953,2],["농사꾼","왕호박 씨앗 확률 증가",1.3953,25],
 ["건설","기술 확인 뜰 확률",2.3256,3,true],["건설","시공 시간 감소",2.3256,5],["건설","건설 보수 증가",2.3256,3],
 ["환경미화","봉투 꺼내기, 싣기 시간 감소",1.3953,10],["환경미화","던지기 힘 차는 시간 감소",1.3953,12],
 ["환경미화","환경미화 보수 증가",1.3953,2],["환경미화","재료 확률",1.3953,9],["환경미화","재료 하나 더 확률",1.3953,20],
 ["물류","택배 보수 증가",1.7442,3],["물류","트럭 보수 증가",1.7442,3],["물류","포장 보수 증가",1.7442,3],["물류","물류 보수 증가",1.7442,2],
 ["세차","물통 최대량 증가",0.87209,15],["세차","물 채우는 시간 감소",0.87209,16],["세차","분사 물 사용량 감소",0.87209,10],
 ["세차","닦는 범위 증가",0.87209,2],["세차","깔끔 수당 확률",0.87209,10],["세차","깔끔 수당",0.87209,6],
 ["세차","세차 보수 증가",0.87209,2],["세차","기여 보너스",0.87209,6],
 ["요리 알바","일품 확률",1.7442,2],["요리 알바","일품 하나 더 확률",1.7442,20],["요리 알바","조리 시간 감소",1.7442,2],
 ["요리 알바","요리 알바 보수 증가",1.7442,2],
 ["털이","소음 감소",3.4884,10],["털이","집 안 뒤지기 시간 감소",3.4884,8],["털이","우편함 털이 시간 감소",6.9767,14],
 ["한탕","폐차 수당 증가",3.4884,3],["한탕","폐차 재료 하나 더 확률",3.4884,20],["한탕","드릴 시간 감소",6.9767,8],
 ["생활","기력 회복량 증가",0.77519,8],["생활","달릴 수 있는 시간 증가",0.77519,6],["생활","달리는 속도 증가",0.77519,2]
];
const OPTIONS = {};
RAW.forEach((r, i) => { OPTIONS[r[1]] = {job: r[0], name: r[1], prob: r[2], lo: 0.1, hi: r[3], neg: !!r[4], idx: i}; });
// 도구에만 붙는 옵션. 옷에는 나오지 않아 위 표(옷 확률 계산, 시뮬레이션)에는 넣지 않는다. 값은 항상 2번이다
const TOOL_ONLY = [{job: "광부", name: "바위마다 정타", unit: "번", lo: 1}];
TOOL_ONLY.forEach(t => { OPTIONS[t.name] = {...t, prob: null, hi: null, neg: false, tool: true, idx: RAW.length}; });
const unitOf = name => OPTIONS[name] && OPTIONS[name].unit || "%";
// 화면에 보여 줄 전체 옵션 이름. 도구 전용은 같은 직업의 맨 뒤에 놓는다
const NAMES = [...new Set(RAW.map(r => r[0]))].flatMap(j => [...RAW.filter(r => r[0] === j).map(r => r[1]), ...TOOL_ONLY.filter(t => t.job === j).map(t => t.name)]);

/* ───────── 부위와 도구 ───────── */
// 위 표의 최대치는 옷 기준이다. 도구의 공식 최대치는 아래 TOOL_ODDS 에 있지만, 표에 없는 도구가 나올 수도 있어 판매글 수치는 100%까지 받는다.
const CLOTHES = ["머리", "상의", "하의", "신발"], TOOLS = ["곡괭이", "삽", "낚시대", "도끼"], OTHER = "기타", PARTS = [...CLOTHES, ...TOOLS, OTHER];      // 기타: 옵션 없는 아이템 (거래 게시판에서만 씀)
const isTool = part => TOOLS.includes(part), maxOf = (name, part) => isTool(part) || OPTIONS[name].tool ? 100 : OPTIONS[name].hi;
const PART_WORDS = [["머리", /모자|뿔|비니|헬멧|머리띠|가발|베레|캡(?![가-힣])|햇(?![가-힣])|두건/g], ["신발", /부츠|슈즈|스니커즈|신발|운동화|런닝화|워커|구두|샌들|슬리퍼|로퍼|힐(?![가-힣])/g],
  ["하의", /하의|바지|슬림핏|팬츠|청바지|치마|스커트|레깅스|반바지|진(?![가-힣])/g], ["상의", /상의|셔츠|후드|코트|자켓|재킷|점퍼|패딩|니트|스웨터|조끼|가디건|블라우스|드레스|원피스|맨투맨|티(?![가-힣])/g],
  ["곡괭이", /곡괭이/g], ["낚시대", /낚[시싯]대/g], ["도끼", /도끼/g], ["삽", /삽(?![가-힣])/g]];
// 아이템 이름으로 부위 짐작. "정장 바지"처럼 종류는 이름 끝에 오므로 가장 뒤에 나온 낱말을 따른다
function guessPart(name) {
  let best = null, at = -1;
  for (const [part, re] of PART_WORDS) for (const m of (name || "").matchAll(re)) if (m.index > at) { at = m.index; best = part; }
  return best;
}

/* ───────── 공용 계산 ───────── */
function quality(name, value) {
  const o = OPTIONS[name];
  if (!o || o.tool || value == null || isNaN(value)) return null;
  return (Math.abs(value) - o.lo) / (o.hi - o.lo);
}
// 상위 절반(셋째, 넷째 범위)에서 나온 수치인지
const isHigh = (name, v) => Math.abs(v) > OPTIONS[name].hi / 2 + 1e-9;

// ── 공식 확률표 (https://bongnudo.com/wiki/probability) ──
// 어떤 옵션이 나올지 먼저 정해지고, 그다음 네 범위 가운데 하나가 정해지며, 같은 범위 안의 값은 0.1 단위로 모두 같은 확률이다.
// 네 범위는 최대치를 넷으로 나눈 것(0.1 단위 반올림)이고, 범위별 확률은 옵션에 따라 아래 두 가지 중 하나다.
const OFFICIAL = {url: "https://bongnudo.com/wiki/probability", date: "2026년 12월 16일"};
const WIDE = [0.40, 0.35, 0.18, 0.07], NARROW = [0.485, 0.485, 0.015, 0.015], BAND_NAMES = ["첫째 범위", "둘째 범위", "셋째 범위", "넷째 범위"];
const WIDE_OPTIONS = new Set(["곡괭이질 시간 감소", "피해 +1 확률", "미끼 아낄 확률", "농사 동작 시간 감소", "가꾸기 뜰 확률", "기술 확인 뜰 확률", "시공 시간 감소",
  "봉투 꺼내기, 싣기 시간 감소", "던지기 힘 차는 시간 감소", "물통 최대량 증가", "물 채우는 시간 감소", "분사 물 사용량 감소", "닦는 범위 증가", "조리 시간 감소",
  "소음 감소", "집 안 뒤지기 시간 감소", "우편함 털이 시간 감소", "드릴 시간 감소", "기력 회복량 증가"]);
// 2026 크리스마스 도구: 옵션 → [나올 확률(%), 최대치]. 범위별 확률은 모두 NARROW
const TOOL_ODDS = {
  "곡괭이": {"광석 하나 더 확률": [45, 5], "노다지 확률 증가": [45, 60], "바위마다 정타": [10, 2]},
  "삽": {"약초 하나 더 확률": [25, 5], "캐는 시간 감소": [25, 30], "산삼 확률 증가": [25, 30], "산삼 한 뿌리 더 확률": [25, 35]},
  "낚시대": {"물고기 한 마리 더 확률": [25, 5], "입질 대기 시간 감소": [25, 10], "대물 확률 증가": [25, 25], "초대물 확률": [25, 50]},
  "도끼": {"나무 하나 더 확률": [30, 5], "한 방 확률": [30, 10], "고목 확률": [30, 2], "피해 +1 확률": [10, 80]},
};
// 부위에 맞는 공식 값 {prob, lo, hi, w}. 표에 없는 조합이면 null
function specOf(name, part) {
  const o = OPTIONS[name];
  if (!o) return null;
  if (isTool(part)) { const t = TOOL_ODDS[part][name]; return t ? {prob: t[0], lo: o.lo, hi: t[1], neg: o.neg, w: o.tool ? null : NARROW} : null; }
  return o.tool ? null : {prob: o.prob, lo: o.lo, hi: o.hi, neg: o.neg, w: WIDE_OPTIONS.has(name) ? WIDE : NARROW};
}
// 네 범위: from ~ to 는 0.1 단위 개수(0.1% → 1), p 는 그 범위가 나올 확률
function bandsOf(name, part) {
  const s = specOf(name, part);
  if (!s || !s.w) return [];
  let from = 1;
  return s.w.map((p, i) => { const to = Math.round(s.hi * 10 * (i + 1) / 4 + 1e-9), b = {from, to, p}; from = to + 1; return b; });
}
const bandIndex = (name, value, part) => { const k = Math.round(Math.abs(value) * 10); return Math.max(bandsOf(name, part).findIndex(b => k <= b.to), 0); };
// 이 수치 이상이 나올 확률
function pValueAtLeast(name, value, part) {
  const bs = bandsOf(name, part), k = Math.min(Math.max(Math.round(Math.abs(value) * 10), 1), bs[3].to);
  let p = 0, band = 0;
  bs.forEach((b, i) => { if (k <= b.to) p += b.p * (b.to - Math.max(k, b.from) + 1) / (b.to - b.from + 1); if (k >= b.from) band = i; });
  return {p: Math.min(p, 1), band, high: band > 1};
}
// 옵션 하나의 값을 공식 확률대로 뽑는다
function rollValue(name) {
  const bs = bandsOf(name); let u = Math.random(), i = 0;
  while (i < 3 && u >= bs[i].p) u -= bs[i++].p;
  return (bs[i].from + Math.floor(Math.random() * (bs[i].to - bs[i].from + 1))) / 10;
}

// ── 통계 자료 (직접 뽑은 기록) ── 계산에는 쓰지 않고, 공식 확률과 맞는지 견주어 보는 데만 쓴다.
const cleanRecords = records => (records || []).filter(r => OPTIONS[r.o] && !OPTIONS[r.o].tool && typeof r.v === "number" && typeof r.q === "number");
// 그래프용: 품질 1% 단위 실제 기록(raw)과, 그 옵션들이 공식 확률대로 나왔을 때의 비율(d)
function buildModel(records) {
  const rs = cleanRecords(records), n = rs.length, raw = Array(100).fill(0), w = [0, 0, 0, 0];
  if (!n) return null;
  rs.forEach(r => { raw[Math.min(Math.max(Math.floor(r.q * 100 + 1e-6), 0), 99)]++; specOf(r.o).w.forEach((p, i) => { w[i] += p / n; }); });
  const d = raw.map((_, i) => w[Math.floor(i / 25)] / 25), tail = Array(101).fill(0);
  for (let i = 99; i >= 0; i--) tail[i] = tail[i + 1] + d[i];
  return {n, raw, d, tail, w, cut: 50};
}
// 범위별 확률이 같은 옵션끼리 묶어 공식 확률과 기록을 나란히 센다
function compareStats(records) {
  const rs = cleanRecords(records);
  return [["높은 수치가 비교적 잘 나오는 옵션", WIDE], ["높은 수치가 드문 옵션", NARROW]].map(([title, w]) => {
    const mine = rs.filter(r => specOf(r.o).w === w), cnt = [0, 0, 0, 0];
    mine.forEach(r => cnt[bandIndex(r.o, r.v)]++);
    return {title, w, cnt, n: mine.length, kinds: RAW.filter(r => specOf(r[1]).w === w).length};
  });
}

/* ───────── 표시 형식 ───────── */
const num = v => (+v.toFixed(2)).toString();
const pct = (p, d) => (p * 100).toFixed(d == null ? (p < 0.001 ? 3 : p < 0.01 ? 2 : 1) : d) + "%";
// 옵션의 수치 범위 글자: "0.1 ~ 8%", 감소형은 "−0.1 ~ −7%"
const rangeText = o => o.tool ? "도구 전용, 항상 2번" : (o.neg ? "−" : "") + o.lo + " ~ " + (o.neg ? "−" : "") + o.hi + "%";
function money(man) {              // 만원 단위
  man = Math.round(man);
  if (man >= 10000) { const e = Math.floor(man / 10000), r = Math.round((man % 10000) / 100) * 100;
    return e + "억" + (r ? " " + r.toLocaleString("ko-KR") + "만" : "") + "원"; }
  return man.toLocaleString("ko-KR") + "만원";
}
// "1억 6,600만원", "831회", "3.5%" → 숫자는 <b>, 단위는 <small> 로 나눠 넣는다.
function numUnit(el, text) {
  String(text).split(/([\d.,]+)/).forEach((part, i) => {
    if (!part) return;
    const e = document.createElement(i % 2 ? "b" : "small"); e.textContent = part; el.appendChild(e);
  });
  el.classList.add("nu");
  return el;
}

const pctShort = p => +(p * 100).toFixed(1) + "%";      // 40%, 48.5%
const bandText = (b, neg) => `${neg ? "−" : ""}${num(b.from / 10)} ~ ${num(b.to / 10)}%`;

/* ───────── 네 범위 게이지 (계산 결과 카드와 기록 표가 함께 씀) ───────── */
// 네 칸의 길이는 그 범위가 나올 확률에 맞춘다. 1.5% 칸은 너무 가늘어 안 보이므로 3%까지만 넓힌다(정확한 값은 아래 글자로 적는다).
// 앞의 둘 = 하위 절반(민트), 뒤의 둘 = 상위 절반(호박). 표시는 칸 안에서 수치의 위치를 따른다.
const zoneCuts = bs => { const w = bs.map(b => Math.max(b.p, 0.03)), sum = w.reduce((a, b) => a + b), cut = [0]; w.forEach(x => cut.push(cut[cut.length - 1] + x / sum * 100)); return cut; };
function gaugeEl(name, value, mini) {
  const o = OPTIONS[name], mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const q = Math.min(Math.max(quality(name, value), 0), 1), bs = bandsOf(name), at = bandIndex(name, value), high = at > 1;
  const cut = zoneCuts(bs), v = o.lo + q * (o.hi - o.lo), a = at ? bs[at - 1].to / 10 : o.lo, z = bs[at].to / 10;
  const pos = cut[at] + (z > a ? Math.min(Math.max((v - a) / (z - a), 0), 1) : 1) * (cut[at + 1] - cut[at]);
  const g = mk("div", "gauge" + (mini ? " mini" : "") + (high ? " hi" : " lo"));
  g.setAttribute("role", "img");
  g.setAttribute("aria-label", `품질 ${(q * 100).toFixed(1)}%, ${BAND_NAMES[at]} ${bandText(bs[at], o.neg)}, 이 범위가 나올 확률 ${pctShort(bs[at].p)}`);
  const track = mk("div", "g-track"), bands = mk("div", "g-bands");
  bs.forEach((b, i) => {
    const l = cut[i], r = cut[i + 1], side = i > 1 ? "hi" : "lo", gap = i < 3 ? 2 : 0;
    const z = mk("i", "g-zone " + side); z.style.left = l + "%"; z.style.width = `calc(${r - l}% - ${gap}px)`; track.appendChild(z);
    if (pos > l || i === 0) { const f = mk("i", "g-fill " + side), full = pos >= r - 1e-6; f.style.left = l + "%"; f.style.width = full ? `calc(${r - l}% - ${gap}px)` : pos - l + "%"; track.appendChild(f); }
    const t = mk("div", side), box = mk("p", i === at ? "on" : ""); box.append(mk("span", "", bandText(b, o.neg)), mk("b", "", pctShort(b.p)));
    t.style.setProperty("--w", r - l + "%"); t.appendChild(box); bands.appendChild(t);
  });
  if (mini) { g.appendChild(track); return g; }
  const mark = mk("b", "g-mark"); mark.style.left = pos + "%"; track.appendChild(mark);
  // 뒤의 두 칸은 글자보다 짧을 수 있어, 글자를 오른쪽에 모으고 칸과 선으로 잇는다
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), lines = [2, 3].map(() => svg.appendChild(document.createElementNS(NS, "path")));
  svg.setAttribute("class", "g-link"); svg.setAttribute("aria-hidden", "true");
  const link = () => {
    const w = g.clientWidth; if (!w) return;
    const left = g.getBoundingClientRect().left;
    lines.forEach((p, n) => { const b = bands.children[n + 2].firstChild.getBoundingClientRect(), l = cut[n + 2] / 100 * w + 5, r = cut[n + 3] / 100 * w - 5, from = l > r ? (l + r) / 2 : Math.min(Math.max((b.left + b.right) / 2 - left, l), r), to = Math.min(Math.max(from, b.left - left + 8), b.right - left - 8);
      p.setAttribute("d", `M${from} 1V5L${to} 11V15`); });
  };
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(link).observe(g);
  g.append(track, svg, bands);
  return g;
}

/* ───────── 공식 확률과 뽑기 기록 비교 (계산기와 확률·통계 페이지가 함께 씀) ───────── */
function compareEl(records) {
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const box = mk("div", "cmp"), H = 120;
  compareStats(records).forEach(c => {
    const sec = mk("div", "cmp-half"), plot = mk("div", "cmp-plot"), top = Math.max(...c.w, ...c.cnt.map(x => c.n ? x / c.n : 0));
    sec.append(mk("h3", "", c.title), mk("p", "", `옵션 ${c.kinds}종, 기록 ${c.n}회. 상위 절반이 나올 공식 확률은 ${pctShort(c.w[2] + c.w[3])}입니다.`));
    c.w.forEach((p, i) => {
      const real = c.n ? c.cnt[i] / c.n : 0, col = mk("div", "cmp-col" + (i > 1 ? " hi" : "")), bars = mk("div", "cmp-bars");
      [["off", p], ["rec", real]].forEach(([k, v]) => { const b = mk("i", k); b.style.height = v / top * H + "px"; bars.appendChild(b); });
      const a = mk("div", "", "공식 "), r = mk("div", "", "기록 "); a.appendChild(numUnit(mk("span"), pctShort(p))); r.appendChild(numUnit(mk("span"), pctShort(real)));
      col.append(bars, mk("strong", "", BAND_NAMES[i]), a, r, mk("small", "", `${c.cnt[i]}회`)); plot.appendChild(col);
    });
    sec.appendChild(plot); box.appendChild(sec);
  });
  const key = mk("p", "cmp-key"), k1 = mk("span"), k2 = mk("span"); k1.append(mk("i", "off"), "공식 확률"); k2.append(mk("i", "rec"), "직접 뽑은 기록"); key.append(k1, k2);
  const wrap = mk("div"); wrap.append(box, key); return wrap;
}
if (typeof module !== "undefined") module.exports = {RAW, OPTIONS, NAMES, PARTS, OTHER, isTool, maxOf, unitOf, quality};      // 거래 게시판 서버(worker)가 같은 표를 씀
