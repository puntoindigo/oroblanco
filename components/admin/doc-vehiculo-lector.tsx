"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FileUp, ScanText, AlertTriangle } from "lucide-react";
import { TIPOS_VEHICULO } from "@/lib/constants";
import { TIPOS_DOCUMENTO } from "@/lib/vencimientos";
import { achicarFoto } from "@/lib/imagen-cliente";
import { ActionButton } from "@/components/ui/action";
import { Field, FormActions, FormMessage, FormSection, Input, Select, Textarea } from "@/components/ui/form";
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
  cupon_seguro: "cupon_seguro",
  recibo_seguro: "pago_seguro",
  vtv: "vtv",
  cedula: "cedula",
  otro: "otro",
};
const NOMBRE_POR_CLASE: Record<ClaseDocVehiculo, string> = {
  poliza_seguro: "Póliza de seguro",
  cupon_seguro: "Cupón del seguro",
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
  motor: "Motor",
  chasis: "Chasis",
  ciaSeguro: "Seguro",
};

type DocForm = { nombre: string; emisor: string; numero: string; fecha: string; vencimiento: string; monto: string; notas: string };
type NuevoForm = { patente: string; marca: string; modelo: string; anio: string; tipo: string; motor: string; chasis: string };
type Leido = { archivoUrl: string; archivoTipo: string; campos: CamposDocVehiculo | null; aviso: string | null };

/** El vencimiento es obligatorio en lo que vence (póliza, VTV…) y en los cupones (cuándo vence la cuota). */
const vtoObligatorio = (tipo: string) => tipo === "cupon_seguro" || (tipo !== "pago_seguro" && TIPOS_DOCUMENTO[tipo]?.alertaDias != null);

const igual = (a: unknown, b: unknown) =>
  String(a ?? "").trim().toUpperCase().replace(/\s/g, "") === String(b ?? "").trim().toUpperCase().replace(/\s/g, "");

/** Datos del vehículo que trae el documento (los vacíos no se mandan: no borran lo cargado). */
function datosLeidos(c: CamposDocVehiculo | null, tipoDoc: string, emisor: string): Partial<Record<CampoVehiculo, string>> {
  const d: Partial<Record<CampoVehiculo, string>> = {};
  if (c?.marca) d.marca = c.marca;
  if (c?.modelo) d.modelo = c.modelo;
  if (c?.anio) d.anio = String(c.anio);
  if (c?.motor) d.motor = c.motor;
  if (c?.chasis) d.chasis = c.chasis;
  if (tipoDoc === "seguro_vehiculo" && emisor.trim()) d.ciaSeguro = emisor.trim();
  return d;
}

/**
 * Sube una póliza / recibo de seguro / VTV / cédula y la lee con IA. Si están los datos mínimos
 * guarda directo: registra el documento (entra en Vencimientos) y actualiza el vehículo con lo leído
 * (o lo da de alta si la patente no existe). Solo pide revisar si falta algo o el dominio no coincide.
 * `modo="nuevo"`: pantalla de alta; al terminar lleva a la ficha del vehículo.
 */
