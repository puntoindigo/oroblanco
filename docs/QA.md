# QA local: DB efímera, login de prueba, e2e y `npm run check`

Todo corre en la máquina, **sin Docker y sin tocar Neon ni accounts.puntoindigo.com**.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev:local` | Postgres local + `prisma db push` + seed + login de prueba + `next dev` en http://localhost:3000/admin. Arranca **limpio** cada vez. `-- --keep` conserva los datos; `-- --no-next` solo DB + login. Ctrl-C apaga todo. |
| `npm run db:local` | Solo la DB (limpia + schema + seed), queda corriendo. `node scripts/dev-db/db.mjs url` imprime la URL. |
| `npm run test:unit` | Corre todos los `scripts/test-*.mts` con `tsx` (los nuevos se suman solos). |
| `npm run test:e2e` | Playwright (desktop 1366×860 + móvil Pixel 7). Levanta solo `dev:local` (DB recreada). `QA_REUSE=1` reusa un `dev:local` ya corriendo. |
| `npm run check` | `prisma generate` + `tsc --noEmit` + `eslint .` + unitarios + e2e, con resumen al final. `-- --no-e2e` para saltear Playwright. |

Primera vez en una máquina: `npm install` y `npx playwright install chromium`.

`next build` contra la DB local (nunca `npm run build`, que hace `db push --accept-data-loss` contra lo que tenga `DATABASE_URL`):

```sh
npm run dev:local -- --no-next &   # o npm run db:local
U=$(node scripts/dev-db/db.mjs url)
POSTGRES_PRISMA_URL=$U DATABASE_URL_UNPOOLED=$U DATABASE_URL=$U npx next build
```

## Cómo funciona

- **Postgres**: `embedded-postgres` (devDependency, Postgres 17 en binario npm, sin Docker) en `scripts/dev-db/.data/pg`
  (gitignoreado), puerto `54329`, base `oroblanco_qa`. `scripts/dev-db/env.mjs` fija `POSTGRES_PRISMA_URL`,
  `DATABASE_URL_UNPOOLED` y `DATABASE_URL` a esa URL y **pisa cualquier `.env`**. `db push` y el seed cortan si la URL no es
  `localhost/127.0.0.1` (`assertLocal`).
- **Login**: el admin usa SSO de accounts. En local, `ACCOUNTS_URL=http://localhost:3999` apunta a
  `scripts/dev-db/fake-accounts.mjs`, que muestra un botón "Entrar como admin@oroblanco.test" y setea la cookie
  `pi_session` firmada con un secreto local (las cookies no distinguen puerto, así que la ve `localhost:3000`).
  Los e2e directamente agregan esa cookie (`e2e/fixtures.ts`).
- **Seed** (`scripts/dev-db/seed.mjs`, fechas relativas a hoy): borra todo y carga.
- Puertos configurables: `QA_PORT` (3000), `QA_PG_PORT` (54329), `QA_ACCOUNTS_PORT` (3999), `QA_PG_DIR`.
  `proxy.ts` (ex `middleware.ts`) acepta mutaciones a `/api` desde `http://localhost`/`127.0.0.1` en cualquier puerto
  fuera de producción, así que otro `QA_PORT` también anda (lista de orígenes en `lib/app-url.ts`).

## Credenciales de prueba (solo locales, generadas para QA)

| Qué | Valor |
|---|---|
| Admin | `admin@oroblanco.test` (está en `ADMIN_ALLOWED_EMAILS` y en `AdminUser`) |
| Login | http://localhost:3999/login → "Entrar como admin@oroblanco.test" (o entrar a /admin y te redirige) |
| `PI_SESSION_SECRET` | `qa-local-pi-session-secret-no-usar-en-produccion` |
| Postgres | `postgresql://oroblanco:oroblanco-local@127.0.0.1:54329/oroblanco_qa` |

## Datos del seed

- **Clientes (4, CUIT con DV válido, ficticios)**: FC LOGISTICA SA ("Fc"), AGROPAMPA SRL, CEREALERA DEL LITORAL SA, PEREZ JUAN CARLOS (monotributo).
- **Choferes (3)** con vehículo asignado: Torres (MKP987), Gómez (AE123BC + semi AB111CD), Díaz (AD456FG + semi AC222DE).
- **Vehículos (6)** y estado del seguro: AE123BC al día · AD456FG **impago** (2 cupones vencidos) · MKP987 póliza **por vencer** (12 días) ·
  AF789HJ **sin seguro** · AB111CD póliza **vencida** · AC222DE sin cupones. VTV de AD456FG vencida.
