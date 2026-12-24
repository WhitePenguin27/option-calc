/* 디스코드 연동. 연동하는 사람을 디스코드 서버에 참가시키지 않는다.
   대신 앱을 그 사람의 계정에 추가하고(integration_type=1) 봇이 DM을 보낸다.
   DM이 막히면 dm_ok=0 으로 남기고, 구매 요청은 글 관리에서 볼 수 있다. */
import calc from "../../options.js";
const base = env => env.DISCORD_BASE || "https://discord.com";      // DISCORD_BASE 는 test.mjs 의 가짜 디스코드용
const UA = {"user-agent": "DiscordBot (https://discord.com, 1.0)"};
export const ready = env => !!(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET && env.DISCORD_BOT_TOKEN);
const redirect = origin => origin + "/api/auth/callback";

// identifyOnly: 관리자 로그인은 누구인지만 확인하고 앱을 추가하지 않는다
export function authorizeUrl(env, origin, state, identifyOnly) {
  const q = new URLSearchParams({client_id: env.DISCORD_CLIENT_ID, response_type: "code", redirect_uri: redirect(origin), state,
    scope: identifyOnly ? "identify" : "identify applications.commands"});
  if (!identifyOnly) q.set("integration_type", "1");
  return `${base(env)}/oauth2/authorize?${q}`;
}
async function api(env, method, path, auth, data) {
  const call = () => fetch(`${base(env)}/api/v10${path}`, {method, signal: AbortSignal.timeout(8000),
    headers: {...UA, authorization: auth, ...(data && {"content-type": "application/json"})}, body: data && JSON.stringify(data)});
  let r = await call();
  if (r.status === 429) {
    const wait = (await r.json().catch(() => ({}))).retry_after;
    if (wait <= 3) { await new Promise(ok => setTimeout(ok, wait * 1000 + 100)); r = await call(); }
  }
  if (!r.ok) throw new Error(`discord ${method} ${path.replace(/\d{5,}/g, "…")} ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 ? null : r.json();
}
export async function login(env, origin, code) {
  try {
    const r = await fetch(`${base(env)}/api/v10/oauth2/token`, {method: "POST", headers: UA, signal: AbortSignal.timeout(8000), body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: "authorization_code", code, redirect_uri: redirect(origin)})});
    if (!r.ok) throw new Error("discord token " + r.status);
    const {access_token} = await r.json(), me = await api(env, "GET", "/users/@me", "Bearer " + access_token);
    return {id: me.id, name: me.global_name || me.username};
  } catch (e) { console.error(e.message); return null; }
}
export async function dm(env, userId, message) {
  if (!ready(env)) return false;
  try {
    const ch = await api(env, "POST", "/users/@me/channels", "Bot " + env.DISCORD_BOT_TOKEN, {recipient_id: userId});
    await api(env, "POST", `/channels/${ch.id}/messages`, "Bot " + env.DISCORD_BOT_TOKEN, {...message, allowed_mentions: {parse: []}});
    return true;
  } catch (e) { console.error(e.message); return false; }
}
const esc = s => s.replace(/[\\*_~`|>#\[\]()<:@-]/g, "\\$&");
export function requestMessage(env, item, r, set, kind) {            // set: 세트 판매글이면 세트의 모든 아이템
  const won = p => p < 1 ? Math.round(p * 1e4).toLocaleString("ko-KR") + "원" : p.toLocaleString("ko-KR", {maximumFractionDigits: 4}) + "만원";
  const price = !item.price ? "가격 협의" : (item.part === calc.OTHER && !set ? `${item.unit || "개"}당 ` : "") + won(item.price);
  const cloth = [item.part, item.name, {m: "남", f: "여"}[item.gender]].filter(Boolean).join(", ");
  const other = i => i.part === calc.OTHER, count = i => `${esc(i.name)} ${i.value.toLocaleString("ko-KR")}${i.unit || "개"}`;
  const one = i => other(i) ? count(i) : `${i.option} ${i.value}${calc.unitOf(i.option)}`;
  const label = set && `${kind ? kind + " " : ""}세트 ${set.length}개`;
  if (set) return {content: `구매 요청이 왔습니다: ${label}`, embeds: [{
    title: `${label} (${calc.PARTS.filter(p => set.some(i => i.part === p)).join(", ")})`, url: `${env.SITE_URL}trade.html?item=${item.id}`, description: esc(r.message), color: 0x5fd6a4,
    fields: [{name: "닉네임", value: esc(r.nick), inline: true}, {name: "전화번호", value: r.phone, inline: true}, {name: "세트 가격", value: price, inline: true},
      {name: "세트 구성", value: set.map(i => `${i.part}: ${one(i)}`).join("\n").slice(0, 1024)}]}]};
  return {content: `구매 요청이 왔습니다: ${other(item) ? count(item) : `${item.option} ${Math.abs(item.value)}${calc.unitOf(item.option)}`}`, embeds: [{
    title: other(item) ? `${count(item)} (${item.part})` : `${item.option} ${item.value}${calc.unitOf(item.option)}${cloth ? ` (${cloth})` : ""}`, url: `${env.SITE_URL}trade.html?item=${item.id}`, description: esc(r.message), color: 0x5fd6a4,
    fields: [{name: "닉네임", value: esc(r.nick), inline: true}, {name: "전화번호", value: r.phone, inline: true}, {name: "올린 가격", value: price, inline: true}]}]};
}