export default function DocVehiculoLector({
  vehiculos,
  vehiculoId: fijo,
  modo,
}: {
  vehiculos: VehiculoLector[];
  vehiculoId?: string;
  modo?: "nuevo";
}) {
  const router = useRouter();
  const [fase, setFase] = useState<"elegir" | "leyendo" | "revisar" | "guardando">("elegir");
  const [error, setError] = useState("");
  const [ok, setOk] = useState<{ texto: string; vehiculoId: string } | null>(null);
  const [aviso, setAviso] = useState("");
  const [leido, setLeido] = useState<Leido | null>(null);

  const [tipo, setTipo] = useState("seguro_vehiculo");
  const [doc, setDoc] = useState<DocForm>({ nombre: "", emisor: "", numero: "", fecha: "", vencimiento: "", monto: "", notas: "" });
  const [vehiculoSel, setVehiculoSel] = useState<string>(fijo ?? "");
  const [nuevo, setNuevo] = useState<NuevoForm>({ patente: "", marca: "", modelo: "", anio: "", tipo: "Camión", motor: "", chasis: "" });

  const c = leido?.campos ?? null;

  async function guardar(p: { leido: Leido; tipo: string; doc: DocForm; vehiculoSel: string; nuevo: NuevoForm }) {
    setError("");
    setFase("guardando");
    const veh = vehiculos.find((v) => v.id === p.vehiculoSel) ?? null;
    const actualizar = datosLeidos(p.leido.campos, p.tipo, p.doc.emisor);
    try {
      const res = await fetch("/api/vehiculos/documentos/confirmar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          archivoUrl: p.leido.archivoUrl,
          archivoTipo: p.leido.archivoTipo,
          tipo: p.tipo,
          ...p.doc,
          // Un archivo con varios cupones: una cuota por vencimiento (si se cambió el tipo, no se mandan).
          cuotas: p.tipo === "cupon_seguro" ? (p.leido.campos?.cuotas ?? []) : [],
          ...(p.vehiculoSel === "nuevo"
            ? { nuevoVehiculo: p.nuevo }
            : { vehiculoId: p.vehiculoSel, actualizar }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `No se pudo guardar (${res.status})`);

      const cambios = veh
        ? (Object.keys(actualizar) as CampoVehiculo[]).filter((k) => !igual(veh[k], actualizar[k])).map((k) => `${LABEL_CAMPO[k]}: ${actualizar[k]}`)
        : [];
      const nCuotas = p.tipo === "cupon_seguro" ? (p.leido.campos?.cuotas.length ?? 0) : 0;
      const vto = nCuotas > 1
        ? ` · ${nCuotas} cuotas`
        : p.doc.vencimiento ? ` · vence ${p.doc.vencimiento.split("-").reverse().join("/")}` : "";
      const texto = data.vehiculoCreado
        ? `Vehículo ${p.nuevo.patente} dado de alta y ${p.doc.nombre} registrado${vto}.`
        : `${p.doc.nombre} registrado${vto}.${cambios.length ? ` Vehículo actualizado — ${cambios.join(" · ")}.` : ""}`;
      setOk({ texto, vehiculoId: data.vehiculoId });
      setLeido(null);
      setFase("elegir");
      if (modo === "nuevo") router.push(`/admin/vehiculos/${data.vehiculoId}`);
      else router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
      setLeido(p.leido);
      setFase("revisar");
    }
  }

  async function leer(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setError("");
    setOk(null);
    setAviso("");
    let archivo: Blob = f;
    if (f.type.startsWith("image/")) archivo = await achicarFoto(f, 2400, 0.88);
    else if (f.type !== "application/pdf") return setError("Solo PDF, JPG o PNG.");
    if (archivo.size > MAX_ARCHIVO) return setError("El archivo supera 4 MB.");

    setFase("leyendo");
    const fd = new FormData();
    fd.append("archivo", archivo, f.type.startsWith("image/") ? "documento.jpg" : f.name);
    let data: { archivoUrl: string; archivoTipo: string; campos: CamposDocVehiculo | null; vehiculoSugeridoId: string | null; aviso: string | null; error?: string };
    try {
      const res = await fetch("/api/vehiculos/documentos/leer", { method: "POST", body: fd });
      data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `No se pudo procesar el archivo (${res.status})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo procesar el archivo");
      setFase("elegir");
      return;
    }

    const campos = data.campos;
    const tipoDoc = campos ? TIPO_POR_CLASE[campos.clase] : "seguro_vehiculo";
    const docForm: DocForm = {
      nombre: campos ? `${NOMBRE_POR_CLASE[campos.clase]}${campos.compania ? ` — ${campos.compania}` : ""}` : TIPOS_DOCUMENTO[tipoDoc].label,
      emisor: campos?.compania ?? "",
      numero: campos?.numero ?? "",
      fecha: campos?.fechaEmision ?? campos?.vigenciaDesde ?? "",
      vencimiento: campos?.cuotas[0]?.vencimiento ?? campos?.vigenciaHasta ?? "",
      monto: campos?.monto != null ? String(campos.monto) : "",
      notas: [
        campos?.cobertura && `Cobertura: ${campos.cobertura}`,
        campos?.titular && `Titular: ${campos.titular}`,
        campos?.vigenciaDesde && `Vigencia desde ${campos.vigenciaDesde.split("-").reverse().join("/")}`,
      ].filter(Boolean).join(" · "),
    };
    const sel = fijo ?? data.vehiculoSugeridoId ?? (campos?.patente ? "nuevo" : "");
    const nuevoForm: NuevoForm = {
      patente: campos?.patente ?? "",
      marca: campos?.marca ?? "",
      modelo: campos?.modelo ?? "",
      anio: campos?.anio ? String(campos.anio) : "",
      tipo: "Camión",
      motor: campos?.motor ?? "",
      chasis: campos?.chasis ?? "",
    };
    const l: Leido = { archivoUrl: data.archivoUrl, archivoTipo: data.archivoTipo, campos, aviso: data.aviso };
    setLeido(l);
    setTipo(tipoDoc);
    setDoc(docForm);
    setVehiculoSel(sel);
    setNuevo(nuevoForm);

    // ¿Se puede guardar sin preguntar nada?
    const veh = vehiculos.find((v) => v.id === sel) ?? null;
    const falta: string[] = [];
    if (!campos) falta.push("los datos del documento");
    if (!sel) falta.push("el vehículo (no se leyó el dominio)");
    if (sel === "nuevo" && !nuevoForm.patente) falta.push("la patente");
    if (vtoObligatorio(tipoDoc) && !docForm.vencimiento) falta.push(tipoDoc === "cupon_seguro" ? "el vencimiento de la cuota" : "hasta cuándo cubre / vence");
    if (tipoDoc === "pago_seguro" && !docForm.fecha) falta.push("la fecha de pago");
    if (tipoDoc === "seguro_vehiculo" && !docForm.emisor) falta.push("la compañía");
    const patenteDistinta = !!(campos?.patente && veh && !igual(campos.patente, veh.patente));

    if (!falta.length && !patenteDistinta) {
      await guardar({ leido: l, tipo: tipoDoc, doc: docForm, vehiculoSel: sel, nuevo: nuevoForm });
      return;
    }
    setAviso(
      patenteDistinta
        ? `El documento es del dominio ${campos!.patente} pero estás en el vehículo ${veh!.patente}. Revisá antes de guardar.`
        : data.aviso ?? `No se pudo leer ${falta.join(", ")}: completalo y guardá.`
    );
    setFase("revisar");
  }

  if (fase !== "revisar") {
    return (
      <div className="space-y-3">
        <label
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-oro/40 bg-blanco px-4 py-6 text-center hover:border-oro ${fase !== "elegir" ? "pointer-events-none opacity-70" : ""}`}
        >
          {fase !== "elegir" ? <ScanText className="size-7 animate-pulse text-oro" aria-hidden /> : <FileUp className="size-7 text-oro" aria-hidden />}
          <span className="text-sm font-semibold text-navy">
            {fase === "leyendo" ? "Leyendo el documento…" : fase === "guardando" ? "Guardando…" : modo === "nuevo" ? "Subir la póliza o la cédula del vehículo" : "Subir póliza, recibo del seguro, VTV o cédula"}
          </span>
          <span className="text-xs text-acero">
            PDF, JPG o PNG · máx. 4 MB. Se leen los datos y se guardan solos{modo === "nuevo" ? ": crea el vehículo con patente, marca, modelo, motor, chasis y seguro" : ""}.
          </span>
          <input type="file" className="sr-only" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" onChange={leer} disabled={fase !== "elegir"} />
        </label>
        {error && <FormMessage>{error}</FormMessage>}
        {ok && (
          <FormMessage tone="success">
            {ok.texto}
            {!fijo && modo !== "nuevo" && (
              <> <Link href={`/admin/vehiculos/${ok.vehiculoId}`} className="font-semibold underline">Ver vehículo</Link></>
            )}
          </FormMessage>
        )}
      </div>
    );
  }

  const veh = vehiculos.find((v) => v.id === vehiculoSel) ?? null;
  const requiereVto = vtoObligatorio(tipo);

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (leido) void guardar({ leido, tipo, doc, vehiculoSel, nuevo }); }}
      className="space-y-1"
    >
      {aviso && (
        <FormMessage tone="warning" className="mb-3">
          <AlertTriangle className="mr-1 inline size-4" aria-hidden />
          {aviso}
        </FormMessage>
      )}

      <FormSection title="Documento" description="Queda en Documentos y, con vencimiento, en las alertas de Vencimientos.">
        <Field label="Tipo" required>
          <Select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {TIPOS_DOC_VEHICULO.map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
          </Select>
        </Field>
        <Field label="Nombre" required>
          <Input value={doc.nombre} onChange={(e) => setDoc({ ...doc, nombre: e.target.value })} required maxLength={200} />
        </Field>
        <Field label={tipo === "seguro_vehiculo" || tipo === "pago_seguro" ? "Compañía de seguro" : "Emisor"} required={tipo === "seguro_vehiculo"}>
          <Input value={doc.emisor} onChange={(e) => setDoc({ ...doc, emisor: e.target.value })} required={tipo === "seguro_vehiculo"} maxLength={120} />
        </Field>
        <Field label={tipo === "seguro_vehiculo" ? "N° de póliza" : "Número"}>
          <Input value={doc.numero} onChange={(e) => setDoc({ ...doc, numero: e.target.value })} maxLength={60} />
        </Field>
        <Field label={tipo === "pago_seguro" ? "Fecha de pago" : "Fecha de emisión"}>
          <Input type="date" value={doc.fecha} onChange={(e) => setDoc({ ...doc, fecha: e.target.value })} />
        </Field>
        <Field
          label={tipo === "seguro_vehiculo" ? "Cubierto hasta" : tipo === "cupon_seguro" ? "Vencimiento de la cuota" : "Vencimiento"}
          required={requiereVto}
        >
          <Input type="date" value={doc.vencimiento} onChange={(e) => setDoc({ ...doc, vencimiento: e.target.value })} required={requiereVto} />
        </Field>
        <Field label="Monto pagado">
          <Input inputMode="decimal" value={doc.monto} onChange={(e) => setDoc({ ...doc, monto: e.target.value })} placeholder="0,00" />
        </Field>
        <Field label="Notas" span="full">
          <Textarea rows={2} value={doc.notas} onChange={(e) => setDoc({ ...doc, notas: e.target.value })} maxLength={2000} />
        </Field>
      </FormSection>

      <FormSection
        title="Vehículo"
        description={
          vehiculoSel === "nuevo"
            ? "Se da de alta con estos datos."
            : "Los datos leídos (marca, modelo, año, motor, chasis y compañía) se guardan en el vehículo."
        }
      >
        {!fijo && (
          <Field label="Vehículo" required span="full">
            <Select value={vehiculoSel} required onChange={(e) => setVehiculoSel(e.target.value)}>
              <option value="">— Elegí —</option>
              {vehiculos.map((v) => <option key={v.id} value={v.id}>{v.patente} · {v.marca} {v.modelo}</option>)}
              <option value="nuevo">+ Dar de alta un vehículo nuevo con estos datos</option>
            </Select>
          </Field>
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
        ) : veh ? (
          <p className="text-xs text-acero sm:col-span-2">
            {veh.patente} · {veh.marca} {veh.modelo}
            {c?.patente && !igual(c.patente, veh.patente) && <> · <strong className="text-amber-700">el documento dice {c.patente}</strong></>}
          </p>
        ) : null}
      </FormSection>

      {error && <FormMessage className="mt-4">{error}</FormMessage>}
      <FormActions>
        <ActionButton type="submit" size="md">Guardar</ActionButton>
        <ActionButton variant="secondary" size="md" onClick={() => { setLeido(null); setAviso(""); setFase("elegir"); }}>
          Cancelar
        </ActionButton>
      </FormActions>
    </form>
  );
}
