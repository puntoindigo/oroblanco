# HANDOFF — TPR + GPS + ARCA | 2026-12-03

## Estado del sistema actual (lo que ya existe y funciona)

| Módulo | Estado | Notas |
|--------|--------|-------|
| Viajes CRUD | ✅ existe | Estados: PRESUPUESTO/PENDIENTE/EN_CURSO/FACTURADO/COBRADO/CANCELADO |
| Empleados / Choferes | ✅ existe | Legajo, categoría, fecha ingreso |
| Vehículos | ✅ existe | Patente, marca, modelo, ciaSeguro, activo |
| Clientes | ✅ existe | CUIT, empresa, historial |
| Gastos | ✅ existe | Por tipo, vinculado a viaje o vehículo |
| Pagos / Cheques CPD | ✅ existe | CMC7, fechaAcreditación |
| Facturas | ⚠️ parcial | Import CSV de ARCA OK. **Falta**: emisión directa via API |
| Documentos | ⚠️ parcial | Adjuntos genéricos. Falta: tipos TPR, vencimientos, EIR |
| EIR | ❌ no existe | A construir desde cero |
| GPS tiempo real | ❌ no existe | A construir desde cero |
| Habilitaciones TPR | ❌ no existe | Sync con DocUX a construir |

## Schema de prisma a agregar (decisiones tomadas)

```prisma
// Agregar al enum EstadoViaje:
EN_TPR         // camión operando en el puerto
EIR_RECIBIDO   // EIR digitalizado y ligado

// Agregar al model Viaje:
contenedorNum   String?
tipoContenedor  String?   // HK40, 20DV, 40HC, etc.
booking         String?
armador         String?   // MAERSK, MSC, HAPAG-LLOYD, etc.
buque           String?
voyageNum       String?
eirs            EIR[]
ubicacionLat    Float?    // última posición GPS conocida
ubicacionLng    Float?
ubicacionAt     DateTime?

// Modelo nuevo EIR:
model EIR {
  id              String    @id @default(cuid())
  numeroEIR       String    @unique
  fecha           DateTime
  movimiento      String    // ENTREGA_LLENO / RECEPCION_LLENO / ENTREGA_VACIO / RECEPCION_VACIO / etc.
  contenedorNum   String
  tipoContenedor  String?
  tara            Float?
  mgw             Float?
  armador         String?
  buque           String?
  voyageNum       String?
  booking         String?
  destino         String?
  mercaderia      String?
  precintos       String?
  observaciones   String?
  camionPatente   String?
  choferNombre    String?
  archivoUrl      String?   // foto original en Vercel Blob
  ocrRaw          Json?     // respuesta raw de Claude Vision
  viajeId         String?
  viaje           Viaje?    @relation(...)
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt
}

// Modelo nuevo BuqueTPR (escalas del puerto):
model BuqueTPR {
  id               String    @id @default(cuid())
  escala           Int       @unique
  nombre           String
  servicio         String?
  eta              DateTime?
  ets              DateTime?
  aperturaStacking DateTime?
  cierreStacking   DateTime?
  estado           String    // Programado / Operando / Terminado
  createdAt        DateTime  @default(now())
  updatedAt        DateTime  @updatedAt
}

// Modelo nuevo para GPS:
model UbicacionChofer {
  id         String    @id @default(cuid())
  viajeId    String
  viaje      Viaje     @relation(...)
  lat        Float
  lng        Float
  timestamp  DateTime  @default(now())
  // índice en viajeId + timestamp para query eficiente
}
```

## Rutas API a crear

```
POST /api/eir/ocr            → recibe foto → llama Claude Vision → retorna campos parseados
POST /api/eir                → crea registro EIR (autenticado)
GET  /api/eir                → lista EIRs (autenticado)
GET  /api/eir/[id]           → detalle
PUT  /api/eir/[id]           → update (autenticado)

GET  /api/tpr/buques         → retorna BuqueTPR de la BD
POST /api/tpr/buques/sync    → scrapea TPR Online (público, sin auth) y actualiza BD

POST /api/gps/ping           → chofer envía lat/lng (token de viaje en header)
GET  /api/gps/[viajeId]      → admin obtiene posición actual y recorrido
```

