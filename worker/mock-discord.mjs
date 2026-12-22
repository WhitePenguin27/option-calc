/* 개발용 가짜 디스코드. http://localhost:8799/dms 에서 보낸 DM을 볼 수 있다. */
import http from "node:http";
const users = {admin: {id: "1000001", username: "admin", global_name: "관리자"}, seller: {id: "1000002", username: "seller", global_name: "판매자"}, blocked: {id: "1000003", username: "blocked", global_name: "DM차단"}};
let next = "admin"; const dms = [], joined = [], asked = [];
export const server = http.createServer(async (q, s) => {
  let raw = ""; for await (const d of q) raw += d;
  const u = new URL(q.url, "http://x"), json = (o, c = 200) => { s.writeHead(c, {"content-type": "application/json"}); s.end(JSON.stringify(o)); };
  const p = u.pathname.replace("/api/v10", "");
  if (p === "/as") { next = u.searchParams.get("user"); return json({next}); }
  if (p === "/dms") return json({dms, joined, asked});
  if (p === "/oauth2/authorize") { asked.push(Object.fromEntries(u.searchParams)); s.writeHead(302, {location: `${u.searchParams.get("redirect_uri")}?code=${next}&state=${u.searchParams.get("state")}`}); return s.end(); }
  if (p === "/oauth2/token") return json({access_token: new URLSearchParams(raw).get("code")});
  if (p === "/users/@me") return json(users[q.headers.authorization.slice(7)]);
  if (p === "/users/@me/channels") return json({id: "9" + JSON.parse(raw).recipient_id});
  if (p.startsWith("/guilds/")) { joined.push(p.split("/").pop()); return json({}, 201); }
  if (p.endsWith("/messages")) { const to = p.split("/")[2].slice(1); if (to === "1000003") return json({code: 50007}, 403); dms.push({to, ...JSON.parse(raw)}); return json({id: "1"}); }
  json({}, 404);
});
server.listen(8799, "127.0.0.1");
