import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileDown } from "lucide-react";
import { openPdf } from "@/lib/open-pdf";
import { Button } from "@/components/ui/button";
import type { Row } from "@/lib/immo";
import { getVisitSlipFull } from "@/lib/immo-docs.functions";
import { visitSlipPdf } from "@/lib/immo-letters-pdf";
import type { RentalCtx } from "./ImmoRental";

/** Copie PDF d'un bon de visite signé, côté agence. */
export function VisitSlipPdfButton({ ctx, row }: { ctx: RentalCtx; row: Row }) {
  const load = useServerFn(getVisitSlipFull);
  const [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  async function go() {
    setBusy(true);
    setErr("");
    try {
      await openPdf(async () => {
        const d = await load({ data: { companyId: ctx.company.id, id: row.id } });
        const co = ctx.company as unknown as Record<string, unknown>;
        const neg = (ctx.refs["immo_negotiators"] ?? []).find((n) => n.id === row.negotiator_id);
        return await visitSlipPdf({
          agency: { name: String(co["name"] ?? ""), info: String(co["address"] ?? "") },
          negotiator: String(neg?.name ?? ""),
          visitedAt: String(d["visited_at"]),
          visitor: {
            name: String(d["visitor_name"] ?? ""),
            phone: String(d["visitor_phone"] ?? ""),
            email: String(d["visitor_email"] ?? ""),
          },
          property: String(d["property_label"] ?? ""),
          signaturePng: String(d["signature_png"] ?? ""),
          feedback: {
            interest: Number(d["feedback_interest"] ?? 0) || null,
            positive: String(d["feedback_positive"] ?? ""),
            negative: String(d["feedback_negative"] ?? ""),
            price: String(d["feedback_price"] ?? ""),
          },
        });
      }, "bon-de-visite.pdf");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "PDF impossible");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => void go()} disabled={busy}>
        <FileDown />
        PDF
      </Button>
      {err && (
        <span role="alert" className="text-xs text-destructive">
          {err}
        </span>
      )}
    </>
  );
}