## Páginas y componentes a crear/modificar

```
Modificar:
  - prisma/schema.prisma           → agregar todo lo de arriba
  - lib/constants.ts               → EN_TPR + EIR_RECIBIDO en ESTADO_VIAJE_LABELS/COLORS
  - components/admin/viaje-form.tsx → campos nuevos: contenedor, booking, armador, buque, voyageNum
  - components/admin/sidebar.tsx   → agregar "EIRs" (I) + "TPR" (T) al nav
  - app/admin/viajes/[id]/page.tsx → incluir EIRs del viaje + mapa GPS

Crear:
  - app/admin/eirs/page.tsx           → lista de todos los EIRs
  - app/admin/eirs/nuevo/page.tsx     → subir foto EIR (admin)
  - components/admin/eir-upload.tsx   → componente compartido de upload
  - components/admin/gps-map.tsx      → mapa con posición del chofer
  - app/chofer/[token]/page.tsx       → mobile: compartir ubi + subir EIR (SIN autenticación)
  - app/api/eir/ocr/route.ts
  - app/api/eir/route.ts
  - app/api/eir/[id]/route.ts
  - app/api/tpr/buques/route.ts
  - app/api/tpr/buques/sync/route.ts
  - app/api/gps/ping/route.ts
  - app/api/gps/[viajeId]/route.ts
```

## Decisiones de arquitectura (tomadas)

1. **AI OCR**: Claude claude-sonnet-4-6 vía `ia.puntoindigo.com` (OmniRoute gateway). No gastar API Anthropic directa. Ver memoria `ia-gateway-secrets.md` para las vars.
2. **File storage para fotos de EIR**: Vercel Blob (`@vercel/blob`). `put(filename, buffer, { access: 'public' })`. Token en env `BLOB_READ_WRITE_TOKEN`.
3. **GPS tracking**: polling cada 30s desde el celular del chofer. Endpoint `/api/gps/ping` con `Bearer <tokenViaje>`. El token se genera al crear el viaje y se guarda en `Viaje.trackingToken`.
4. **TPR buques scraping**: fetch del HTML público `es.tpr.com.ar/TPR.Online/Default.aspx`, parsear tabla con regex/cheerio. Sin Playwright, sin auth.
5. **DocUX sync**: Playwright en marketing-1 (se hace en Fase 2, no ahora). Fase 1 solo EIR + GPS.
6. **URL del chofer**: `/chofer/[trackingToken]` — sin login, token único por viaje. Dos funciones: (a) activar GPS, (b) subir foto EIR.
7. **Mapa admin**: Leaflet.js (open source, sin costo). OSM tiles.
8. **EIR scraping TPR**: NO existe portal digital de EIRs en TPR. Solo foto → OCR.

## Datos de empresa en TPR (relevados)

- **CUIT**: 30718188403
- **Razón social**: TRANSPORTE Y LOGISTICA ORO BLANCO S.A.S.
- **Usuario DocUX**: oroblancotyl@gmail.com
- **Choferes**: LEZCANO PEDRO (DNI 17519468), TORRES HECTOR DANIEL (DNI 25982451), TORRES CRISTIAN ALEJANDRO (DNI 40826331)
- **Vehículos**: OAY876 (tractor), EKS320/OUZ236 (chasis), GVV817/NBU782/AG990WS/AI492EU (acoplados)

## Restricciones de seguridad críticas

- **NUNCA mandar mails en nombre de Diego o de Oro Blanco**
- Credenciales TPR (DocUX) → OS keychain en marketing-1, no en .env
- Certificado ARCA (Fase 3) → Vercel env, no en repo
- GPS tokens → expiran cuando el viaje cambia a FACTURADO o posterior

