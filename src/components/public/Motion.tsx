import { useEffect, useRef, useState, type ReactNode } from "react";

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Active les animations au scroll de la page : révèle les éléments [data-reveal] quand ils entrent à l'écran, et pilote la barre de progression. */
export function useMarketingMotion(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const targets = Array.from(el.querySelectorAll<HTMLElement>("[data-reveal], .mk-bar"));
    if (reduced() || typeof IntersectionObserver === "undefined") { targets.forEach((t) => t.classList.add("is-in")); return; }
    el.classList.add("mk-anim");
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    targets.forEach((t) => io.observe(t));
    let raf = 0;
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      el.style.setProperty("--p", String(max > 0 ? Math.min(1, window.scrollY / max) : 0));
      el.style.setProperty("--y", String(window.scrollY));
    }); };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => { io.disconnect(); window.removeEventListener("scroll", onScroll); cancelAnimationFrame(raf); el.classList.remove("mk-anim"); };
  }, [root]);
}

/** Nombre qui monte jusqu'à sa valeur quand il devient visible. */
export function CountUp({ to, decimals = 0, suffix = "", duration = 1600 }: { to: number; decimals?: number; suffix?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [v, setV] = useState(to);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || typeof IntersectionObserver === "undefined") return;
    setV(0);
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t: number) => { const k = Math.min(1, (t - t0) / duration); setV(to * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to, duration]);
  return <span ref={ref} className="tabular">{v.toLocaleString("fr-FR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}</span>;
}

export function Reveal({ children, delay = 0, kind, className = "" }: { children: ReactNode; delay?: number; kind?: "left" | "scale"; className?: string }) {
  return <div data-reveal={kind ?? ""} style={{ "--d": `${delay}ms` } as React.CSSProperties} className={className}>{children}</div>;
}

/** Montant en euros qui glisse vers sa nouvelle valeur quand le prix change. */
export function AnimatedAmount({ cents, suffix = "", duration = 650 }: { cents: number; suffix?: string; duration?: number }) {
  const [v, setV] = useState(cents);
  const from = useRef(cents);
  useEffect(() => {
    if (reduced()) { setV(cents); from.current = cents; return; }
    const start = from.current, t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / duration), val = start + (cents - start) * (1 - Math.pow(1 - k, 3)); setV(val); from.current = val; if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cents, duration]);
  const r = Math.round(v);
  return <span className="tabular">{(r / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: r % 100 ? 2 : 0, maximumFractionDigits: 2 })}{suffix}</span>;
}
