# CLAUDE.md — Oro Blanco (transporteoroblanco.com)

Sistema de gestión de **Transporte y Logística Oro Blanco SAS** (Rosario): viajes de contenedores al puerto
(TPR), flota y choferes, facturación y cobros. Lo usa el dueño, sobre todo desde el celular.
Leé también `AGENTS.md` (esta versión de Next.js tiene cambios: consultá `node_modules/next/dist/docs/`).

**Antes de tocar nada:** leé [`docs/ESTADO.md`](docs/ESTADO.md) (qué hay, qué falta, por dónde seguir) y las
últimas entradas de [`docs/BITACORA.md`](docs/BITACORA.md). Al terminar una tarea, agregá una entrada a la bitácora
y actualizá ESTADO.md si cambió algo del plan.

## Dónde se trabaja (un solo flujo)

Hay dos lugares de trabajo y **GitHub es la única fuente de verdad** (`puntoindigo/oroblanco`, rama `main`):

| Lugar | Ruta | Acceso |
|---|---|---|
| Mac de Diego | `~/Documents/proyectos/oroblanco` (+ worktrees en `~/Documents/proyectos/oroblanco-wt/<rama>`) | local |
| marketing-1 (Linux, Tailscale) | `~/projects/oroblanco` | `ssh marketing-1` (Tailscale SSH; la primera vez pide aprobar en el navegador) |

Reglas:
- Empezá siempre con `git pull --ff-only origin main`. Trabajá en una rama `feat/<tema>` (en la Mac, un worktree por rama).
- Terminá con commit + push. Nada queda sólo en un disco: lo que no está en GitHub no existe para el otro lado.
- `marketing/` (flyers) en marketing-1 es material local no versionado: no lo borres ni lo subas.

## Deploy y base de datos — leer sí o sí

- **Producción = push a `main`** → Vercel (proyecto `oroblanco`, team `daeiman0`) construye y publica solo.
  Nunca `vercel`, `vercel --prod` ni `vercel deploy` por CLI. Un `npx vercel` suelto en una carpeta del repo
  **despliega esa carpeta**: el 2026-12-05 uno así bajó el schema de la base a una versión vieja.
- **Preview y producción comparten la misma base Neon.** El `build` corre
  `seed-numerar-viajes → prisma db push --accept-data-loss → seed-migrate-clientes → seed-oroblanco → next build`.
  Por eso **cualquier push de cualquier rama aplica su schema a la base real**, y `--accept-data-loss` borra
  tablas o columnas que no estén en el schema de esa rama. Cambios de schema: solo aditivos, y antes de pushear una
  rama vieja, mergeá `main`.
- **Nunca corras `npm run build` local** (hace db push contra lo que apunte `DATABASE_URL`). Para compilar:
  `rm -rf .next && npx tsc --noEmit && DATABASE_URL=postgresql://x:x@localhost:5432/x npx next build`.
- Credenciales de producción: no se pueden bajar con `vercel env pull` (son "sensitive", vienen vacías). Si hace
  falta la base, el dueño pega la URL en un `.env.produccion` (ignorado por git) y se borra al terminar.

## Probar

`docs/QA.md`. Resumen: `npm run dev:local` levanta Postgres embebido + datos de prueba + login local + `next dev`;
`npm run check` corre tsc, eslint, tests unitarios (`scripts/test-*.mts`) y e2e Playwright (escritorio y celular).
Si hay otro `next dev` corriendo, usá puertos propios: `QA_PORT=3100 QA_PG_PORT=54400 QA_ACCOUNTS_PORT=3990`.

## Reglas de producto (decididas por el dueño)

- **Sin mensajes automáticos:** el sistema no manda mails ni WhatsApp; arma textos o links `wa.me` para que el dueño los envíe.
- **Sin datos de ejemplo** en ninguna pantalla: ni en placeholders ni en ayudas. Consignas neutras ("Patente", "Dictá o pegá el pedido").
- **Montos agregados solo en Plata** (facturado, cobrado, por cobrar, gastos). Pasan por `puedeVerPlata()` en `lib/permisos.ts`, que es el punto para roles futuros.
- **Facturas de flete:** "Flete a X" = Rosario → X · "Flete desde X" = X → Rosario · "Flete local" = Rosario → Rosario
  (`lib/flete-descripcion.ts`). Mismo cliente e importe **no** es duplicado: cada viaje tiene su número `V-0001`.
- Español rioplatense, mobile-first, mínimos pasos. Marca "ORO BLANCO" siempre visible.

## Mapa rápido

- Navegación: `lib/admin-nav.ts` (Viajes · Flota · Plata · Papeles; barra inferior con micrófono en el celular).
- Alta por voz/texto: `/admin/viajes/rapido` (`lib/viaje-rapido*.ts`, dictado en `lib/hooks/useDictado.ts`).
- Por facturar: `/admin/facturar` (`lib/facturar*.ts`). Seguros: `/admin/flota/seguros`. Plata: `/admin/plata`.
- Celulares de camiones/choferes: `/admin/flota/celulares`, alta pública `/alta/[codigo]`, app `/celular` (`lib/dispositivos*.ts`, `lib/gps-ping.ts`).
- IA: gateway `ia.puntoindigo.com` vía `lib/ia.ts` (no API directa).
- Scripts de datos (con dry-run por defecto): `scripts/importar-reales.mjs`, `scripts/archivar-placeholders.mjs`.
  Los datos reales de entrada **nunca** van al repo (es público).

## Servicios del ecosistema

`vorum-wa` (WhatsApp) corre en marketing-1 con PM2 (`~/projects/vorum-wa`). Es compartido: no lo pares para probar,
usá `curl 127.0.0.1:3006/health`. Si pierde la sesión, el panel de WhatsApp del admin de Punto Indigo tiene
"Generar QR nuevo" (archiva las credenciales viejas en `sessions-backup/`).
