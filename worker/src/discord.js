/* 디스코드 연동. 봇 DM은 받는 사람과 봇이 같은 서버에 있어야 확실히 간다.
   DISCORD_GUILD_ID 를 넣으면 연동할 때 그 서버에 자동으로 참가시킨다(guilds.join).
   넣지 않으면 앱을 사용자 계정에 추가하는 방식으로 시도한다(DM이 안 될 수 있음). */
const base = env => env.DISCORD_BASE || "https://discord.com";      // DISCORD_BASE 는 test.mjs 의 가짜 디스코드용
const UA = {"user-agent": "DiscordBot (https://discord.com, 1.0)"};
export const ready = env => !!(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET && env.DISCORD_BOT_TOKEN);
const redirect = origin => origin + "/api/auth/callback";

// identifyOnly: 관리자 로그인은 누구인지만 확인하고 서버 참가나 앱 추가를 하지 않는다
export function authorizeUrl(env, origin, state, identifyOnly) {
  const join = !!env.DISCORD_GUILD_ID;
  const q = new URLSearchParams({client_id: env.DISCORD_CLIENT_ID, response_type: "code", redirect_uri: redirect(origin), state,
    scope: identifyOnly ? "identify" : join ? "identify guilds.join" : "identify applications.commands"});
  if (!join && !identifyOnly) q.set("integration_type", "1");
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
export async function login(env, origin, code, identifyOnly) {
  try {
    const r = await fetch(`${base(env)}/api/v10/oauth2/token`, {method: "POST", headers: UA, signal: AbortSignal.timeout(8000), body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: "authorization_code", code, redirect_uri: redirect(origin)})});
    if (!r.ok) throw new Error("discord token " + r.status);
    const {access_token} = await r.json(), me = await api(env, "GET", "/users/@me", "Bearer " + access_token);
    if (env.DISCORD_GUILD_ID && !identifyOnly) await api(env, "PUT", `/guilds/${env.DISCORD_GUILD_ID}/members/${me.id}`, "Bot " + env.DISCORD_BOT_TOKEN, {access_token})
      .catch(e => console.error("서버 참가 실패", e.message));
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
export function requestMessage(env, item, r) {
  const price = item.price ? item.price.toLocaleString("ko-KR") + "만원" : "가격 협의";
  const cloth = [item.name, {m: "남", f: "여"}[item.gender]].filter(Boolean).join(", ");
  return {content: `구매 요청이 왔습니다: ${item.option} ${Math.abs(item.value)}%`, embeds: [{
    title: `${item.option} ${item.value}%${cloth ? ` (${cloth})` : ""}`, url: `${env.SITE_URL}trade.html?item=${item.id}`, description: esc(r.message), color: 0x5fd6a4,
    fields: [{name: "닉네임", value: esc(r.nick), inline: true}, {name: "전화번호", value: r.phone, inline: true}, {name: "올린 가격", value: price, inline: true}]}]};
}
