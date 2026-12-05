// Datos de prueba para la DB local de QA. Todo es inventado (CUITs con dígito verificador válido pero
// ficticios). Borra todo y vuelve a cargar: solo corre contra la DB local (assertLocal).
// Las fechas son relativas a hoy, así los semáforos (seguros, vencimientos) dan siempre lo mismo.
import { PrismaClient } from "@prisma/client";
import { ADMIN_EMAIL, appEnv, assertLocal } from "./env.mjs";

const env = appEnv();
assertLocal(env.POSTGRES_PRISMA_URL);
const prisma = new PrismaClient({ datasources: { db: { url: env.POSTGRES_PRISMA_URL } } });

const DIA = 86_400_000;
const hoy = new Date();
hoy.setUTCHours(12, 0, 0, 0);
const dias = (n) => new Date(hoy.getTime() + n * DIA);

/** CUIT con dígito verificador correcto a partir de prefijo (2) + DNI (8). */
function cuit(prefijo, dni) {
  const base = `${prefijo}${String(dni).padStart(8, "0")}`;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const s = [...base].reduce((acc, d, i) => acc + Number(d) * pesos[i], 0);
  let dv = 11 - (s % 11);
  if (dv === 11) dv = 0;
  if (dv === 10) dv = 9;
  return `${prefijo}-${String(dni).padStart(8, "0")}-${dv}`;
}

async function limpiar() {
  // Orden por dependencias (hijos primero).
  await prisma.pagoFactura.deleteMany();
  await prisma.ubicacionChofer.deleteMany();
  await prisma.eIR.deleteMany();
  await prisma.ticketPesada.deleteMany();
  await prisma.documento.deleteMany();
  await prisma.factura.deleteMany();
  await prisma.mantenimiento.deleteMany();
  await prisma.gasto.updateMany({ data: { liquidacionAdelantoId: null } });
  await prisma.viaje.updateMany({ data: { liquidacionId: null } });
  await prisma.liquidacion.deleteMany();
  await prisma.gasto.deleteMany();
  await prisma.viaje.deleteMany();
  await prisma.pago.deleteMany();
  await prisma.empleado.deleteMany();
  await prisma.vehiculo.deleteMany();
  await prisma.cliente.deleteMany();
  await prisma.tarifa.deleteMany();
  await prisma.adminUser.deleteMany();
}

