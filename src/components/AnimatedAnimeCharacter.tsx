import { useEffect, useRef, type CSSProperties } from "react";
import type { CharacterRig, RigOptions } from "../character/rig";
import { IMAGE, FACE, type Expression } from "../character/config";
import "./AnimatedAnimeCharacter.css";

export type { Expression } from "../character/config";

export interface AnimatedAnimeCharacterProps {
  /** Width as px number or any CSS length; height follows the artwork's aspect ratio. Default "100%". */
  size?: number | string;
  /** Scales head turn, nod, hair and breathing amplitude. 0..2, default 1. */
  intensity?: number;
  idleAnimation?: boolean;
  cursorTracking?: boolean;
  blinking?: boolean;
  hairPhysics?: boolean;
  /** Play the greeting (shoulder lift, head tilt, nod, smile) the first time the character is seen. */
  greeting?: boolean;
  expression?: Expression;
  /** Container background; default transparent. */
  backgroundColor?: string;
  /** Optional silhouette outline drawn around the character. */
  outlineColor?: string;
  outlineThickness?: number;
  className?: string;
  /** Accessible description. */
  label?: string;
  /** Stop animating (e.g. while something covers the character). Default false. */
  paused?: boolean;
}

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function AnimatedAnimeCharacter({
  size = "100%",
  intensity = 1,
  idleAnimation = true,
  cursorTracking = true,
  blinking = true,
  hairPhysics = true,
  greeting = false,
  expression = "neutral",
  backgroundColor = "transparent",
  outlineColor = "#3b2412",
  outlineThickness = 0,
  className,
  label = "Animated illustrated portrait",
  paused = false,
}: AnimatedAnimeCharacterProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rigRef = useRef<CharacterRig | null>(null);
  const greetedRef = useRef(false);
  const greetingRef = useRef(greeting);
  greetingRef.current = greeting;
  const tryGreetRef = useRef<() => void>(() => {});
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const syncRef = useRef<() => void>(() => {});
  useEffect(() => { syncRef.current(); }, [paused]);
  // greeting can be switched on later (e.g. after a page intro): greet then, if on screen
  useEffect(() => { if (greeting) tryGreetRef.current(); }, [greeting]);

  // Options live on the rig object, so prop changes never re-create it
  // and never cause per-frame React renders.
  const options: RigOptions = {
    intensity, idle: idleAnimation, cursorTracking, blinking, hairPhysics, expression,
    reducedMotion: prefersReducedMotion(),
  };
  const optionsRef = useRef(options);
  optionsRef.current = options;
  if (rigRef.current) Object.assign(rigRef.current.options, options);

  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    let teardown: (() => void) | null = null;
    let cancelled = false;
    import("../character/rig").then(({ CharacterRig: Rig }) => {
      if (cancelled) return;
      let rig: CharacterRig;
      try {
        rig = new Rig(canvas);
      } catch {
        return; // no WebGL: the static artwork stays visible
      }
      teardown = setup(rig);
    });
    return () => { cancelled = true; teardown?.(); };

    function setup(rig: CharacterRig) {
      if (!wrap || !canvas) return () => {};
      rigRef.current = rig;
      Object.assign(rig.options, optionsRef.current);
      let disposed = false;
      let visible = false;

      const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
      const onMotion = () => { rig.options.reducedMotion = motion.matches; };
      motion.addEventListener("change", onMotion);

      const resize = () => {
        const r = wrap.getBoundingClientRect();
        rig.setSize(r.width, r.height);
      };
      const ro = new ResizeObserver(resize);
      ro.observe(wrap);

      // --- pointer: track relative to the face, across the whole page ---
      let idleTimer = 0;
      const setPointer = (clientX: number, clientY: number) => {
        const r = wrap.getBoundingClientRect();
        const fx = r.left + (FACE.cx / IMAGE.w) * r.width;
        const fy = r.top + (FACE.cy / IMAGE.h) * r.height;
        const clampN = (v: number) => Math.max(-1, Math.min(1, v));
        rig.pointer.nx = clampN((clientX - fx) / (window.innerWidth * 0.45));
        rig.pointer.ny = clampN((clientY - fy) / (window.innerHeight * 0.45));
        rig.pointer.active = true;
        rig.markActive(); // full frame rate while the cursor moves
      };
      const onMove = (e: PointerEvent) => {
        setPointer(e.clientX, e.clientY);
        window.clearTimeout(idleTimer);
        // touch has no hover: let the character settle back after a moment
        if (e.pointerType !== "mouse") idleTimer = window.setTimeout(() => { rig.pointer.active = false; rig.pointer.hover = false; }, 1800);
      };
      const onLeaveDoc = (e: MouseEvent) => { if (!e.relatedTarget) { rig.pointer.active = false; rig.pointer.hover = false; } };
      const onEnter = () => { rig.pointer.hover = true; };
      const onLeave = () => { rig.pointer.hover = false; };
      const onClick = () => rig.play("nod");
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerdown", onMove, { passive: true });
      document.addEventListener("mouseout", onLeaveDoc);
      wrap.addEventListener("pointerenter", onEnter);
      wrap.addEventListener("pointerleave", onLeave);
      wrap.addEventListener("click", onClick);

      // --- run only while on screen ---
      const sync = () => {
        if (disposed) return;
        if (visible && !document.hidden && !pausedRef.current) rig.start(); else rig.stop();
      };
      syncRef.current = sync;
      const tryGreet = () => {
        if (visible && greetingRef.current && !greetedRef.current && wrap.dataset.ready) {
          greetedRef.current = true;
          window.setTimeout(() => rig.play("greet"), 400);
        }
      };
      tryGreetRef.current = tryGreet;
      const io = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        tryGreet();
        sync();
      }, { threshold: 0.15 });
      document.addEventListener("visibilitychange", sync);

      rig.onReady = () => {
        if (disposed) return;
        wrap.dataset.ready = "true";
        resize();
        io.observe(wrap);
      };
      rig.load().catch((err) => console.warn("Character failed to load:", err));

      return () => {
        disposed = true;
        window.clearTimeout(idleTimer);
        motion.removeEventListener("change", onMotion);
        ro.disconnect();
        io.disconnect();
        document.removeEventListener("visibilitychange", sync);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerdown", onMove);
        document.removeEventListener("mouseout", onLeaveDoc);
        wrap.removeEventListener("pointerenter", onEnter);
        wrap.removeEventListener("pointerleave", onLeave);
        wrap.removeEventListener("click", onClick);
        rig.dispose();
        rigRef.current = null;
      };
    }
  }, []);

  const t = outlineThickness;
  const style: CSSProperties = {
    width: typeof size === "number" ? `${size}px` : size,
    aspectRatio: `${IMAGE.w} / ${IMAGE.h}`,
    background: backgroundColor,
    ["--outline-filter" as string]: t > 0
      ? `drop-shadow(${t}px 0 0 ${outlineColor}) drop-shadow(-${t}px 0 0 ${outlineColor}) drop-shadow(0 ${t}px 0 ${outlineColor}) drop-shadow(0 -${t}px 0 ${outlineColor})`
      : "none",
  };

  return (
    <div
      ref={wrapRef}
      className={["anime-character", className].filter(Boolean).join(" ")}
      style={style}
      role="img"
      aria-label={label}
    >
      <img className="anime-character__fallback" src={IMAGE.src} alt="" draggable={false} />
      <canvas ref={canvasRef} className="anime-character__canvas" />
    </div>
  );
}
