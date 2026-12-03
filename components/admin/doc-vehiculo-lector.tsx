"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, ScanText, AlertTriangle } from "lucide-react";
import { TIPOS_VEHICULO } from "@/lib/constants";
import { TIPOS_DOCUMENTO } from "@/lib/vencimientos";
import { achicarFoto } from "@/lib/imagen-cliente";
import { ActionButton } from "@/components/ui/action";
import { CheckField, Field, FormActions, FormMessage, FormSection, Input, Select, Textarea } from "@/components/ui/form";
import type { CamposDocVehiculo, ClaseDocVehiculo } from "@/lib/documento-vehiculo";

export type VehiculoLector = {
  id: string;
  patente: string;
  marca: string;
  modelo: string;
  anio: number | null;
  tipo: string;
  motor: string | null;
  chasis: string | null;
  ciaSeguro: string | null;
};

const MAX_ARCHIVO = 4 * 1024 * 1024;
const TIPOS_DOC_VEHICULO = Object.entries(TIPOS_DOCUMENTO).filter(([, t]) => t.aplica === "vehiculo" || t.aplica === "ambos");
const TIPO_POR_CLASE: Record<ClaseDocVehiculo, string> = {
  poliza_seguro: "seguro_vehiculo",
  recibo_seguro: "seguro_vehiculo",
  vtv: "vtv",
  cedula: "cedula",
  otro: "otro",
};
const NOMBRE_POR_CLASE: Record<ClaseDocVehiculo, string> = {
  poliza_seguro: "Póliza de seguro",
  recibo_seguro: "Recibo de pago del seguro",
  vtv: "VTV",
  cedula: "Cédula",
  otro: "Documento",
};

type CampoVehiculo = "marca" | "modelo" | "anio" | "motor" | "chasis" | "ciaSeguro";
const LABEL_CAMPO: Record<CampoVehiculo, string> = {
  marca: "Marca",
  modelo: "Modelo",
  anio: "Año",
  motor: "N° de motor",
  chasis: "N° de chasis",
  ciaSeguro: "Compañía de seguro",
};

type Leido = { archivoUrl: string; archivoTipo: string; campos: CamposDocVehiculo | null; aviso: string | null };

const comparar = (a: unknown, b: unknown) =>
  String(a ?? "").trim().toUpperCase().replace(/\s/g, "") === String(b ?? "").trim().toUpperCase().replace(/\s/g, "");

/**
 * Sube una póliza / recibo de seguro / VTV / cédula, la lee con IA y propone: el documento (con
 * compañía, número y vencimiento, que entra en Vencimientos) y los datos del vehículo que faltan o
 * difieren. Nada se guarda hasta que el admin confirma.
 */
