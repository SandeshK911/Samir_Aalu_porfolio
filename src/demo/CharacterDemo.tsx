// Demo page for AnimatedAnimeCharacter: every prop is adjustable.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import AnimatedAnimeCharacter, { type Expression } from "../components/AnimatedAnimeCharacter";

const EXPRESSIONS: Expression[] = ["neutral", "happy", "curious", "thinking", "surprised", "greeting", "focused"];

function CharacterDemo() {
  const [expression, setExpression] = useState<Expression>("neutral");
  const [intensity, setIntensity] = useState(1);
  const [size, setSize] = useState(420);
  const [idle, setIdle] = useState(true);
  const [tracking, setTracking] = useState(true);
  const [blinking, setBlinking] = useState(true);
  const [hair, setHair] = useState(true);
  const [bg, setBg] = useState("#efe3c8");
  const [outline, setOutline] = useState(0);
  const [key, setKey] = useState(0);

  const toggle = (label: string, v: boolean, set: (v: boolean) => void) => (
    <label className="row">
      <input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} /> {label}
    </label>
  );

  return (
    <div className="demo">
      <div className="stage">
        <AnimatedAnimeCharacter
          key={key}
          size={size}
          intensity={intensity}
          expression={expression}
          idleAnimation={idle}
          cursorTracking={tracking}
          blinking={blinking}
          hairPhysics={hair}
          greeting
          backgroundColor={bg}
          outlineThickness={outline}
          outlineColor="#3b2412"
        />
      </div>
      <aside className="panel">
        <h1>AnimatedAnimeCharacter</h1>
        <p className="hint">Move the cursor around, hover the character, and click it to nod.</p>
        <fieldset>
          <legend>Expression</legend>
          <div className="chips">
            {EXPRESSIONS.map((e) => (
              <button key={e} className={e === expression ? "on" : ""} onClick={() => setExpression(e)}>{e}</button>
            ))}
          </div>
        </fieldset>
        <label className="row">Size <input type="range" min={220} max={640} value={size} onChange={(e) => setSize(+e.target.value)} /> {size}px</label>
        <label className="row">Intensity <input type="range" min={0} max={2} step={0.1} value={intensity} onChange={(e) => setIntensity(+e.target.value)} /> {intensity.toFixed(1)}</label>
        <label className="row">Outline <input type="range" min={0} max={6} step={1} value={outline} onChange={(e) => setOutline(+e.target.value)} /> {outline}px</label>
        <label className="row">Background <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} /></label>
        {toggle("Idle animation", idle, setIdle)}
        {toggle("Cursor tracking", tracking, setTracking)}
        {toggle("Blinking", blinking, setBlinking)}
        {toggle("Hair physics", hair, setHair)}
        <button className="replay" onClick={() => setKey((k) => k + 1)}>Replay greeting</button>
      </aside>
    </div>
  );
}

createRoot(document.getElementById("demo-root")!).render(
  <StrictMode>
    <CharacterDemo />
  </StrictMode>,
);
