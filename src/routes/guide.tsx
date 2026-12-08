import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/app/ui";
import { Input } from "@/components/ui/input";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { cn } from "@/lib/utils";
import { LEGAL_FAQ } from "@/lib/legal-faq";

export const Route = createFileRoute("/guide")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Guide & FAQ juridique BTP — LENK OS" },
      { name: "description", content: "Droit de la construction : sous-traitance, action directe, mises en demeure, garanties." },
      { property: "og:title", content: "Guide juridique BTP — LENK OS" },
      { property: "og:description", content: "Droit de la construction : sous-traitance, action directe, mises en demeure, garanties." },
    ],
  }),
  component: Guide,
});

const THEMES = ["Tous", ...Array.from(new Set(LEGAL_FAQ.map((f) => f.t)))];

export function Guide() {
  const [q, setQ] = useState("");
  const [t, setT] = useState("Tous");
  const list = LEGAL_FAQ.filter((f) => (t === "Tous" || f.t === t) && (f.q + f.a).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader pole="Conformité & Légal" title="Guide & FAQ juridique BTP" description="Base de connaissances en droit de la construction. Ne remplace pas un conseil d'avocat." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Rechercher (ex. action directe)" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {THEMES.map((x) => (
            <button key={x} onClick={() => setT(x)} className={cn("rounded-full border px-3 py-1 text-xs font-medium", t === x ? "border-primary bg-accent text-accent-foreground" : "bg-card text-muted-foreground hover:text-foreground")}>{x}</button>
          ))}
        </div>
      </div>
      <div className="rounded-lg border bg-card px-4 shadow-card">
        <Accordion type="single" collapsible>
          {list.map((f) => (
            <AccordionItem key={f.q} value={f.q}>
              <AccordionTrigger className="text-sm"><span><span className="mr-2 text-[11px] font-semibold uppercase text-primary">{f.t}</span>{f.q}</span></AccordionTrigger>
              <AccordionContent className="text-sm leading-relaxed text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
          {!list.length && <p className="py-6 text-center text-sm text-muted-foreground">Aucun résultat.</p>}
        </Accordion>
      </div>
    </>
  );
}