## Orden de implementación para Fase 1

1. `prisma/schema.prisma` — agregar EIR + BuqueTPR + UbicacionChofer + campos en Viaje + nuevos estados
2. `npx prisma migrate dev --name feat-eir-gps-tpr`
3. `lib/constants.ts` — colores/labels de EN_TPR + EIR_RECIBIDO
4. `app/api/eir/ocr/route.ts` — OCR con ia.puntoindigo.com
5. `app/api/eir/route.ts` + `app/api/eir/[id]/route.ts`
6. `app/api/tpr/buques/route.ts` + `.../sync/route.ts`
7. `app/api/gps/ping/route.ts` + `app/api/gps/[viajeId]/route.ts`
8. `components/admin/eir-upload.tsx`
9. `components/admin/gps-map.tsx`
10. `app/chofer/[token]/page.tsx`
11. Extender `viaje-form.tsx` con campos nuevo
12. `app/admin/eirs/` pages
13. Sidebar — agregar EIRs + TPR
14. Viaje detail — incluir sección EIRs + mapa GPS

## Env vars a agregar al proyecto

```
# Vercel Blob (para fotos EIR)
BLOB_READ_WRITE_TOKEN=

# Gateway IA para OCR
IA_GATEWAY_URL=https://ia.puntoindigo.com
IA_GATEWAY_KEY=        # ver ia-gateway-secrets.md en memoria

# GPS tracking key
GPS_SIGNING_SECRET=    # 32+ bytes random para firmar tokens de viaje

# TPR (Fase 2)
TPR_DOCUX_EMAIL=oroblancotyl@gmail.com
TPR_DOCUX_PASSWORD=    # solo en marketing-1, NO en Vercel
```

## Link al plan completo
Artifact visión del sistema: https://claude.ai/artifact/GM1nVHtxYqtUTa5i2mudSs
Plan técnico detallado: (ver slug 1ba91773-83f8-431f-9edf-7bb042dabc6e)

---

## Progreso Fase 1 — backend (2026-12-03, sesión 2) — SIN COMMITEAR

Hecho (pasos 1, 3–7 del orden de arriba):
- `prisma/schema.prisma`: estados `EN_TPR`/`EIR_RECIBIDO`; campos de contenedor + `trackingToken @unique`
  + última ubicación en `Viaje`; modelos `EIR`, `BuqueTPR`, `UbicacionChofer`.
  **No se corrió `migrate dev`**: el proyecto no usa migraciones; el build de Vercel hace
  `prisma db push`, así que el schema se aplica solo al deployar (todos los cambios son aditivos/nullable).
- Desvíos del plan: `EIR.numeroEIR` y `EIR.contenedorNum` son opcionales (el OCR del chofer puede no
  leerlos); `EIR` suma `origen` (admin|chofer) y `revisado`; `BuqueTPR` suma `viaje` (voyage) y
  `vencimientoForzoso` (columnas reales de TPR); `UbicacionChofer` suma `precision`.
- `lib/eir.ts` (OCR vía `ia.puntoindigo.com/api/v1/vision`, parseo/normalización, upload a Blob),
  `lib/tpr.ts` (scraper, probado contra el HTML real: 20 escalas), `lib/tracking.ts` (tokens del chofer).
- Rutas: `/api/eir/ocr`, `/api/eir`, `/api/eir/[id]`, `/api/tpr/buques`, `/api/tpr/buques/sync`,
  `/api/gps/ping`, `/api/gps/[viajeId]`. `/api/viajes` POST/PATCH aceptan los campos de contenedor;
  POST y "duplicar" generan `trackingToken` (duplicar antes copiaba todo → habría chocado con el unique).
- Token del chofer: random 24 bytes guardado en la DB (no hace falta `GPS_SIGNING_SECRET`). Viajes viejos
  lo obtienen al abrir `GET /api/gps/[viajeId]`, que devuelve `linkChofer`.

