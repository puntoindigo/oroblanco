import { iaCredenciales, iaWhoami, IA_SECRETO_DB } from "@/lib/ia";
import { metaSecreto } from "@/lib/config-secreto";
import { blobConfigurado } from "@/lib/eir";
import { fechaAR } from "@/lib/imagen-cliente";
import { estadoArca } from "@/lib/arca/servicio";
import ArcaAsistente from "@/components/admin/arca-asistente";

export const dynamic = "force-dynamic";

const MENSAJES: Record<string, { ok: boolean; texto: string }> = {
  ok: { ok: true, texto: "IA conectada correctamente." },
  "estado-invalido": { ok: false, texto: "La conexión venció o no es válida. Volvé a apretar el botón." },
  "sin-clave": { ok: false, texto: "El gateway no devolvió una clave." },
  "clave-rechazada": { ok: false, texto: "El gateway rechazó la clave recibida. Probá de nuevo." },
};

function Estado({ ok, texto }: { ok: boolean | null; texto: string }) {
  const cls = ok === null ? "bg-gray-100 text-gray-600" : ok ? "bg-green-100 text-green-800" : "bg-red-100 text-red-700";
  return <span className={`text-xs font-semibold px-2 py-1 rounded ${cls}`}>{texto}</span>;
}

export default async function IntegracionesPage({ searchParams }: { searchParams: Promise<{ ia?: string }> }) {
  const { ia } = await searchParams;
  const aviso = ia ? MENSAJES[ia] : undefined;

  const creds = await iaCredenciales();
  const pruebas = await Promise.all(creds.map(async (c) => ({ origen: c.origen, ...(await iaWhoami(c.valor)) })));
  const activa = pruebas.find((p) => p.ok);
  const meta = await metaSecreto(IA_SECRETO_DB);
  const conectadoPor = (meta?.meta as { conectadoPor?: string } | null)?.conectadoPor;

  const arca = await estadoArca();
  const arcaDetalle = arca.listo
    ? `Lista en ${arca.config.ambiente === "produccion" ? "PRODUCCIÓN" : "homologación (pruebas)"} · PV ${arca.config.puntoVenta} · certificado hasta ${fechaAR(arca.certificado?.hasta, false)}`
    : !arca.tieneClave
      ? "Sin configurar: generá la clave y el CSR para pedir el certificado a ARCA."
      : arca.certificado?.ok && arca.certificado.vencido
        ? "El certificado venció: pedí uno nuevo en ARCA con el mismo CSR o regenerá la clave."
        : "Falta el certificado de ARCA.";

  const filas = [
    {
      nombre: "IA (OCR de EIR)",
      detalle: activa
        ? `Usando ${activa.origen === "db" ? "clave conectada desde acá" : "variable de entorno"}${
            activa.origen === "db" && conectadoPor ? ` · conectada por ${conectadoPor} el ${fechaAR(meta?.updatedAt)}` : ""
          }`
        : creds.length
          ? `Hay ${creds.length} credencial(es) pero el gateway las rechaza (${pruebas.map((p) => `${p.origen}: ${p.status || "sin respuesta"}`).join(", ")}).`
          : "Sin credencial.",
      ok: !!activa,
      accion: (
        <a
          href="/api/admin/ia/connect"
          className="text-xs bg-[#C9A84C] text-[#0F1A2E] font-semibold px-4 py-2 rounded hover:bg-[#E8C96A] transition-colors whitespace-nowrap"
        >
          {activa ? "Reconectar" : "Conectar IA"}
        </a>
      ),
    },
    {
      nombre: "Fotos de EIR (Vercel Blob privado)",
      detalle: blobConfigurado() ? "Store conectado." : "Falta conectar un Blob store al proyecto en Vercel.",
      ok: blobConfigurado(),
      accion: null,
    },
  ];

  return (
    <div className="p-6 sm:p-8 max-w-3xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#0F1A2E]">Integraciones</h1>
        <p className="text-[#4A5568] text-sm mt-1">Estado de los servicios externos. Si algo falta, se arregla desde acá.</p>
      </div>
      {aviso && (
        <div className={`mb-4 text-sm rounded-lg px-4 py-3 ${aviso.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>
          {aviso.texto}
        </div>
      )}
      <div className="bg-white rounded-xl border border-gray-100 divide-y divide-gray-50">
        {filas.map((f) => (
          <div key={f.nombre} className="p-5 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <p className="font-semibold text-sm text-[#0F1A2E]">{f.nombre}</p>
                <Estado ok={f.ok} texto={f.ok ? "OK" : "Falta"} />
              </div>
              <p className="text-xs text-[#4A5568] mt-1">{f.detalle}</p>
            </div>
            {f.accion}
          </div>
        ))}
      </div>

      <div className="mt-6 bg-white rounded-xl border border-gray-100 p-5">
        <div className="flex items-center gap-2">
          <p className="font-semibold text-sm text-[#0F1A2E]">Facturación electrónica ARCA</p>
          <Estado ok={arca.listo} texto={arca.listo ? (arca.config.ambiente === "produccion" ? "Producción" : "Homologación") : "Falta"} />
        </div>
        <p className="text-xs text-[#4A5568] mt-1">{arcaDetalle}</p>
        <ArcaAsistente estado={arca} />
      </div>
    </div>
  );
}
