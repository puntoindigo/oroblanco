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
        <h1 className="text-2xl font-bold text-[#0F1A2E]">Cargar EIR</h1>
        <p className="text-[#4A5568] text-sm mt-1">
          Subí la foto del EIR: los datos se leen automáticamente y los revisás antes de guardar.
        </p>
      </div>
      <EirUpload viajes={viajes} viajeIdInicial={viajeIdInicial} />
    </div>
  );
}
