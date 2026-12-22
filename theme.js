/* 화면 테마. 화이트가 기본이고, 고른 테마는 이 브라우저에 기억한다. 화면이 깜빡이지 않게 <head> 에서 바로 실행한다. */
(() => {
  const root = document.documentElement, KEY = "theme";
  const saved = () => { try { return localStorage.getItem(KEY) === "dark" ? "dark" : "light"; } catch (e) { return "light"; } };
  function show(theme) {
    root.dataset.theme = theme;
    document.querySelectorAll("[data-set-theme]").forEach(b => b.setAttribute("aria-pressed", b.dataset.setTheme === theme));
  }
  show(saved());
  addEventListener("storage", e => { if (e.key === KEY || e.key === null) show(saved()); });     // 다른 탭에서 바꾼 경우
  addEventListener("pageshow", () => show(saved()));                                                // 뒤로 가기로 돌아온 경우
  document.addEventListener("DOMContentLoaded", () => show(root.dataset.theme));
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-set-theme]"); if (!b) return;
    try { localStorage.setItem(KEY, b.dataset.setTheme); } catch (e) {}
    show(b.dataset.setTheme);
  });
})();
