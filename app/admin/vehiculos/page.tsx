import { prisma } from "@/lib/prisma";
import VehiculosClient from "./vehiculos-client";
import { requireSession } from "@/lib/require-session";
import { estadosSeguro } from "@/lib/documento-vehiculo";
import { ultimoSyncDocux } from "@/lib/docux";

export const dynamic = "force-dynamic";

export default async function VehiculosPage() {
  await requireSession();
  const vehiculos = await prisma.vehiculo.findMany({ orderBy: { createdAt: "desc" } });
  const [seguros, docux] = await Promise.all([estadosSeguro(vehiculos), ultimoSyncDocux()]);
  return (
    <VehiculosClient
      vehiculos={vehiculos.map((v) => ({ ...v, seguro: seguros[v.id] }))}
      docux={docux ? { fecha: docux.fecha, sinAdmin: docux.sinAdmin, cambios: docux.cambios.length } : null}
    />
  );
}
