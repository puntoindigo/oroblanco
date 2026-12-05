# Bitácora — Oro Blanco

Registro cronológico de lo hecho, desde cualquier lugar de trabajo (Mac o marketing-1). Entrada nueva arriba.
Formato: fecha y hora · **Hecho** · **Devolución** (problemas encontrados) · **Mejora** · **Plan**.

## 2026-12-05 — 09:30

- **Hecho:** producción con archivo de viajes y montos solo en Plata (`lib/permisos.ts`). Los 59 viajes
  "Sin registrar" quedaron archivados (19 activos). Cliente duplicado por CUIT unificado (3 viajes y 7 pagos movidos
  al registro con razón social real) y seed corregido para que no lo vuelva a crear. Copia de marketing-1 al día;
  oroblanco agregado a `~/projects/docs/actividad-reciente.md` de marketing-1.
- **Pendiente técnico:** ocultar Plata en el menú y proteger las APIs de Plata con `puedeVerPlata` cuando haya roles;
  `/admin/clientes` muestra saldos.

## 2026-12-05 — mañana

- **Hecho:** número de viaje `V-0001` (75 viajes numerados por fecha de alta), regla "Flete a/desde/local",
  carga de datos reales (193 cambios, verificado idempotente), micrófono habilitado (el header Permissions-Policy lo
  bloqueaba), botones Detener/Cancelar del dictado, marca "ORO BLANCO" siempre visible, sin datos de ejemplo en ninguna
  pantalla, archivo de viajes "Sin registrar" y montos solo en Plata. Documentación unificada Mac / marketing-1.
- **Devolución:** un `npx vercel` suelto (comando partido al pegar) desplegó una rama vieja como preview y su
  `db push --accept-data-loss` borró la tabla Dispositivo y la columna Gasto.comprobanteUrl; se restauró redeployando
  `main` (estaban vacías: sin pérdida). Regla agregada en CLAUDE.md.
- **Plan:** ver `docs/ESTADO.md`.

## 2026-12-04/05 — noche (equipo de agentes, controles cada 30 min)

- **Hecho:** rediseño completo publicado: inicio y navegación en 4 secciones, alta de viaje por voz, por facturar,
  seguros, plata, gastos con foto, asistente de consulta, PWA, celulares (alta por QR, GPS), alta de cliente por CUIT,
  QA local (Postgres embebido + Playwright). Revisión de código con 13 hallazgos corregidos. Seed que creaba viajes
  "Sin registrar" en cada build desactivado.
- **Devolución:** límite de uso de la API cortó a los agentes entre 02:13 y 05:50; e2e fallaban por specs escritos
  antes de las pantallas (corregidos); login de `/admin/login` en loop (corregido).
- **Mejora:** chequeo de Origin acepta dominios de prod y previews; `middleware.ts` → `proxy.ts`.

## 2026-12-03 — marketing-1

- Plan TPR + GPS + ARCA: ver `docs/historial/2026-12-03-HANDOFF-tpr-gps-arca.md`.