Env vars que faltan en Vercel (nombres del ecosistema, no los del plan original):
- `IA_API_SECRET` (mismo valor que admin; ver memoria `ia-gateway-secrets`). `IA_API_URL` opcional.
- `BLOB_READ_WRITE_TOKEN` (conectar un Blob store). Sin él, el OCR anda pero no guarda la foto.
- `CRON_SECRET` si se programa `/api/tpr/buques/sync` (acepta GET/POST con `Bearer $CRON_SECRET`).

Pendiente Fase 1 (UI, pasos 8–14): eir-upload, gps-map (Leaflet), `/chofer/[token]`, campos en
viaje-form, páginas `/admin/eirs`, sidebar, detalle de viaje. Scraper: solo lee la página 1 de TPR.

## Sesión 3 (2026-12-03) — UI Fase 1 + integración IA con botón — SIN COMMITEAR (oroblanco ni ia)

- UI hecha: `/admin/eirs` (lista, nuevo con OCR, detalle/revisión con foto), `/admin/tpr` (+ botón sync),
  `/chofer/[token]` (GPS cada 30 s + foto EIR), mapa Leaflet y EIRs en el detalle de viaje, campos de
  contenedor en el form, sidebar (I = EIRs, T = TPR) e `/admin/integraciones`.
- Vercel (oroblanco): Blob store privado `oroblanco-eirs` (gru1) conectado; `CRON_SECRET` cargado;
  `vercel.json` programa `/api/tpr/buques/sync` cada 6 h. Las fotos se sirven por `/api/eir/[id]/foto` (auth).
- `IA_API_SECRET` en Vercel quedó con un valor VIEJO (el de admin/.env, el gateway da 401): borrarlo.
  El código prueba primero la clave de la DB y salta las que dan 401, así que no bloquea.
- IA con botón: en `ia` hay site keys por proyecto + `/connect` + `/api/v1/site-keys/whoami`
  (sin commitear en /home/diego/projects/ia). Tras deployar ia: /admin/integraciones → "Conectar IA"
  → Autorizar en ia → la clave vuelve cifrada a la tabla `ConfigSecreto`.

## Sesión 4 (2026-12-03 ~05:30 UTC)
- Deployado y probado en prod: d1264ad (negocio completo + SSO dominio propio + fixes de seguridad), c6e327e (sin mails, sin nodemailer, ESLint 0 errores). security:check TODO EN VERDE.
- ia c2c3701: site keys solo para inferencia, site_id forzado desde la clave, /connect con Origin y allowlist explícita.
- Vercel env nuevas: CONFIG_ENCRYPTION_KEY (dev distinta), BLOB_STORE_ID (Blob vía OIDC, probado).
- ARCA producción solo con ARCA_PRODUCCION_HABILITADA=1 (no cargada; la carga Diego).
- Rondas horarias autónomas programadas 06:17–10:17 UTC (03–07 AR) con reglas: nada de WA/mail, nada de ARCA prod.

### Ronda horaria 1 (06:28 UTC)
- Estado: prod READY (c6e327e), smoke OK (/ 200, /admin 307, ping 401). ia c3181bb: arreglado "Origen no permitido" en Conectar IA.
- Lanzados: (A) rediseño UI/navegación admin + dashboard + components/ui; (B) importación facturas emitidas (FECompConsultar, solo homologación) y recibidas (Mis Comprobantes) con conciliación, cuenta corriente/cobranzas, archivos de documentos en Blob, aviso enTerminal en /chofer.
- Pendiente: integrar, revisión de seguridad del diff, build, push (al terminar los agentes o en la próxima ronda).
- Ronda 1 integrada y subida: c9075cf (rediseño UI/navegación + dashboard, importación facturas emitidas/recibidas, cuenta corriente con cobros, archivos de documentos en Blob, aviso enTerminal). Revisión de seguridad: 0 críticos/altos; aplicados los medios (lock en cobros, dedupe emitidas) y bajos (CSV injection, CSP sandbox PDF, href vencimientos, importador viejo alineado). Deploy READY, smoke OK.
- Pendiente: restilar formularios/detalles, Operaciones internas, Integraciones y Usuarios; probar sincronización ARCA en homologación cuando haya certificado; no se pudo correr migrate diff local (URL de DB sensible).

