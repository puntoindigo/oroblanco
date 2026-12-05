import { Smartphone } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { requireSession } from "@/lib/require-session";
import { prisma } from "@/lib/prisma";
import { estadoAlta } from "@/lib/dispositivos-calculo";
import { CelularesLista, DarDeAlta, type FilaCelular, type Opcion } from "./celulares-cliente";

export const dynamic = "force-dynamic";

const nombreChofer = (e: { nombre: string; apellido: string | null }) => [e.nombre, e.apellido].filter(Boolean).join(" ");

/** Flota → Celulares: alta de los celulares de los camiones/choferes, estado y última señal. */
export default async function CelularesPage() {
  await requireSession();
  const ahora = new Date();
  const [dispositivos, vehiculos, empleados] = await Promise.all([
    prisma.dispositivo.findMany({
      where: { activo: true },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, nombre: true, activo: true, tokenHash: true, altaCodigoHash: true, altaVence: true,
        plataforma: true, instalada: true, gpsPermiso: true, ultimaVez: true, ultimaLat: true, ultimaLng: true, bateria: true,
        vehiculoId: true, empleadoId: true,
        vehiculo: { select: { patente: true } },
        empleado: { select: { nombre: true, apellido: true } },
      },
    }),
    prisma.vehiculo.findMany({ where: { activo: true }, orderBy: { patente: "asc" }, select: { id: true, patente: true, tipo: true } }),
    prisma.empleado.findMany({
      where: { activo: true },
      orderBy: [{ nombre: "asc" }],
      select: { id: true, nombre: true, apellido: true, vehiculoId: true },
    }),
  ]);

  const filas: FilaCelular[] = dispositivos.map((d) => ({
    id: d.id,
    nombre: d.nombre,
    estado: estadoAlta(d, ahora),
    altaVence: d.altaVence?.toISOString() ?? null,
    vehiculoId: d.vehiculoId,
    empleadoId: d.empleadoId,
    camion: d.vehiculo?.patente ?? null,
    chofer: d.empleado ? nombreChofer(d.empleado) : null,
    plataforma: d.plataforma,
    instalada: d.instalada,
    gpsPermiso: d.gpsPermiso,
    ultimaVez: d.ultimaVez?.toISOString() ?? null,
    mapa: d.ultimaLat != null && d.ultimaLng != null ? `https://maps.google.com/?q=${d.ultimaLat},${d.ultimaLng}` : null,
    bateria: d.bateria,
  }));
  const camiones: Opcion[] = vehiculos.map((v) => ({ id: v.id, label: `${v.patente} · ${v.tipo}` }));
  const choferes: (Opcion & { vehiculoId: string | null })[] = empleados.map((e) => ({ id: e.id, label: nombreChofer(e), vehiculoId: e.vehiculoId }));

  return (
    <PageContainer>
      <PageHeader
        title="Celulares"
        description="Los celulares de los camiones: instalados, con GPS y asignados a un camión o chofer."
        actions={<DarDeAlta camiones={camiones} choferes={choferes} />}
      />
      {filas.length === 0 ? (
        <EmptyState
          icon={Smartphone}
          title="Todavía no hay celulares"
          description="Tocá “Dar de alta celular”, elegí el camión o el chofer y escaneá el QR con el celular nuevo."
        />
      ) : (
        <CelularesLista filas={filas} camiones={camiones} choferes={choferes} ahora={ahora.getTime()} />
      )}
    </PageContainer>
  );
}