export default function DocVehiculoLector({
  vehiculos,
  vehiculoId: fijo,
}: {
  vehiculos: VehiculoLector[];
  vehiculoId?: string;
}) {
  const router = useRouter();
  const [fase, setFase] = useState<"elegir" | "leyendo" | "revisar" | "guardando">("elegir");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [leido, setLeido] = useState<Leido | null>(null);

  const [tipo, setTipo] = useState("seguro_vehiculo");
  const [doc, setDoc] = useState({ nombre: "", emisor: "", numero: "", fecha: "", vencimiento: "", monto: "", notas: "" });
  const [vehiculoSel, setVehiculoSel] = useState<string>(fijo ?? "");
  const [nuevo, setNuevo] = useState({ patente: "", marca: "", modelo: "", anio: "", tipo: "Camión", motor: "", chasis: "" });
  const [valores, setValores] = useState<Record<CampoVehiculo, string>>({ marca: "", modelo: "", anio: "", motor: "", chasis: "", ciaSeguro: "" });
  const [marcados, setMarcados] = useState<Record<CampoVehiculo, boolean>>({ marca: false, modelo: false, anio: false, motor: false, chasis: false, ciaSeguro: false });

  const veh = vehiculos.find((v) => v.id === vehiculoSel) ?? null;
  const c = leido?.campos ?? null;

  /** Al elegir otro vehículo se recalcula qué datos conviene actualizar (los vacíos van marcados). */
  function prepararComparacion(v: VehiculoLector | null, campos: CamposDocVehiculo | null, tipoDoc: string) {
    const leidos: Record<CampoVehiculo, string> = {
      marca: campos?.marca ?? "",
      modelo: campos?.modelo ?? "",
      anio: campos?.anio ? String(campos.anio) : "",
      motor: campos?.motor ?? "",
      chasis: campos?.chasis ?? "",
      ciaSeguro: tipoDoc === "seguro_vehiculo" ? campos?.compania ?? "" : "",
    };
    const m = { ...marcados };
    for (const k of Object.keys(leidos) as CampoVehiculo[]) {
      const actual = v ? v[k] : null;
      // Marcado si el vehículo no lo tenía; la compañía de seguro siempre (es la vigente).
      m[k] = !!leidos[k] && !comparar(actual, leidos[k]) && (k === "ciaSeguro" || actual == null || actual === "");
    }
    setValores(leidos);
    setMarcados(m);
  }

  async function leer(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setError("");
    setOk("");
    let archivo: Blob = f;
    if (f.type.startsWith("image/")) archivo = await achicarFoto(f, 2400, 0.88);
    else if (f.type !== "application/pdf") return setError("Solo PDF, JPG o PNG.");
    if (archivo.size > MAX_ARCHIVO) return setError("El archivo supera 4 MB.");

    setFase("leyendo");
    const fd = new FormData();
    fd.append("archivo", archivo, f.type.startsWith("image/") ? "documento.jpg" : f.name);
    try {
      const res = await fetch("/api/vehiculos/documentos/leer", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo procesar el archivo");
      const campos: CamposDocVehiculo | null = data.campos;
      const tipoDoc = campos ? TIPO_POR_CLASE[campos.clase] : "seguro_vehiculo";
      const notas = [
        campos?.cobertura && `Cobertura: ${campos.cobertura}`,
        campos?.titular && `Titular: ${campos.titular}`,
        campos?.vigenciaDesde && `Vigencia desde ${campos.vigenciaDesde.split("-").reverse().join("/")}`,
      ].filter(Boolean).join(" · ");
      setLeido({ archivoUrl: data.archivoUrl, archivoTipo: data.archivoTipo, campos, aviso: data.aviso });
      setTipo(tipoDoc);
      setDoc({
        nombre: campos ? `${NOMBRE_POR_CLASE[campos.clase]}${campos.compania ? ` — ${campos.compania}` : ""}` : TIPOS_DOCUMENTO[tipoDoc].label,
        emisor: campos?.compania ?? "",
        numero: campos?.numero ?? "",
        fecha: campos?.fechaEmision ?? campos?.vigenciaDesde ?? "",
        vencimiento: campos?.vigenciaHasta ?? "",
        monto: campos?.monto != null ? String(campos.monto) : "",
        notas,
      });
      const sel = fijo ?? data.vehiculoSugeridoId ?? (campos?.patente ? "nuevo" : "");
      setVehiculoSel(sel);
      setNuevo({
        patente: campos?.patente ?? "",
        marca: campos?.marca ?? "",
        modelo: campos?.modelo ?? "",
        anio: campos?.anio ? String(campos.anio) : "",
        tipo: "Camión",
        motor: campos?.motor ?? "",
        chasis: campos?.chasis ?? "",
      });
      prepararComparacion(vehiculos.find((v) => v.id === sel) ?? null, campos, tipoDoc);
      setFase("revisar");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo procesar el archivo");
      setFase("elegir");
    }
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!leido) return;
    setError("");
    setFase("guardando");
    const actualizar: Partial<Record<CampoVehiculo, string>> = {};
    for (const k of Object.keys(marcados) as CampoVehiculo[]) if (marcados[k] && valores[k]) actualizar[k] = valores[k];
    try {
      const res = await fetch("/api/vehiculos/documentos/confirmar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          archivoUrl: leido.archivoUrl,
          archivoTipo: leido.archivoTipo,
          tipo,
          ...doc,
          ...(vehiculoSel === "nuevo"
            ? { nuevoVehiculo: nuevo }
            : { vehiculoId: vehiculoSel, actualizar }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar");
      setOk(
        data.vehiculoCreado
          ? "Listo: se dio de alta el vehículo y quedó registrado el documento."
          : `Listo: documento guardado${Object.keys(actualizar).length ? " y datos del vehículo actualizados" : ""}.`
      );
      setLeido(null);
      setFase("elegir");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
      setFase("revisar");
    }
  }

  if (fase === "elegir" || fase === "leyendo") {
    return (
      <div className="space-y-3">
        <label
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-oro/40 bg-blanco px-4 py-6 text-center hover:border-oro ${fase === "leyendo" ? "pointer-events-none opacity-70" : ""}`}
        >
          {fase === "leyendo" ? <ScanText className="size-7 animate-pulse text-oro" aria-hidden /> : <FileUp className="size-7 text-oro" aria-hidden />}
          <span className="text-sm font-semibold text-navy">
            {fase === "leyendo" ? "Leyendo el documento…" : "Subir póliza, recibo del seguro, VTV o cédula"}
          </span>
          <span className="text-xs text-acero">PDF, JPG o PNG · máx. 4 MB. Se leen los datos y los revisás antes de guardar.</span>
          <input type="file" className="sr-only" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" onChange={leer} disabled={fase === "leyendo"} />
        </label>
        {error && <FormMessage>{error}</FormMessage>}
        {ok && <FormMessage tone="success">{ok}</FormMessage>}
      </div>
    );
  }

  const patenteDistinta = c?.patente && veh && !comparar(c.patente, veh.patente);
  const camposComparables = (Object.keys(valores) as CampoVehiculo[]).filter((k) => valores[k] && (!veh || !comparar(veh[k], valores[k])));

  return (
    <form onSubmit={guardar} className="space-y-1">
      {leido?.aviso && <FormMessage tone="warning" className="mb-3">{leido.aviso}</FormMessage>}

      <FormSection title="Documento" description="Queda en Documentos y, con vencimiento, en las alertas de Vencimientos.">
        <Field label="Tipo" required>
          <Select value={tipo} onChange={(e) => { setTipo(e.target.value); prepararComparacion(veh, c, e.target.value); }}>
            {TIPOS_DOC_VEHICULO.map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
          </Select>
        </Field>
        <Field label="Nombre" required>
          <Input value={doc.nombre} onChange={(e) => setDoc({ ...doc, nombre: e.target.value })} required maxLength={200} />
        </Field>
        <Field label={tipo === "seguro_vehiculo" ? "Compañía de seguro" : "Emisor"} required={tipo === "seguro_vehiculo"}>
          <Input value={doc.emisor} onChange={(e) => { setDoc({ ...doc, emisor: e.target.value }); if (tipo === "seguro_vehiculo") setValores({ ...valores, ciaSeguro: e.target.value }); }} required={tipo === "seguro_vehiculo"} maxLength={120} />
        </Field>
        <Field label={tipo === "seguro_vehiculo" ? "N° de póliza" : "Número"}>
          <Input value={doc.numero} onChange={(e) => setDoc({ ...doc, numero: e.target.value })} maxLength={60} />
        </Field>
        <Field label={c?.clase === "recibo_seguro" ? "Fecha de pago" : "Fecha de emisión"}>
          <Input type="date" value={doc.fecha} onChange={(e) => setDoc({ ...doc, fecha: e.target.value })} />
        </Field>
        <Field
          label={tipo === "seguro_vehiculo" ? "Cubierto hasta" : "Vencimiento"}
          required={TIPOS_DOCUMENTO[tipo]?.alertaDias !== null}
          hint={!doc.vencimiento ? "No se leyó: completalo para que avise antes de vencer." : undefined}
        >
          <Input type="date" value={doc.vencimiento} onChange={(e) => setDoc({ ...doc, vencimiento: e.target.value })} required={TIPOS_DOCUMENTO[tipo]?.alertaDias !== null} />
        </Field>
        <Field label="Monto pagado">
          <Input inputMode="decimal" value={doc.monto} onChange={(e) => setDoc({ ...doc, monto: e.target.value })} placeholder="0,00" />
        </Field>
        <Field label="Notas" span="full">
          <Textarea rows={2} value={doc.notas} onChange={(e) => setDoc({ ...doc, notas: e.target.value })} maxLength={2000} />
        </Field>
      </FormSection>

      <FormSection title="Vehículo" description={c?.patente ? `Dominio leído: ${c.patente}` : "No se leyó el dominio."}>
        {!fijo && (
          <Field label="Vehículo" required span="full">
            <Select
              value={vehiculoSel}
              required
              onChange={(e) => { setVehiculoSel(e.target.value); prepararComparacion(vehiculos.find((v) => v.id === e.target.value) ?? null, c, tipo); }}
            >
              <option value="">— Elegí —</option>
              {vehiculos.map((v) => <option key={v.id} value={v.id}>{v.patente} · {v.marca} {v.modelo}</option>)}
              <option value="nuevo">+ Dar de alta un vehículo nuevo con estos datos</option>
            </Select>
          </Field>
        )}

        {patenteDistinta && (
          <FormMessage tone="warning" className="sm:col-span-2">
            <AlertTriangle className="mr-1 inline size-4" aria-hidden />
            El documento dice {c!.patente} y el vehículo elegido es {veh!.patente}. Revisá que sea el correcto.
          </FormMessage>
        )}

        {vehiculoSel === "nuevo" ? (
          <>
            <Field label="Patente" required>
              <Input value={nuevo.patente} onChange={(e) => setNuevo({ ...nuevo, patente: e.target.value.toUpperCase() })} required maxLength={10} className="font-mono" />
            </Field>
            <Field label="Tipo">
              <Select value={nuevo.tipo} onChange={(e) => setNuevo({ ...nuevo, tipo: e.target.value })}>
                {TIPOS_VEHICULO.map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="Marca"><Input value={nuevo.marca} onChange={(e) => setNuevo({ ...nuevo, marca: e.target.value })} maxLength={80} /></Field>
            <Field label="Modelo"><Input value={nuevo.modelo} onChange={(e) => setNuevo({ ...nuevo, modelo: e.target.value })} maxLength={80} /></Field>
            <Field label="Año"><Input inputMode="numeric" value={nuevo.anio} onChange={(e) => setNuevo({ ...nuevo, anio: e.target.value })} maxLength={4} /></Field>
            <Field label="N° de motor"><Input value={nuevo.motor} onChange={(e) => setNuevo({ ...nuevo, motor: e.target.value })} maxLength={40} className="font-mono" /></Field>
            <Field label="N° de chasis" span="full"><Input value={nuevo.chasis} onChange={(e) => setNuevo({ ...nuevo, chasis: e.target.value })} maxLength={40} className="font-mono" /></Field>
          </>
        ) : veh && camposComparables.length > 0 ? (
          <div className="space-y-2 sm:col-span-2">
            <p className="text-xs text-acero">Datos leídos que el vehículo no tiene o tiene distintos. Marcá los que querés guardar:</p>
            {camposComparables.map((k) => (
              <div key={k} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_1fr]">
                <CheckField
                  checked={marcados[k]}
                  onChange={(e) => setMarcados({ ...marcados, [k]: e.target.checked })}
                  label={LABEL_CAMPO[k]}
                  hint={veh[k] != null && veh[k] !== "" ? `Hoy: ${veh[k]}` : "Hoy: sin cargar"}
                />
                <Input
                  value={valores[k]}
                  onChange={(e) => setValores({ ...valores, [k]: e.target.value })}
                  className={k === "motor" || k === "chasis" ? "font-mono" : undefined}
                  aria-label={`${LABEL_CAMPO[k]} leído`}
                />
              </div>
            ))}
          </div>
        ) : veh ? (
          <p className="text-xs text-acero sm:col-span-2">Los datos del vehículo coinciden con el documento.</p>
        ) : null}
      </FormSection>

      {error && <FormMessage className="mt-4">{error}</FormMessage>}
      <FormActions>
        <ActionButton type="submit" size="md" disabled={fase === "guardando"}>
          {fase === "guardando" ? "Guardando…" : "Guardar"}
        </ActionButton>
        <ActionButton variant="secondary" size="md" onClick={() => { setLeido(null); setFase("elegir"); }}>
          Cancelar
        </ActionButton>
      </FormActions>
    </form>
  );
}