### Ronda horaria 2 (07:27 UTC)
- Estado: prod READY (c9075cf), smoke OK. Nada nuevo para integrar de la ronda anterior (ya subido).
- Lanzados: (A) restilado de formularios, detalles, Operaciones, Integraciones, Usuarios, cuenta corriente e importación + entradas de menú Mantenimiento/Liquidaciones; (B) mantenimiento de flota y liquidación de choferes (modelos nuevos aditivos, APIs, recibo imprimible).
- Pendiente: integrar, revisión de seguridad, build, push.
- Ronda 2 integrada y subida: a2f65e9 (mantenimiento de flota + alertas en inicio, liquidaciones de choferes, restilado de formularios/detalles/Operaciones/Integraciones/Usuarios). Revisión de seguridad: 0 críticos/altos; aplicados: viaje liquidado no cambia de chofer/estado/precio-pagado, Mantenimiento onDelete Restrict, 409 al borrar camión/empleado con historial. Se restauró el botón wa.me ("Abrir en WhatsApp", solo abre el WA del usuario). Deploy READY, smoke OK.
- Pendiente (bajos): bloquear editar/borrar gastos vinculados a liquidación/mantenimiento o conciliados; pagar liquidación con recálculo; requireSession() por página; adelantos automáticos (Gasto.empleadoId); kmActual en ficha del vehículo.

### Ronda horaria 3 (08:28 UTC)
- Estado: prod READY (a2f65e9), smoke OK. Nada pendiente de integrar.
- Lanzados: (A) integridad: gastos vinculados protegidos, pagar liquidación recalcula, adelantos automáticos (Gasto.empleadoId), kmActual en ficha, requireSession por página, log de borrados; (B) circuito de presupuestos: tarifario, bandeja con precio sugerido, confirmar→viaje / descartar, cotización imprimible, endpoint público endurecido con anti-spam.
- Ronda 3 integrada y subida: 3c5126c (presupuestos + tarifario + cotización imprimible; endpoint público endurecido con anti-spam atómico; gastos vinculados protegidos; adelantos automáticos; pagar recalcula; kmActual; requireSession). Revisión: 0 críticos/altos; aplicados M1 (vincular cliente solo por CUIT), M2/M3 (teléfono normalizado + advisory lock), salt obligatoria en prod (IP_HASH_SALT cargada en Vercel), índice Viaje.createdAt, cotizar con guarda de estado, requireSession en inicio. Deploy READY, smoke OK.
- Pendiente: regla de rate limit en Vercel Firewall para /api/presupuesto (opcional), pantalla de edición de gastos, listar adelantos en detalle de liquidación, borrar blob al borrar EIR/pesada, revisar textos de la cotización imprimible (validez 7 días, datos de empresa).

### Ronda horaria 4 (09:27 UTC)
- Estado: prod READY (3c5126c), smoke OK. Nada pendiente de integrar.
- Lanzados: (A) edición de gastos, adelantos en detalle/recibo de liquidación, borrar blob de EIR/pesada, restilado mobile de /chofer; (B) Reportes: libro IVA ventas/compras con CSV seguro, resumen mensual imprimible, export de viajes.
- Ronda 4 integrada y subida: 53f7223 (reportes: libro IVA + resumen mensual + export viajes; edición de gastos; adelantos en recibo de liquidación; borrar blob de EIR/pesada; /chofer mobile). Revisión: 0 críticos/altos; aplicado M1/M2/B4 con esUrlBlob parseando la URL (host exacto, sin query/hash/..). Deploy READY, smoke OK.
- Pendiente (bajos): fila de ajuste en recibo si adelantos editados a la baja; CUIT como texto en CSV para Excel; cachear listarCuentas en resumen; que POST /api/eir y /api/pesadas no acepten archivoUrl arbitraria del cliente.

