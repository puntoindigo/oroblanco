import type { Metadata } from "next";
import { altaPorCodigo } from "@/lib/dispositivos";
import { normalizarCodigo } from "@/lib/dispositivos-calculo";
import AsistenteAlta, { CodigoInvalido } from "./asistente";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ codigo: string }> };

// El manifest lleva el código: en iPhone el ícono abre esta misma pantalla adentro de la app instalada.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = normalizarCodigo((await params).codigo);
  return { title: "Alta del celular · OB Chofer", ...(c ? { manifest: `/celular/manifest.webmanifest?alta=${c}` } : {}) };
}

/** Asistente de alta de un celular nuevo (se llega escaneando el QR de /admin/flota/celulares). */
export default async function AltaCelular({ params }: Props) {
  const c = normalizarCodigo((await params).codigo);
  const alta = c ? await altaPorCodigo(c) : null;
  if (!c || !alta) return <CodigoInvalido />;
  return (
    <AsistenteAlta
      codigo={c}
      camion={alta.vehiculo?.patente ?? null}
      chofer={alta.empleado ? [alta.empleado.nombre, alta.empleado.apellido].filter(Boolean).join(" ") : null}
    />
  );
}
