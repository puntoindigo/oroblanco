// Genera los íconos de la PWA a partir del isotipo de components/OBIsotipo.tsx (mismo SVG, ids fijos).
// Uso: node scripts/pwa-icons.mjs   → public/icons/*.png y app/apple-icon.png (commitear el resultado).
// Si cambia el logo, actualizar ISOTIPO acá y volver a correrlo.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NAVY = "#0F1A2E";

const ISOTIPO = `
  <defs>
    <clipPath id="c0"><polygon points="422.9,-350 422.9,-1550 631.3,-1531.8 833.3,-1477.6 1022.9,-1389.2 1194.2,-1269.3 1342.2,-1121.3 1462.1,-950 1550.5,-760.4 1604.7,-558.4 1622.9,-350 1604.7,-141.6 1550.5,60.4 1462.1,250" /></clipPath>
    <clipPath id="c1"><polygon points="422.9,-350 1462.1,250 1342.2,421.3 1194.2,569.3 1022.9,689.2 833.3,777.6 631.3,831.8 422.9,850 214.5,831.8 12.5,777.6 -177.1,689.2 -348.4,569.3 -496.4,421.3 -616.3,250" /></clipPath>
    <clipPath id="c2"><polygon points="422.9,-350 -616.3,250 -704.7,60.4 -758.9,-141.6 -777.1,-350 -758.9,-558.4 -704.7,-760.4 -616.3,-950 -496.4,-1121.3 -348.4,-1269.3 -177.1,-1389.2 12.5,-1477.6 214.5,-1531.8 422.9,-1550" /></clipPath>
    <mask id="m" maskUnits="userSpaceOnUse" x="-177" y="-850" width="1200" height="1000">
      <rect x="-177" y="-850" width="1200" height="1000" fill="#fff" />
      <line x1="422.9" y1="-350" x2="422.9" y2="-1550" stroke="#000" stroke-width="40" />
      <line x1="422.9" y1="-350" x2="1462.1" y2="250" stroke="#000" stroke-width="40" />
      <line x1="422.9" y1="-350" x2="-616.3" y2="250" stroke="#000" stroke-width="40" />
    </mask>
  </defs>
  <g mask="url(#m)">
    <path d="M34.3,-350a388.6,363.8 0 1,0 777.3,0a388.6,363.8 0 1,0 -777.3,0ZM294.3,-350a128.6,150.6 0 1,0 257.3,0a128.6,150.6 0 1,0 -257.3,0Z" fill-rule="evenodd" fill="#E4572E" clip-path="url(#c0)" />
    <path d="M34.3,-350a388.6,363.8 0 1,0 777.3,0a388.6,363.8 0 1,0 -777.3,0ZM294.3,-350a128.6,150.6 0 1,0 257.3,0a128.6,150.6 0 1,0 -257.3,0Z" fill-rule="evenodd" fill="#F4C21B" clip-path="url(#c1)" />
    <path d="M34.3,-350a388.6,363.8 0 1,0 777.3,0a388.6,363.8 0 1,0 -777.3,0ZM294.3,-350a128.6,150.6 0 1,0 257.3,0a128.6,150.6 0 1,0 -257.3,0Z" fill-rule="evenodd" fill="#2E9E4F" clip-path="url(#c2)" />
  </g>`;

/** Isotipo centrado sobre fondo navy. `escala`: fracción del lado que ocupa el logo. `radio`: esquinas redondeadas (0 = cuadrado). */
function svg(lado, escala, radio = 0) {
  const logo = Math.round(lado * escala);
  const off = Math.round((lado - logo) / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}" viewBox="0 0 ${lado} ${lado}">
  <rect width="${lado}" height="${lado}" rx="${radio}" fill="${NAVY}" />
  <svg x="${off}" y="${off}" width="${logo}" height="${logo}" viewBox="28 -745 790 790">${ISOTIPO}</svg>
</svg>`;
}

const salidas = [
  // purpose "any": logo grande, esquinas levemente redondeadas.
  ["public/icons/icon-192.png", svg(192, 0.7, 36)],
  ["public/icons/icon-512.png", svg(512, 0.7, 96)],
  // purpose "maskable": fondo a sangre y el logo dentro de la zona segura (círculo del 80%).
  ["public/icons/maskable-192.png", svg(192, 0.52)],
  ["public/icons/maskable-512.png", svg(512, 0.52)],
  // iOS redondea solo: cuadrado a sangre. Next lo publica como <link rel="apple-touch-icon">.
  ["app/apple-icon.png", svg(180, 0.66)],
];

for (const [rel, contenido] of salidas) {
  const dest = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  await sharp(Buffer.from(contenido)).png({ compressionLevel: 9 }).toFile(dest);
  console.log("ok", rel);
}