## Ronda 5 (última, 10:47 UTC / 07:47 AR)
- Sin cambios de código nuevos: quedaban 13 min para las 8 AR, no se lanzaron agentes para no dejar trabajo a medio integrar.
- Producción = 53f7223, deploy READY. Smoke test en https://www.transporteoroblanco.com: / 200, /admin 307 → login de accounts, /api/gps/ping 401, /api/reportes/{iva,resumen} 401.
- Verificado: POST /api/eir y /api/pesadas ya filtran archivoUrl con esUrlBlob (store propio + carpeta) → ese pendiente queda cerrado.
- Nota: oroblanco.com.ar NO es este sitio (es un WordPress ajeno); los dominios propios son transporteoroblanco.com (redirige a www) y oroblanco.puntoindigo.com.
- Pendientes menores: fila de ajuste en el recibo si se editan adelantos a la baja; CUIT como texto en CSV para Excel; cache de listarCuentas en el resumen; rate limit opcional en Vercel Firewall para /api/presupuesto.
- Para Diego: Conectar IA en /admin/integraciones; cargar certificado ARCA de homologación y probar la sincronización; revisar textos de la cotización (validez 7 días, datos de la empresa); probar los flujos logueado (no hubo navegador automatizado: playwright MCP no conecta).

## Documentos de vehículos con IA (4b5b4de oroblanco, 6df70f3 ia)
- Ficha del vehículo (/admin/vehiculos/[id]/editar): estado del seguro + panel Documentación con lector IA (póliza, recibo de seguro, VTV, cédula; PDF/JPG/PNG ≤ 4 MB, IA lee hasta 3 MB).
- /admin/documentos/leer: mismo lector con elección de vehículo (reconoce por dominio) o alta de vehículo nuevo.
- APIs: POST /api/vehiculos/documentos/leer (sube a Blob documentos/ + IA, no crea nada) y …/confirmar (Documento + update/alta de Vehiculo en transacción; archivoUrl validado con esUrlBlob).
- Schema aditivo: Documento.emisor, Documento.numero. DELETE de documento solo borra el blob si nadie más lo usa.
- ia /api/v1/vision acepta application/pdf; ws actualizado (GHSA-37g9-w4hg-h9qr).
- Sin probar con un archivo real (requiere sesión). Si se cancela tras leer, el archivo queda huérfano en Blob (menor).

## Vehículos y Documentos (a5be9ea, dcc676a)
- Vehículos: buscador + filtros (compañía, estado seguro, activo, tipo) + orden por columna; borrar solo desde la ficha (escribir patente; 409 si hay historial; borra sus documentos).
- Documentos: explorador con buscador (sinónimos + textoBusqueda de la IA), descargar/compartir/ver, subida múltiple con clasificación IA (POST /api/documentos/subir), edición rápida. Tipos nuevos: art, f931, constancia_arca, seguro_carga, habilitacion_empresa, dni, alta_temprana.
- Comparación TPR vs admin: falta EKS320 en admin; AA269KT, MKP987, AG013EL no están en TPR (AA269KT entra a la terminal según EIR).
- Pendiente: los docs de empresa con vencimiento (ART, seguro de carga) no salen en /admin/vencimientos (solo chofer/vehículo); sí en el filtro "Vencidos / por vencer" de Documentos.

