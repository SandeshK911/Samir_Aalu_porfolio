// Mounts the animated character into the portfolio hero.
// If the opening chino intro is playing, the greeting waits for it.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import AnimatedAnimeCharacter from "./components/AnimatedAnimeCharacter";

const introPlaying = () => document.documentElement.classList.contains("intro-playing");

function HeroCharacter() {
  const [greet, setGreet] = useState(() => !introPlaying());
  useEffect(() => {
    if (greet) return;
    const onDone = () => setGreet(true);
    window.addEventListener("intro:done", onDone);
    if (!introPlaying()) setGreet(true); // intro already finished before mount
    return () => window.removeEventListener("intro:done", onDone);
  }, [greet]);

  return (
    <AnimatedAnimeCharacter
      greeting={greet}
      paused={!greet}
      intensity={1}
      label="Illustrated portrait of Samir Pandey"
    />
  );
}

const el = document.getElementById("character-root");
if (el) {
  createRoot(el).render(
    <StrictMode>
      <HeroCharacter />
    </StrictMode>,
  );
}
