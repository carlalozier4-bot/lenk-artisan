const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** E-mail simple avec un vrai bouton (lien cliquable aussi en texte brut). Les couleurs suivent la palette LENK Immo. */
export function buttonEmail(i: {
  greeting: string;
  paragraphs: string[];
  buttonLabel: string;
  url: string;
  note?: string;
  signature: string;
}) {
  const text = [
    i.greeting,
    "",
    ...i.paragraphs.flatMap((p) => [p, ""]),
    `${i.buttonLabel} :`,
    i.url,
    ...(i.note ? ["", i.note] : []),
    "",
    i.signature,
  ].join("\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#16233b;line-height:1.5">
<p>${esc(i.greeting)}</p>
${i.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("\n")}
<p style="margin:28px 0"><a href="${esc(i.url)}" style="background:#16233b;color:#ffffff;text-decoration:none;padding:14px 26px;border-radius:8px;font-weight:bold;display:inline-block">${esc(i.buttonLabel)}</a></p>
<p style="font-size:13px;color:#5b6678">Le bouton ne fonctionne pas ? Copiez ce lien dans votre navigateur :<br><a href="${esc(i.url)}" style="color:#3d6a99;word-break:break-all">${esc(i.url)}</a></p>
${i.note ? `<p style="font-size:13px;color:#5b6678">${esc(i.note)}</p>` : ""}
<p>${esc(i.signature)}</p>
</div>`;
  return { text, html };
}
