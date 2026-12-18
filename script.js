// Footer year
document.getElementById("year").textContent = new Date().getFullYear();

// ---------------------------------------------------------------
// Mobile nav
// ---------------------------------------------------------------
const toggle = document.querySelector(".nav-toggle");
const links = document.querySelector(".nav-links");
const setMenu = (open) => {
  links.classList.toggle("open", open);
  toggle.classList.toggle("open", open);
  toggle.setAttribute("aria-expanded", open);
};
toggle.addEventListener("click", () => setMenu(!links.classList.contains("open")));
links.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => setMenu(false)));

// ---------------------------------------------------------------
// Scroll reveal
// ---------------------------------------------------------------
const revealEls = document.querySelectorAll(".section-head, .prose, .panel, .contact-intro");
revealEls.forEach((el) => el.classList.add("reveal"));
const io = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("visible"); io.unobserve(e.target); }
  });
}, { threshold: 0.12 });
revealEls.forEach((el) => io.observe(el));

// ---------------------------------------------------------------
// Contact form: opens the visitor's email app, pre-filled
// ---------------------------------------------------------------
document.getElementById("contact-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const subject = encodeURIComponent(`Portfolio message from ${f.name.value}`);
  const body = encodeURIComponent(`${f.message.value}\n\nFrom: ${f.name.value} (${f.email.value})`);
  window.location.href = `mailto:samir@aparajitworks.com?subject=${subject}&body=${body}`;
  document.getElementById("form-note").textContent = "Opening your email app…";
  f.reset();
});

// ---------------------------------------------------------------
// Lamp glow follows the cursor
// ---------------------------------------------------------------
const glow = document.querySelector(".diya-glow");
if (glow && matchMedia("(pointer: fine)").matches) {
  // one style write per frame, however fast the mouse events arrive
  let gx = 0, gy = 0, queued = false;
  addEventListener("mousemove", (e) => {
    gx = e.clientX; gy = e.clientY;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      glow.style.transform = `translate(${gx}px, ${gy}px)`;
    });
  }, { passive: true });
}

// ---------------------------------------------------------------
// Mandala behind the portrait: three.js line art (see mandala3d.js),
// loaded straight away since it is part of the first screen.
// ---------------------------------------------------------------
import("./mandala3d.js");

// ---------------------------------------------------------------
// Load the 3D temple background only after the page is ready and the
// browser is idle (and after the opening intro), so it never delays
// the first screen or makes the intro stutter.
// ---------------------------------------------------------------
const loadTemple = () => import("./temple3d.js");
const whenIdle = () => {
  if ("requestIdleCallback" in window) requestIdleCallback(loadTemple, { timeout: 2000 });
  else setTimeout(loadTemple, 600);
};
addEventListener("load", () => {
  if (document.documentElement.classList.contains("intro-playing")) {
    addEventListener("intro:done", whenIdle, { once: true });
  } else {
    whenIdle();
  }
});
