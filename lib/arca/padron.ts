// Padrón de ARCA: razón social (y condición IVA si se puede) de un CUIT.
// Prueba la constancia de inscripción (A5) y después el padrón A13. Cada servicio tiene que estar
// asociado al certificado en ARCA; si no lo está, o no hay certificado, devuelve null sin romper.
import { credenciales, leerConfig, type Ambiente } from "./config";
import { EMPRESA, validarCertificado } from "./crypto";
import { obtenerTA, type TA } from "./wsaa";
import { esc, soapFault, tag, tags, unesc } from "./xml";

export type CondicionIva = "RI" | "MONOTRIBUTO" | "EXENTO";
export type PersonaPadron = { razonSocial: string; condicionIva: CondicionIva | null; servicio: string };

type Servicio = { id: string; ns: string; metodo: string; url: Record<Ambiente, string> };

const SERVICIOS: Servicio[] = [
  {
    id: "ws_sr_constancia_inscripcion",
    ns: "http://a5.soap.ws.server.puc.sr/",
    metodo: "getPersona_v2",
    url: {
      homologacion: "https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA5",
      produccion: "https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA5",
    },
  },
  {
    id: "ws_sr_padron_a13",
    ns: "http://a13.soap.ws.server.puc.sr/",
    metodo: "getPersona",
    url: {
      homologacion: "https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA13",
      produccion: "https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA13",
    },
  },
];

export const SERVICIOS_PADRON = SERVICIOS.map((s) => s.id);

export function sobreGetPersona(s: Pick<Servicio, "ns" | "metodo">, ta: TA, cuitRepresentada: string, idPersona: string): string {
  return (
    `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:a="${s.ns}">` +
    `<soapenv:Header/><soapenv:Body><a:${s.metodo}>` +
    `<token>${esc(ta.token)}</token><sign>${esc(ta.sign)}</sign>` +
    `<cuitRepresentada>${esc(cuitRepresentada)}</cuitRepresentada><idPersona>${esc(idPersona)}</idPersona>` +
    `</a:${s.metodo}></soapenv:Body></soapenv:Envelope>`
  );
}

/** Parsea la respuesta de A5 (datosGenerales) o A13 (persona). null si no trae nombre. Lanza si es un Fault. */
export function parsearPersona(xml: string): Omit<PersonaPadron, "servicio"> | null {
  const fault = soapFault(xml);
  if (fault) throw new Error(fault);
  const ret = tag(xml, "personaReturn");
  if (!ret) return null;
  const datos = tag(ret, "datosGenerales") ?? tag(ret, "persona") ?? ret;
  const razon = tag(datos, "razonSocial");
  const persona = [tag(datos, "apellido"), tag(datos, "nombre")].filter(Boolean).join(" ");
  const razonSocial = unesc(razon || persona).replace(/\s+/g, " ").trim();
  if (!razonSocial) {
    const err = tag(ret, "errorConstancia");
    if (err) throw new Error(unesc(tags(err, "error").join(" · ") || "Sin constancia"));
    return null;
  }
  let condicionIva: CondicionIva | null = null;
  if (tag(ret, "datosMonotributo")) condicionIva = "MONOTRIBUTO";
  else {
    const impuestos = tags(tag(ret, "datosRegimenGeneral") ?? "", "idImpuesto");
    if (impuestos.includes("30")) condicionIva = "RI";
    else if (impuestos.includes("32")) condicionIva = "EXENTO";
  }
  return { razonSocial: razonSocial.slice(0, 200), condicionIva };
}

/**
 * Busca un CUIT en el padrón. Devuelve null (con el motivo) si no hay certificado válido,
 * el servicio no está habilitado o ARCA no responde: el que llama deja el nombre a mano.
 */
export async function consultarPadron(cuit: string): Promise<{ persona: PersonaPadron | null; motivo: string | null }> {
  const { keyPem, certPem } = await credenciales();
  const cert = certPem && keyPem ? validarCertificado(certPem, keyPem) : null;
  if (!cert?.ok || cert.vencido) return { persona: null, motivo: "ARCA sin certificado configurado" };
  const { ambiente } = await leerConfig();
  const motivos: string[] = [];
  for (const s of SERVICIOS) {
    try {
      const ta = await obtenerTA(ambiente, s.id);
      const res = await fetch(s.url[ambiente], {
        method: "POST",
        headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: '""' },
        body: sobreGetPersona(s, ta, EMPRESA.cuit, cuit),
        signal: AbortSignal.timeout(15_000),
      });
      const persona = parsearPersona(await res.text());
      if (persona) return { persona: { ...persona, servicio: s.id }, motivo: null };
      motivos.push(`${s.id}: sin datos`);
    } catch (e) {
      motivos.push(`${s.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { persona: null, motivo: motivos.join(" · ") };
}
