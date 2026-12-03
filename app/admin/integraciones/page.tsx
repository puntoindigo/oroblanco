import { iaCredenciales, iaWhoami, IA_SECRETO_DB } from "@/lib/ia";
import { metaSecreto } from "@/lib/config-secreto";
import { blobConfigurado } from "@/lib/eir";
import { fechaAR } from "@/lib/imagen-cliente";
import { estadoArca } from "@/lib/arca/servicio";
import ArcaAsistente from "@/components/admin/arca-asistente";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { actionClass } from "@/components/ui/action";
import { FormMessage } from "@/components/ui/form";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

const MENSAJES: Record<string, { ok: boolean; texto: string }> = {
  ok: { ok: true, texto: "IA conectada correctamente." },
  "estado-invalido": { ok: false, texto: "La conexión venció o no es válida. Volvé a apretar el botón." },
  "sin-clave": { ok: false, texto: "El gateway no devolvió una clave." },
  "clave-rechazada": { ok: false, texto: "El gateway rechazó la clave recibida. Probá de nuevo." },
};

function Estado({ ok, texto }: { ok: boolean | null; texto: string }) {
  return <Pill tone={ok === null ? "neutral" : ok ? "success" : "danger"}>{texto}</Pill>;
}

export default async function IntegracionesPage({ searchParams }: { searchParams: Promise<{ ia?: string }> }) {
  await requireSession();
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
          className={actionClass("primary", "sm", "w-full sm:w-auto")}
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
    <PageContainer className="max-w-4xl">
      <PageHeader title="Integraciones" description="Estado de los servicios externos. Si algo falta, se arregla desde acá." />
      {aviso && (
        <FormMessage tone={aviso.ok ? "success" : "error"} className="mb-4">
          {aviso.texto}
        </FormMessage>
      )}
      <Panel padded={false} className="divide-y divide-navy/5">
        {filas.map((f) => (
          <div key={f.nombre} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-navy">{f.nombre}</p>
                <Estado ok={f.ok} texto={f.ok ? "OK" : "Falta"} />
              </div>
              <p className="mt-1 text-xs text-acero">{f.detalle}</p>
            </div>
            {f.accion}
          </div>
        ))}
      </Panel>

      <Panel className="mt-5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-heading text-base font-semibold text-navy">Facturación electrónica ARCA</p>
          <Estado ok={arca.listo} texto={arca.listo ? (arca.config.ambiente === "produccion" ? "Producción" : "Homologación") : "Falta"} />
        </div>
        <p className="mt-1 mb-4 text-xs text-acero">{arcaDetalle}</p>
        <ArcaAsistente estado={arca} />
      </Panel>
    </PageContainer>
  );
}
