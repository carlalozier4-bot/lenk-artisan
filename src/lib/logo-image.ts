export const LOGO_MAX_CHARS = 190000;
/** Redimensionne un logo (PNG/JPEG) côté navigateur et le renvoie en data URL légère. */
export async function fileToLogoDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg)$/.test(file.type)) throw new Error("Format accepté : PNG ou JPEG.");
  if (file.size > 8_000_000) throw new Error("Image trop lourde (8 Mo maximum).");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error("Image illisible.")); i.src = url; });
    for (const maxW of [480, 360, 240]) {
      const scale = Math.min(1, maxW / img.width, (maxW / 3) / img.height);
      const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Traitement d'image indisponible.");
      ctx.drawImage(img, 0, 0, w, h);
      const png = canvas.toDataURL("image/png");
      if (png.length <= LOGO_MAX_CHARS) return png;
      const flat = document.createElement("canvas"); flat.width = w; flat.height = h;
      const fctx = flat.getContext("2d"); if (!fctx) continue;
      fctx.fillStyle = "#ffffff"; fctx.fillRect(0, 0, w, h); fctx.drawImage(img, 0, 0, w, h);
      const jpg = flat.toDataURL("image/jpeg", 0.85);
      if (jpg.length <= LOGO_MAX_CHARS) return jpg;
    }
    throw new Error("Logo trop détaillé : essayez une version plus simple.");
  } finally { URL.revokeObjectURL(url); }
}
