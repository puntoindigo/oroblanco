# Estado — Oro Blanco

**Actualizado:** 2026-12-05 · Producción: https://www.transporteoroblanco.com/admin

## Qué hay en producción

| Área | Qué hace | Dónde |
|---|---|---|
| Inicio | Viajes en curso con botón "siguiente estado"; pendientes como cantidades (sin montos) | `/admin` |
| Navegación | 4 secciones (Viajes · Flota · Plata · Papeles), barra inferior con micrófono en el celular, PWA instalable | `lib/admin-nav.ts`, `app/manifest.ts` |
| Viajes | Número `V-0001`, buscador por número, alta por voz o pegando el WhatsApp, regla "Flete a/desde/local", alta de cliente por CUIT | `/admin/viajes`, `/admin/viajes/rapido` |
| Por facturar | Agrupado por cliente con provincia de origen, "Copiar pedido" para la contadora, planilla CSV, adjuntar PDF emitido (lectura con IA) | `/admin/facturar` |
| Plata | Facturado / Cobrado / Por cobrar / Gastos por período, filtros en chips | `/admin/plata` |
| Gastos | Foto del ticket → confirmar → guardado, concilia con factura recibida de ARCA | `/admin/gastos` |
| Seguros | Semáforo por vehículo y chofer (ART y AP), planilla para la productora | `/admin/flota/seguros` |
| Celulares | Alta por QR de un solo uso, instalación, permiso de GPS, asignación a camión/chofer, envío de ubicación | `/admin/flota/celulares`, `/alta/[codigo]`, `/celular` |
| Preguntar | Consultas de solo lectura ("¿qué falta facturar?") con voz | `/admin/preguntar` |

## Datos

- 2026-12-05: cargados los datos reales (facturas emitidas y recibidas de ARCA desde 2025-11, clientes, choferes,
  camiones, 18 viajes con origen/destino) con `scripts/importar-reales.mjs`.
- Los viajes "Sin registrar → Sin registrar" (los creaba el seed en cada deploy hasta 2026-12-05) se **archivan**
  con `scripts/archivar-placeholders.mjs`: no aparecen en operación, sus facturas siguen contando en Plata.
- 53 facturas emitidas (0001-101 a 142 y 152 a 163) no tienen origen/destino. Con sus PDFs o la planilla de ventas
  de esos meses se completan solas con la regla de fletes.

## Limitaciones conocidas

- GPS de los celulares: solo con la app abierta y pantalla encendida (Wake Lock). Para segundo plano hace falta app nativa.
- Dictado: en la PWA instalada de iPhone Safari puede no permitirlo; la app sugiere el micrófono del teclado.
- Razón social automática por CUIT: requiere asociar en ARCA los servicios de constancia/padrón al certificado.

## Pendientes del dueño

- [ ] Escanear el QR de WhatsApp (vorum-wa sin vincular desde 2026-12-02).
- [ ] Cambiar la contraseña de la base Neon (se compartió en una sesión el 2026-12-05).
- [ ] Dar de alta los celulares de los camiones y probar dictado y GPS en un iPhone y un Android reales.
- [ ] Conseguir PDFs o planilla de ventas de las facturas sin origen/destino.
- [ ] Opcional: asociar servicios de padrón en ARCA.

## Próximos pasos (plan)

1. Roles: cuentas con y sin acceso a Plata (`puedeVerPlata`): ocultar Plata en el menú, proteger las APIs de Plata y `/admin/clientes`.
2. Cobros: cargar los eCheqs del reporte del banco como pagos y conciliar con facturas.
3. Pulido móvil: pestaña "Celulares" visible sin deslizar, patente repetida en la tarjeta del celular.
4. GPS en segundo plano (evaluar wrapper nativo) si el uso real lo pide.
5. Seguridad: ver `docs/historial/` y la bitácora para lo ya revisado.
