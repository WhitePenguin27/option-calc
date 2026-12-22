const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
export const randomId = bytes => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256 = async s => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
export async function hmac(secret, s) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), {name: "HMAC", hash: "SHA-256"}, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(s)));
}
// 무료 요금제의 계산 시간(10ms) 안에 들도록 반복은 1만 번. 대신 서버에만 있는 SECRET 을 섞어, DB만 새어 나가서는 풀 수 없게 한다.
export async function hashPassword(secret, salt, password) {
  const k = await crypto.subtle.importKey("raw", enc.encode(await hmac(secret, "pw:" + password)), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 10000}, k, 256));
}
export function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
