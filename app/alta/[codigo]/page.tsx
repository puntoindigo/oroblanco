import { redirect } from "next/navigation";
import { normalizarCodigo } from "@/lib/dispositivos-calculo";

/** Link corto de alta de un celular (/alta/K7M2-QX9P-3T): lleva al asistente dentro de la app /celular. */
export default async function AltaCorta({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const c = normalizarCodigo(decodeURIComponent(codigo));
  redirect(c ? `/celular/alta/${c}` : "/celular");
}
