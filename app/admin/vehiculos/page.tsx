import { prisma } from "@/lib/prisma";
import VehiculosClient from "./vehiculos-client";
import { requireSession } from "@/lib/require-session";
import { estadosSeguro } from "@/lib/documento-vehiculo";
import { ultimoSyncDocux } from "@/lib/docux";

export const dynamic = "force-dynamic";

export default async function VehiculosPage() {
  await requireSession();
  const [vehiculos, empleados] = await Promise.all([
    prisma.vehiculo.findMany({
      orderBy: { createdAt: "desc" },
      include: { choferes: { where: { activo: true }, select: { id: true, nombre: true, apellido: true }, orderBy: { apellido: "asc" } } },
    }),
    prisma.empleado.findMany({
      where: { activo: true },
      select: { id: true, nombre: true, apellido: true, vehiculoId: true },
      orderBy: [{ apellido: "asc" }, { nombre: "asc" }],
    }),
  ]);
  const [seguros, docux] = await Promise.all([estadosSeguro(vehiculos), ultimoSyncDocux()]);
  return (
    <VehiculosClient
      vehiculos={vehiculos.map((v) => ({ ...v, seguro: seguros[v.id] }))}
      empleados={empleados}
      docux={docux ? { fecha: docux.fecha, sinAdmin: docux.sinAdmin, cambios: docux.cambios.length } : null}
    />
  );
}
