// Alta de clientes: validación compartida por POST /api/clientes y el alta rápida.
import { prisma } from "./prisma";
import { digitosCuit, formatearCuit, validarCuitDv } from "./cuit";

const CONDICIONES = ["RI", "MONOTRIBUTO", "EXENTO", "CONSUMIDOR_FINAL"] as const;

export type DatosCliente = {
  nombre: string;
  empresa: string | null;
  email: string | null;
  tel: string | null;
  cuit: string | null;
  condicionIva: (typeof CONDICIONES)[number] | null;
  notas: string | null;
};

const txt = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Valida el body de un alta. Devuelve los datos o el primer error (texto para la UI). */
export function validarCliente(body: Record<string, unknown>): { ok: true; datos: DatosCliente } | { ok: false; error: string } {
  const nombre = txt(body.nombre);
  if (!nombre) return { ok: false, error: "Falta el nombre" };
  let cuit: string | null = null;
  if (body.cuit !== undefined && body.cuit !== null && digitosCuit(body.cuit as string)) {
    const v = validarCuitDv(body.cuit as string);
    if (!v.ok) return { ok: false, error: v.error };
    cuit = v.cuit;
  }
  const cond = CONDICIONES.find((c) => c === body.condicionIva) ?? null;
  return {
    ok: true,
    datos: { nombre, empresa: txt(body.empresa), email: txt(body.email), tel: txt(body.tel, 50), cuit, condicionIva: cond, notas: txt(body.notas, 2000) },
  };
}

/** Cliente con ese CUIT (guardado con o sin guiones). */
export function clientePorCuit(cuit: string) {
  const d = digitosCuit(cuit);
  return prisma.cliente.findFirst({ where: { cuit: { in: [d, formatearCuit(d)] } }, orderBy: { createdAt: "asc" } });
}

/**
 * Si el cliente tiene nombre de empresa (o de fantasía), sus viajes lo muestran a él y no al contacto:
 * se copia a `empresa` y `cliente` de cada viaje vinculado (texto que usan listados, exportes y reportes).
 */
export async function sincronizarNombreViajes(clienteId: string) {
  const c = await prisma.cliente.findUnique({ where: { id: clienteId }, select: { empresa: true } });
  const empresa = c?.empresa?.trim();
  if (!empresa) return 0;
  const r = await prisma.viaje.updateMany({
    where: { clienteId, OR: [{ empresa: { not: empresa } }, { empresa: null }, { cliente: { not: empresa } }] },
    data: { empresa, cliente: empresa },
  });
  return r.count;
}
