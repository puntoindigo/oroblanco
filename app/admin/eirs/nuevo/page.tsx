import EirUpload from "@/components/admin/eir-upload";
import { viajesParaEir } from "../viajes-opts";

export const dynamic = "force-dynamic";

export default async function NuevoEirPage({
  searchParams,
}: {
  searchParams: Promise<{ viajeId?: string }>;
}) {
  const { viajeId } = await searchParams;
  const viajes = await viajesParaEir(viajeId);
  const viajeIdInicial = viajeId && viajes.some((v) => v.id === viajeId) ? viajeId : undefined;

  return (
    <div className="p-6 sm:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#0F1A2E]">Cargar EIRs</h1>
        <p className="text-[#4A5568] text-sm mt-1">
          Subí una foto o un lote: los datos se leen automáticamente con IA.
        </p>
      </div>
      <EirUpload viajes={viajes} viajeIdInicial={viajeIdInicial} />
    </div>
  );
}
