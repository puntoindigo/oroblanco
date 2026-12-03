import { prisma } from "@/lib/prisma";
import VehiculosClient from "./vehiculos-client";
import { requireSession } from "@/lib/require-session";
import { estadosSeguro } from "@/lib/documento-vehiculo";

export const dynamic = "force-dynamic";

export default async function VehiculosPage() {
  await requireSession();
  const vehiculos = await prisma.vehiculo.findMany({ orderBy: { createdAt: "desc" } });
  const seguros = await estadosSeguro(vehiculos);
  return <VehiculosClient vehiculos={vehiculos.map((v) => ({ ...v, seguro: seguros[v.id] }))} />;
}