async function main() {
  await limpiar();

  await prisma.adminUser.create({ data: { email: ADMIN_EMAIL, addedBy: "seed-qa" } });

  // ── Clientes ──────────────────────────────────────────────────────────────
  const clientesData = [
    { key: "fc", nombre: "FC LOGISTICA SA", empresa: "Fc Logística", cuit: cuit("30", 71234567), condicionIva: "RI", email: "operaciones@fc.test", tel: "5493415550101" },
    { key: "agro", nombre: "AGROPAMPA SRL", empresa: "Agropampa", cuit: cuit("30", 70888111), condicionIva: "RI", email: "admin@agropampa.test", tel: "5493415550102" },
    { key: "cerealera", nombre: "CEREALERA DEL LITORAL SA", empresa: "Cerealera del Litoral", cuit: cuit("30", 69555222), condicionIva: "RI", tel: "5493425550103" },
    { key: "perez", nombre: "PEREZ JUAN CARLOS", cuit: cuit("20", 25333444), condicionIva: "MONOTRIBUTO", tel: "5493415550104" },
  ];
  const cli = {};
  for (const { key, ...data } of clientesData) cli[key] = await prisma.cliente.create({ data });

  // ── Vehículos ─────────────────────────────────────────────────────────────
  const vehData = [
    { key: "t1", patente: "AE123BC", marca: "Scania", modelo: "R450", anio: 2019, tipo: "Tractor", ciaSeguro: "La Segunda", kmActual: 412000, tpr: "habilitado" },
    { key: "t2", patente: "AD456FG", marca: "Mercedes-Benz", modelo: "Actros 2046", anio: 2018, tipo: "Tractor", ciaSeguro: "Sancor Seguros", kmActual: 523000, tpr: "habilitado" },
    { key: "t3", patente: "MKP987", marca: "Ford", modelo: "Cargo 915 E", anio: 2013, tipo: "Camión Caja Metálica", ciaSeguro: "Federación Patronal", kmActual: 288000, tpr: "no_va" },
    { key: "t4", patente: "AF789HJ", marca: "Iveco", modelo: "Stralis 490", anio: 2021, tipo: "Tractor", ciaSeguro: null, kmActual: 150000, tpr: "pendiente" },
    { key: "s1", patente: "AB111CD", marca: "Helvética", modelo: "Portacontenedor 40'", anio: 2017, tipo: "Semirremolque", ciaSeguro: "La Segunda" },
    { key: "s2", patente: "AC222DE", marca: "Sola y Brusa", modelo: "Portacontenedor 20/40'", anio: 2020, tipo: "Semirremolque", ciaSeguro: "Sancor Seguros" },
  ];
  const veh = {};
  for (const { key, ...data } of vehData) veh[key] = await prisma.vehiculo.create({ data });

  // ── Choferes (3) con vehículo asignado ───────────────────────────────────
  const chData = [
    { key: "torres", legajo: "5", nombre: "Cristian Alejandro", apellido: "Torres", cuit: cuit("20", 30111222), vehiculoId: veh.t3.id, fechaIngreso: dias(-450), alias: "torres.cristian.mp" },
    { key: "gomez", legajo: "7", nombre: "Marcelo", apellido: "Gómez", cuit: cuit("20", 27444555), vehiculoId: veh.t1.id, acopladoId: veh.s1.id, fechaIngreso: dias(-900), cbu: "0110599520000012345678" },
    { key: "diaz", legajo: "9", nombre: "Sergio Daniel", apellido: "Díaz", cuit: cuit("20", 32666777), vehiculoId: veh.t2.id, acopladoId: veh.s2.id, fechaIngreso: dias(-200) },
  ];
  const ch = {};
  for (const { key, ...data } of chData) {
    ch[key] = await prisma.empleado.create({ data: { ...data, cct: "40/89", categoria: "Conductor 1ra Cat", activo: true } });
  }

  // ── Seguros de vehículos: pólizas, cupones y pagos (para el semáforo) ────
  const docs = [];
  const poliza = (v, cia, numero, desde, hasta) =>
    docs.push({ tipo: "seguro_vehiculo", nombre: `Póliza ${cia} ${v.patente}`, vehiculoId: v.id, emisor: cia, numero, fecha: dias(desde), vencimiento: dias(hasta), monto: null });
  const cupon = (v, cia, n, vence, monto) =>
    docs.push({ tipo: "cupon_seguro", nombre: `Cupón ${n} ${cia} ${v.patente}`, vehiculoId: v.id, emisor: cia, numero: String(n), vencimiento: dias(vence), monto });
  const pago = (v, cia, fecha, monto) =>
    docs.push({ tipo: "pago_seguro", nombre: `Pago seguro ${v.patente}`, vehiculoId: v.id, emisor: cia, fecha: dias(fecha), monto });

  // t1: al día (póliza vigente, cuotas pagas, próxima en 20 días)
  poliza(veh.t1, "La Segunda", "LS-0099123", -120, 245);
  cupon(veh.t1, "La Segunda", 1, -100, 185000);
  cupon(veh.t1, "La Segunda", 2, -70, 185000);
  cupon(veh.t1, "La Segunda", 3, -40, 185000);
  cupon(veh.t1, "La Segunda", 4, -10, 185000);
  cupon(veh.t1, "La Segunda", 5, 20, 185000);
  pago(veh.t1, "La Segunda", -102, 185000);
  pago(veh.t1, "La Segunda", -72, 185000);
  pago(veh.t1, "La Segunda", -41, 185000);
  pago(veh.t1, "La Segunda", -12, 185000);
  // t2: impago (dos cupones vencidos sin pagar)
  poliza(veh.t2, "Sancor Seguros", "SS-55443322", -150, 215);
  cupon(veh.t2, "Sancor Seguros", 1, -120, 210000);
  cupon(veh.t2, "Sancor Seguros", 2, -90, 210000);
  cupon(veh.t2, "Sancor Seguros", 3, -60, 210000);
  cupon(veh.t2, "Sancor Seguros", 4, -30, 210000);
  pago(veh.t2, "Sancor Seguros", -121, 210000);
  pago(veh.t2, "Sancor Seguros", -91, 210000);
  // t3: póliza por vencer (en 12 días), cuotas al día
  poliza(veh.t3, "Federación Patronal", "FP-778899", -353, 12);
  cupon(veh.t3, "Federación Patronal", 11, -25, 98000);
  pago(veh.t3, "Federación Patronal", -27, 98000);
  // t4: sin seguro cargado (ciaSeguro vacío)
  // s1: póliza vencida
  poliza(veh.s1, "La Segunda", "LS-0099124", -380, -15);
  // s2: póliza vigente sin cupones cargados
  poliza(veh.s2, "Sancor Seguros", "SS-55443323", -60, 305);

  // VTV de vehículos (una vencida)
  docs.push({ tipo: "vtv", nombre: "VTV AE123BC", vehiculoId: veh.t1.id, vencimiento: dias(160) });
  docs.push({ tipo: "vtv", nombre: "VTV AD456FG", vehiculoId: veh.t2.id, vencimiento: dias(-5) });
  docs.push({ tipo: "vtv", nombre: "VTV MKP987", vehiculoId: veh.t3.id, vencimiento: dias(25) });

  // Choferes: licencia, psicoaptitud y seguro de vida / accidentes personales (uno sin pagar / vencido)
  for (const [k, e] of Object.entries(ch)) {
    docs.push({ tipo: "licencia_profesional", nombre: `Licencia ${e.apellido}`, empleadoId: e.id, vencimiento: dias(k === "diaz" ? 40 : 400) });
    docs.push({ tipo: "psicoaptitud", nombre: `Psicoaptitud ${e.apellido}`, empleadoId: e.id, vencimiento: dias(k === "gomez" ? -3 : 200) });
    docs.push({
      tipo: "seguro_vida",
      nombre: `Accidentes personales ${e.apellido}`,
      empleadoId: e.id,
      emisor: "Provincia Seguros",
      numero: `AP-${e.legajo}`,
      vencimiento: dias(k === "torres" ? -20 : 90),
      notas: k === "torres" ? "La productora avisó que la cuota no está paga" : null,
    });
  }
  for (const d of docs) await prisma.documento.create({ data: d });

  // ── Tarifas ──────────────────────────────────────────────────────────────
  await prisma.tarifa.createMany({
    data: [
      { origen: "Rosario", destino: "Córdoba", precio: 1400000, precioConIva: false, vigenteDesde: dias(-60) },
      { origen: "Rosario", destino: "TPR", tipoContenedor: "40HC", precio: 650000, precioConIva: false, vigenteDesde: dias(-90) },
      { origen: "San Lorenzo", destino: "Buenos Aires", precio: 1850000, precioConIva: false, vigenteDesde: dias(-30) },
    ],
  });

  // ── Viajes en varios estados ─────────────────────────────────────────────
  const v = (c, chofer, data) => ({
    cliente: c.nombre,
    empresa: c.empresa ?? null,
    clienteEmail: c.email ?? null,
    clienteTel: c.tel ?? null,
    clienteId: c.id,
    empleadoId: chofer?.id ?? null,
    vehiculoId: chofer?.vehiculoId ?? null,
    precioConIva: false,
    tipoCarga: "Carga General",
    ...data,
  });
  const viajesData = [
    // Por facturar: entregados (EIR recibido / en TPR) sin factura
    { k: "pf1", ...v(cli.fc, ch.gomez, { estado: "EIR_RECIBIDO", fecha: dias(-9), origen: "Rosario, Santa Fe", destino: "Córdoba, Córdoba", precio: 1400000, nroRemito: "0001-00004521", kms: 400 }) },
    { k: "pf2", ...v(cli.fc, ch.diaz, { estado: "EIR_RECIBIDO", fecha: dias(-8), origen: "Rosario, Santa Fe", destino: "Córdoba, Córdoba", precio: 1400000, nroRemito: "0001-00004522", kms: 400 }) },
    { k: "pf3", ...v(cli.fc, ch.torres, { estado: "EIR_RECIBIDO", fecha: dias(-8), origen: "Villa Constitución, Santa Fe", destino: "Córdoba, Córdoba", precio: 1400000, nroRemito: "0001-00004523", kms: 430 }) },
    { k: "pf4", ...v(cli.agro, ch.gomez, { estado: "EN_TPR", fecha: dias(-4), origen: "Pergamino, Buenos Aires", destino: "TPR Rosario", precio: 650000, contenedorNum: "MSKU1234565", tipoContenedor: "40HC", armador: "MAERSK", booking: "MAE998877" }) },
    { k: "pf5", ...v(cli.cerealera, ch.diaz, { estado: "EIR_RECIBIDO", fecha: dias(-15), origen: "San Lorenzo, Santa Fe", destino: "Buenos Aires, CABA", precio: 1850000, precioConIva: true }) },
    // Ya facturados / cobrados
    { k: "f1", ...v(cli.agro, ch.gomez, { estado: "FACTURADO", fecha: dias(-30), origen: "Rosario, Santa Fe", destino: "TPR Rosario", precio: 650000, contenedorNum: "MSCU7654321", tipoContenedor: "40HC", armador: "MSC" }) },
    { k: "c1", ...v(cli.fc, ch.torres, { estado: "COBRADO", fecha: dias(-50), origen: "Rosario, Santa Fe", destino: "Córdoba, Córdoba", precio: 1300000 }) },
    // En marcha / futuros
    { k: "e1", ...v(cli.fc, ch.gomez, { estado: "EN_CURSO", fecha: dias(0), origen: "Rosario, Santa Fe", destino: "Córdoba, Córdoba", precio: 1400000 }) },
    { k: "p1", ...v(cli.cerealera, ch.diaz, { estado: "PENDIENTE", fecha: dias(2), origen: "Timbúes, Santa Fe", destino: "Mendoza, Mendoza", precio: 2300000 }) },
    { k: "pr1", ...v(cli.perez, null, { estado: "PRESUPUESTO", fechaSolicitud: dias(-1), origen: "Rosario", destino: "Santa Fe", mensaje: "Necesito un flete para 20 pallets la semana que viene", precio: null }) },
    { k: "x1", ...v(cli.agro, null, { estado: "CANCELADO", fecha: dias(-20), origen: "Pergamino, Buenos Aires", destino: "Rosario, Santa Fe", precio: 500000 }) },
  ];
  const viaje = {};
  for (const { k, ...data } of viajesData) viaje[k] = await prisma.viaje.create({ data });

  // Facturas emitidas de los viajes facturados/cobrados (cargadas a mano por la contadora)
  const fac = async (vj, c, numero, neto, fecha) =>
    prisma.factura.create({
      data: {
        movimiento: "emitida", tipo: "A", puntoVenta: "0003", numero, fecha, cuit: c.cuit, razonSocial: c.nombre,
        montoNeto: neto, iva: neto * 0.21, total: neto * 1.21, estado: "pendiente", viajeId: vj.id, origen: "manual",
      },
    });
  const f1 = await fac(viaje.f1, cli.agro, "00000171", 650000, dias(-25));
  const f2 = await fac(viaje.c1, cli.fc, "00000165", 1300000, dias(-45));
  await prisma.factura.update({ where: { id: f2.id }, data: { estado: "cobrada" } });
  // Factura recibida (proveedor) para que el listado no quede vacío de ese lado
  await prisma.factura.create({
    data: {
      movimiento: "recibida", tipo: "A", puntoVenta: "0012", numero: "00045678", fecha: dias(-12), cuit: cuit("30", 50000123),
      razonSocial: "YPF ESTACION RUTA 9", montoNeto: 300000, iva: 63000, total: 363000, estado: "pendiente", origen: "manual",
    },
  });

  // Pago (cheque) aplicado a la factura cobrada
  const p = await prisma.pago.create({
    data: {
      fecha: dias(-40), fechaAcreditacion: dias(-10), emisorCuit: cli.fc.cuit, emisorNombre: cli.fc.nombre, clienteId: cli.fc.id,
      tipo: "cheque_cpd", nroCheque: "30226414", idCheque: "QA-CHEQUE-0001", monto: 1573000, concepto: "FAC", motivo: "flete",
    },
  });
  await prisma.pagoFactura.create({ data: { pagoId: p.id, facturaId: f2.id, montoAplicado: 1573000 } });
  void f1;

  // Gastos (incluye el pago del seguro AP no hecho → no hay gasto) y un mantenimiento
  await prisma.gasto.createMany({
    data: [
      { fecha: dias(-9), descripcion: "Gasoil YPF Ruta 9", monto: 363000, tipo: "COMBUSTIBLE", vehiculoId: veh.t1.id, viajeId: viaje.pf1.id },
      { fecha: dias(-8), descripcion: "Peaje Rosario-Córdoba", monto: 24500, tipo: "PEAJE", vehiculoId: veh.t2.id, viajeId: viaje.pf2.id },
      { fecha: dias(-12), descripcion: "Cuota seguro La Segunda AE123BC", monto: 185000, tipo: "SEGURO", vehiculoId: veh.t1.id },
      { fecha: dias(-6), descripcion: "Adelanto viáticos", monto: 50000, tipo: "OTRO", empleadoId: ch.torres.id },
    ],
  });
  await prisma.mantenimiento.create({
    data: { vehiculoId: veh.t1.id, fecha: dias(-35), tipo: "service", km: 405000, costo: 420000, proveedor: "Scania Rosario", proximoKm: 445000, proximaFecha: dias(145) },
  });

  const cuenta = async (m) => prisma[m].count();
  console.log(
    "[seed] ok:",
    JSON.stringify({
      clientes: await cuenta("cliente"),
      empleados: await cuenta("empleado"),
      vehiculos: await cuenta("vehiculo"),
      viajes: await cuenta("viaje"),
      facturas: await cuenta("factura"),
      documentos: await cuenta("documento"),
    })
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
