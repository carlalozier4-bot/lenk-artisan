// Prépare le dossier public et fabrique l'image d'aperçu des liens partagés (img/apercu.jpg).
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const out = "public";
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "img"), { recursive: true });
for (const f of fs.readdirSync(".")) {
  if (/\.(html|css|js)$/.test(f) && f !== "build.js") fs.copyFileSync(f, path.join(out, f));
}
for (const f of fs.readdirSync("img")) fs.copyFileSync(path.join("img", f), path.join(out, "img", f));

const W = 1200, H = 630;
let rideauG = "", rideauD = "";
for (let x = 0; x < 190; x += 54) {
  rideauG += `<rect x="${x}" width="16" height="${H}" fill="#5A1416"/><rect x="${x + 16}" width="18" height="${H}" fill="#9E2A2B"/><rect x="${x + 34}" width="6" height="${H}" fill="#B83E3F"/><rect x="${x + 40}" width="14" height="${H}" fill="#7E1F21"/>`;
  rideauD += `<rect x="${W - 190 + x}" width="14" height="${H}" fill="#7E1F21"/><rect x="${W - 176 + x}" width="6" height="${H}" fill="#B83E3F"/><rect x="${W - 170 + x}" width="18" height="${H}" fill="#9E2A2B"/><rect x="${W - 152 + x}" width="16" height="${H}" fill="#5A1416"/>`;
}
let festons = "";
for (let x = 30; x < W; x += 60) festons += `<circle cx="${x}" cy="6" r="26" fill="#9E2A2B"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs>
<radialGradient id="spot" cx="50%" cy="0%" r="75%"><stop offset="0" stop-color="#6A4424"/><stop offset=".55" stop-color="#2A1214"/><stop offset="1" stop-color="#140B0C"/></radialGradient>
<radialGradient id="halo"><stop offset="0" stop-color="#FFC878" stop-opacity=".6"/><stop offset="1" stop-color="#FFC878" stop-opacity="0"/></radialGradient>
<linearGradient id="or" x1="0" x2="1"><stop offset="0" stop-color="#E9C47E"/><stop offset=".5" stop-color="#FFF1C8"/><stop offset="1" stop-color="#E9C47E"/></linearGradient>
<linearGradient id="btn" x1="0" x2="1"><stop offset="0" stop-color="#F4D58F"/><stop offset="1" stop-color="#B98B42"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#spot)"/>
<circle cx="600" cy="92" r="70" fill="url(#halo)"/>
<path d="M600 70 C590 82 591 98 600 112 C609 98 610 82 600 70Z" fill="#FFC95E"/>
<g>${rideauG}</g><g>${rideauD}</g>
<rect width="${W}" height="14" fill="#5A1416"/>${festons}<rect y="0" width="${W}" height="4" fill="#D4AF6A"/>
<text x="600" y="215" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="38" fill="#D4AF6A">Une odeur, une scène, un moment à toi</text>
<text x="600" y="320" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-weight="bold" font-size="88" fill="url(#or)">Petit théâtre de cire</text>
<text x="600" y="385" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="36" fill="#E5D6BD">Bougies moulées et fondants faits main, en coffrets</text>
<rect x="390" y="420" width="420" height="62" rx="31" fill="url(#btn)"/>
<text x="600" y="459" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="21" letter-spacing="4" fill="#2A1408">PRÉCOMMANDES OUVERTES</text>
</svg>`;
sharp(Buffer.from(svg)).jpeg({ quality: 86 }).toFile(path.join(out, "img", "apercu.jpg"))
  .then(() => console.log("Aperçu créé"))
  .catch((e) => { console.error("Aperçu non créé :", e.message); });