- **Choferes**: licencia/psicoaptitud (Gómez psicoaptitud vencida) y "Accidentes personales" (`seguro_vida`, Provincia Seguros):
  **Torres vencido**, nota "la productora avisó que no está paga".
- **Viajes (11)**: 5 **por facturar** (4 `EIR_RECIBIDO` + 1 `EN_TPR`, sin factura; 3 de Fc Rosario/Villa Constitución → Córdoba a $1.400.000),
  1 `FACTURADO` (Fact. A 0003-00000171), 1 `COBRADO` (con cheque aplicado), 1 `EN_CURSO`, 1 `PENDIENTE`, 1 `PRESUPUESTO`, 1 `CANCELADO`.
- Tarifas (Rosario→Córdoba $1.400.000), gastos, un mantenimiento, una factura recibida.

## E2E (`e2e/`)

- `smoke.spec.ts`: login de prueba (redirect a fake-accounts y vuelta), la home carga, y **cada link `/admin/...` del layout**
  (se leen del DOM, así sigue andando con la nav nueva) carga sin status ≥ 400, sin overlay de error y sin errores de consola.
- `viaje-rapido.spec.ts`, `facturar.spec.ts`, `seguros.spec.ts`: specs de las rutas nuevas (ya integradas, corren siempre;
  `fixmeSiNoExiste` queda en `fixtures.ts` para rutas futuras).
- `login.spec.ts`: `/admin/login` sin cookie, con cookie inválida y con sesión de una cuenta no autorizada responde 200 (sin loop).
- `pwa.spec.ts`: manifest (`start_url` /admin, standalone, íconos 192/512 + maskable), apple-touch-icon y metas de iPhone. Los locators son por rol/texto
  y tolerantes; si la UI final usa otros textos, ajustarlos ahí. El de viaje rápido verifica en la DB que se crearon 3 viajes
  a Córdoba de $1.400.000 vinculados a FC LOGISTICA SA (sin duplicar el cliente).
- Ruido de consola conocido: lista `RUIDO` en `e2e/fixtures.ts`.
- Reporte HTML: `npx playwright show-report e2e/.report`; trazas de fallas en `e2e/.results/`.

## Línea de base en `main` (351e4fd, 2026-12-05)

| Paso | Resultado |
|---|---|
| `npx prisma generate` | ok |
| `npx tsc --noEmit` | ok (0 errores) |
| `npx eslint .` | ok: **0 errores, 4 warnings** preexistentes: `app/admin/pagos/page.tsx:75` (no-unused-expressions), `app/api/facturas/import/route.ts:55` (`colIncludes` sin uso), `components/admin/AdminKeyboardProvider.tsx:4` (`SECTION_KEYS` sin uso), `components/footer.tsx:1` (`Link` sin uso) |
| `scripts/test-*.mts` (tsx) | ok: arca 19, comprobantes 36, liquidación 85, reportes 62, tarifas 45 checks |
| `next build` (DB local) | ok (44 páginas). Aviso: la convención `middleware.ts` está deprecada en Next 16 (usar `proxy.ts`) |
| `prisma/seed-migrate-clientes.mjs` | ok contra la DB local |
| e2e smoke (desktop + móvil) | ok: login, home y todas las secciones de la nav sin errores de consola |

### Problemas conocidos en main (no son regresiones)

1. ~~**`/admin/login` sin sesión válida entra en loop de redirect**~~ (arreglado en feat/pwa: el login se movió a
   `app/(acceso)/admin/login`, fuera del layout protegido; ver `e2e/login.spec.ts`) (307 a sí misma → ERR_TOO_MANY_REDIRECTS):
   `app/admin/layout.tsx` también envuelve a `app/admin/login/page.tsx` y redirige a `/admin/login` cuando no hay sesión.
   Pasa con cookie inválida/no autorizada y al volver del logout (`/api/auth/logout` → accounts → `/admin/login`). Por eso
   Playwright espera `/` (pública) para saber que el server está listo. Dueño: stream "inicio" (layout).
2. `/api/auth/logout` borra la cookie con `domain=.puntoindigo.com` y `secure`, así que en localhost no la borra; en local el
   logout lo hace fake-accounts.
3. ~~`middleware.ts` deprecado en Next 16~~ (migrado a `proxy.ts` en feat/pwa).
