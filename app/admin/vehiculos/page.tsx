import Link from "next/link";
import { prisma } from "@/lib/prisma";
import VehiculosClient from "./vehiculos-client";
import { requireSession } from "@/lib/require-session";

export default async function VehiculosPage() {
  await requireSession();
  const vehiculos = await prisma.vehiculo.findMany({ orderBy: { createdAt: "desc" } });
  return <VehiculosClient vehiculos={vehiculos} />;
}
