import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { esUrlBlob, normalizarPatente } from "@/lib/eir";
import { parseFechaDoc, TIPOS_DOCUMENTO } from "@/lib/vencimientos";
import { parsearCuotas, sincronizarCiaSeguro } from "@/lib/documento-vehiculo";
import { invalidarSeguros } from "@/lib/seguros-cache";

const ID_RE = /^[a-z0-9]{10,40}$/i;
const TIPOS_ARCHIVO = ["application/pdf", "image/jpeg", "image/png"];

function texto(v: unknown, max: number): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

class Invalido extends Error {}

/**
 * POST /api/vehiculos/documentos/confirmar — guarda el documento revisado y, si se pidió, completa
 * los datos del vehículo (o lo da de alta si es nuevo). Todo en una transacción.
 * Body: { archivoUrl, archivoTipo, tipo, nombre, emisor, numero, fecha, vencimiento, monto, notas,
 *         vehiculoId | nuevoVehiculo: { patente, marca, modelo, anio, tipo, motor, chasis },
 *         actualizar: { marca?, modelo?, anio?, motor?, chasis?, ciaSeguro? } }
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });

  try {
    // El archivo solo puede ser uno que subió …/leer a nuestro Blob privado.
    if (!esUrlBlob(b.archivoUrl, "documentos")) throw new Invalido("Archivo inválido: volvé a subirlo");
    const archivoUrl = b.archivoUrl;
    const archivoTipo = TIPOS_ARCHIVO.includes(String(b.archivoTipo)) ? String(b.archivoTipo) : null;

    const tipo = String(b.tipo ?? "");
    if (!TIPOS_DOCUMENTO[tipo]) throw new Invalido("Tipo de documento desconocido");
    const nombre = texto(b.nombre, 200) ?? TIPOS_DOCUMENTO[tipo].label;
    const fecha = parseFechaDoc(b.fecha);
    const vencimiento = parseFechaDoc(b.vencimiento);
    if (fecha === "invalida") throw new Invalido("Fecha de emisión inválida");
    if (vencimiento === "invalida") throw new Invalido("Vencimiento inválido");
    // Cupón con varias cuotas: se guarda una cuota (documento) por vencimiento, con el mismo archivo.
    const cuotas = tipo === "cupon_seguro" ? parsearCuotas(b.cuotas) : [];
    if (!vencimiento && !cuotas.length && (tipo === "cupon_seguro" || (tipo !== "pago_seguro" && TIPOS_DOCUMENTO[tipo].alertaDias !== null))) {
      throw new Invalido(tipo === "cupon_seguro" ? "Falta el vencimiento de la cuota" : "Falta el vencimiento (hasta cuándo cubre)");
    }
    if (tipo === "pago_seguro" && !fecha) throw new Invalido("Falta la fecha de pago");
    const montoN = b.monto != null && b.monto !== "" ? Number(String(b.monto).replace(",", ".")) : null;
    if (montoN != null && (!Number.isFinite(montoN) || montoN < 0 || montoN > 1e10)) throw new Invalido("Monto inválido");
    const emisor = texto(b.emisor, 120);

    // Datos del vehículo a completar (solo claves conocidas).
    const act = (b.actualizar && typeof b.actualizar === "object" ? b.actualizar : {}) as Record<string, unknown>;
    const dataVehiculo: Prisma.VehiculoUpdateInput = {};
    for (const k of ["marca", "modelo"] as const) if (k in act && texto(act[k], 80)) dataVehiculo[k] = texto(act[k], 80)!;
    for (const k of ["motor", "chasis"] as const) {
      if (k in act) dataVehiculo[k] = texto(act[k], 40)?.toUpperCase().replace(/\s/g, "") ?? null;
    }
    if ("anio" in act) {
      const a = Number(act.anio);
      if (act.anio && (!Number.isInteger(a) || a < 1950 || a > 2100)) throw new Invalido("Año inválido");
      dataVehiculo.anio = act.anio ? a : null;
    }
    if (act.ciaSeguro !== undefined) dataVehiculo.ciaSeguro = texto(act.ciaSeguro, 120);

    const resultado = await prisma.$transaction(async (tx) => {
      let vehiculoId: string;
      let vehiculoCreado = false;
      if (b.nuevoVehiculo && typeof b.nuevoVehiculo === "object") {
        const n = b.nuevoVehiculo as Record<string, unknown>;
        const patente = normalizarPatente(n.patente);
        if (!patente || patente.length < 5 || patente.length > 10) throw new Invalido("Patente inválida");
        if (await tx.vehiculo.findUnique({ where: { patente }, select: { id: true } })) {
          throw new Invalido(`Ya existe un vehículo con patente ${patente}: elegilo en la lista`);
        }
        const anio = Number(n.anio);
        const v = await tx.vehiculo.create({
          data: {
            patente,
            marca: texto(n.marca, 80) ?? "",
            modelo: texto(n.modelo, 80) ?? "",
            anio: n.anio && Number.isInteger(anio) && anio >= 1950 && anio <= 2100 ? anio : null,
            tipo: texto(n.tipo, 40) ?? "Camión",
            motor: texto(n.motor, 40)?.toUpperCase().replace(/\s/g, "") ?? null,
            chasis: texto(n.chasis, 40)?.toUpperCase().replace(/\s/g, "") ?? null,
            ciaSeguro: tipo === "seguro_vehiculo" ? emisor : null,
          },
          select: { id: true },
        });
        vehiculoId = v.id;
        vehiculoCreado = true;
      } else {
        const id = typeof b.vehiculoId === "string" && ID_RE.test(b.vehiculoId) ? b.vehiculoId : null;
        if (!id || !(await tx.vehiculo.findUnique({ where: { id }, select: { id: true } }))) {
          throw new Invalido("Elegí el vehículo");
        }
        vehiculoId = id;
        if (Object.keys(dataVehiculo).length) await tx.vehiculo.update({ where: { id }, data: dataVehiculo });
      }

      const base = { tipo, nombre, archivoUrl, archivoTipo, fecha, vencimiento, monto: montoN, emisor, numero: texto(b.numero, 60), notas: texto(b.notas, 2000), vehiculoId };
      const filas = cuotas.length > 1
        ? cuotas.map((c, i) => ({
            ...base,
            nombre: `${nombre} — cuota ${c.numero ?? i + 1}`.slice(0, 200),
            vencimiento: new Date(`${c.vencimiento}T00:00:00Z`),
            monto: c.monto,
            numero: c.numero ?? base.numero,
          }))
        : [base];
      let documentoId = "";
      for (const data of filas) documentoId ||= (await tx.documento.create({ data, select: { id: true } })).id;
      return { documentoId, vehiculoId, vehiculoCreado, cuotas: filas.length };
    });
    if (tipo === "seguro_vehiculo") await sincronizarCiaSeguro(resultado.vehiculoId);
    invalidarSeguros();
    return NextResponse.json({ ok: true, ...resultado }, { status: 201 });
  } catch (e) {
    if (e instanceof Invalido) return NextResponse.json({ error: e.message }, { status: 400 });
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return NextResponse.json({ error: "Ya existe un vehículo con esa patente" }, { status: 409 });
    }
    throw e;
  }
}
