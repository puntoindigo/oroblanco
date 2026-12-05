// WSAA: autenticación. Arma el TRA, lo firma (CMS) y pide token+sign. Cachea el TA hasta su vencimiento.
import { firmarCms } from "./crypto";
import { credenciales, K, URLS, type Ambiente } from "./config";
import { guardarSecreto, leerSecreto } from "../config-secreto";
import { esc, soapFault, tag, unesc } from "./xml";

export type TA = { token: string; sign: string; expira: string };

/** Fecha ISO con offset -03:00 (hora Argentina). */
export function isoAR(d: Date): string {
  const local = new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 19);
  return `${local}-03:00`;
}

export function armarTRA(servicio: string, ahora = new Date()): string {
  const desde = new Date(ahora.getTime() - 10 * 60_000);
  const hasta = new Date(ahora.getTime() + 10 * 60_000);
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<loginTicketRequest version="1.0"><header>` +
    `<uniqueId>${Math.floor(ahora.getTime() / 1000)}</uniqueId>` +
    `<generationTime>${isoAR(desde)}</generationTime>` +
    `<expirationTime>${isoAR(hasta)}</expirationTime>` +
    `</header><service>${esc(servicio)}</service></loginTicketRequest>`
  );
}

export function sobreLoginCms(cmsBase64: string): string {
  return (
    `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wsaa="http://wsaa.view.sua.dvadac.desein.afip.gov">` +
    `<soapenv:Header/><soapenv:Body><wsaa:loginCms><wsaa:in0>${cmsBase64}</wsaa:in0></wsaa:loginCms></soapenv:Body></soapenv:Envelope>`
  );
}

/** Parsea la respuesta de loginCms. Lanza con el mensaje de ARCA si es un Fault. */
export function parsearLoginCms(xml: string): TA {
  const fault = soapFault(xml);
  if (fault) throw new Error(`WSAA: ${fault}`);
  const ret = tag(xml, "loginCmsReturn");
  if (!ret) throw new Error("WSAA: respuesta sin loginCmsReturn");
  const ticket = unesc(ret);
  const token = tag(ticket, "token");
  const sign = tag(ticket, "sign");
  const expira = tag(ticket, "expirationTime");
  if (!token || !sign || !expira) throw new Error("WSAA: ticket incompleto");
  return { token, sign, expira };
}

/** Devuelve un TA vigente (cacheado, o pidiendo uno nuevo). */
export async function obtenerTA(ambiente: Ambiente, servicio = "wsfe"): Promise<TA> {
  // Un TA por servicio: el de wsfe conserva su clave histórica.
  const cacheKey = servicio === "wsfe" ? K.ta(ambiente) : K.taServicio(ambiente, servicio);
  const cache = await leerSecreto(cacheKey);
  if (cache) {
    try {
      const ta = JSON.parse(cache) as TA;
      if (new Date(ta.expira).getTime() - Date.now() > 10 * 60_000) return ta;
    } catch {
      /* se pide uno nuevo */
    }
  }
  const { keyPem, certPem } = await credenciales();
  if (!keyPem || !certPem) throw new Error("Faltan la clave o el certificado de ARCA: configuralos en Integraciones.");

  const cms = firmarCms(armarTRA(servicio), certPem, keyPem);
  const res = await fetch(URLS[ambiente].wsaa, {
    method: "POST",
    headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: '""' },
    body: sobreLoginCms(cms),
    signal: AbortSignal.timeout(30_000),
  });
  const xml = await res.text();
  const ta = parsearLoginCms(xml);
  await guardarSecreto(cacheKey, JSON.stringify(ta));
  return ta;
}
