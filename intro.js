// ===================================================================
// Opening chino (birth-chart scroll). Styles in intro.css; the inline
// script in <head> decides whether it plays (html.intro-playing).
// Fires "intro:done" on window when the site is revealed.
// ===================================================================
const el = document.getElementById("chino");
const root = document.documentElement;

if (el && root.classList.contains("intro-playing")) run();
else el?.remove();

function run() {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  let done = false;
  let timer = 0;

  const reveal = () => {
    el.remove();
    root.classList.remove("intro-playing");
    window.dispatchEvent(new Event("intro:done"));
  };

  /** fast = skipped: quick fade; otherwise the open scroll swells into the page. */
  const finish = (fast) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    removeEventListener("keydown", onKey);
    el.classList.add(fast || reduce ? "leaving" : "opening");
    setTimeout(reveal, fast || reduce ? 380 : 520);
  };

  const onKey = (e) => {
    if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      finish(true);
    }
  };
  addEventListener("keydown", onKey);
  el.querySelector(".chino-skip").addEventListener("click", () => finish(true));

  // wait briefly for the Devanagari font so the text does not swap mid-animation
  const fonts = document.fonts
    ? Promise.race([document.fonts.load('20px "Tiro Devanagari Sanskrit"'), new Promise((r) => setTimeout(r, 600))])
    : Promise.resolve();
  fonts.then(() => requestAnimationFrame(() => {
    el.classList.add("play");
    // ?intro=hold keeps the scroll open (for previewing the design)
    if (/[?&]intro=hold\b/.test(location.search)) return;
    timer = setTimeout(() => finish(false), reduce ? 1600 : 3000);
  }));
}