## 9d580d3 — chofer asignado, tarjeta TPR en ficha, ventanas de aviso unificadas
- `Empleado.vehiculoId` (aditivo, onDelete SetNull) + `Vehiculo.choferes`. Select en empleado-form (alta/edición), columna Vehículo en la lista de empleados, bloque "Chofer asignado" en la ficha del vehículo.
- Ficha vehículo: `estado-tpr.tsx` guarda al elegir (PATCH {tpr}); muestra último EIR como evidencia. El form de edición ya no manda `tpr`.
- `seguro_vida` 90→30 d y `art` 10→30 d; chip de documentos muestra días restantes si no está vigente.

## 9031858 + c2452eb — CBU/alias empleados; compañía de seguro unificada
- `Empleado.cbu`/`alias` (aditivos), validación en `lib/cuenta-bancaria.ts`. `components/ui/copiable.tsx` en lista de empleados y liquidación.
- Lista de vehículos mostraba emisor de la última póliza; ficha mostraba `ciaSeguro`. Ahora ambas muestran `ciaSeguro` (fallback póliza) y avisan `companiaPoliza` si difiere. `sincronizarCiaSeguro()` en todas las altas/ediciones/bajas de docs seguro_vehiculo.

## debed69 + 7dc9f85 — sync DocUX → estado TPR (Marketing / marketing-1)
- DocUX API: `https://docs.tpr.com.ar:2001/DocUXApi/api/DocumentacionesRequeridas/getGestionDocsRequeridas` (POST {Periodo:{Mes,Año,EntidadId:15725}, IncluirDocumentacionAprobada}). Entidad Oro Blanco = 15725. Filas con `VehiculoPatente` + `Archivo.EstadoDenominacion`/`FechaVencimiento`.
- Credenciales en Administrador de credenciales de Windows: `oroblanco-docux` (DocUX) y `oroblanco-docux-sync` (= `TPR_SYNC_SECRET` en Vercel prod).
- Tarea Windows "Oro Blanco - sync DocUX" diaria 07:30 → `scripts/docux/sync-programado.sh`; log `~/.local/share/oroblanco-docux/sync.log`.
- Primer sync: 9 cambios; MKP987/AG013EL quedaron "falta alta" porque no estaban marcados `no_va` (el usuario dijo que no entran a TPR: marcarlos a mano).
- Pendiente: DocUX también trae docs de empresa (ART, SVO) y de choferes (licencia, Inducción Obligatoria Anual pendiente para LEZCANO y TORRES HECTOR); no se sincronizan todavía.

## 1b7f3a2 — pago del seguro + docs de choferes/empresa desde DocUX
- Seguro "al día" = póliza vigente Y pago al día (tipo `pago_seguro` o `Vehiculo.seguroPagoHasta` confirmado a mano en la ficha). Estados nuevos: sin_pago / impago.
- Sync DocUX manda `documentos` (empresa + personas, vinculadas a Empleado por DNI/nombre) y `polizaVence`; Vencimientos los muestra como "TPR · …". Respuesta trae `control` de seguros (se imprime en sync.log).
- AA269KT: existe en el registro general de TPR (Id 25412) pero NO está asociado a Oro Blanco (getEntidadesVehiculos/15725 lista 7) → "falta alta" correcto.
- Primer sync: todos los vehículos "falta comprobante de pago" (no había recibos como pago_seguro); AG013EL sin póliza.

## ec875f0 — cupones vs pagos del seguro; ficha por patente
- `cupon_seguro` (vencimiento = vto de la cuota; un archivo con N cupones → N documentos, mismo archivo) y `pago_seguro` (fecha = día de pago). `aplicarPagos` cancela cuotas FIFO (con monto, todas las que alcance). Estados: impago / sin_cupones. `Vehiculo.seguroPagoHasta` (campo viejo) se toma como un pago declarado ese día.
- Ficha: /admin/vehiculos/<PATENTE>; /admin/vehiculos/<id>[/editar] redirige.
- Los cupones subidos antes quedaron como pago_seguro: el usuario los reclasifica desde la ficha (“¿Algún documento del seguro quedó mal clasificado?”).
