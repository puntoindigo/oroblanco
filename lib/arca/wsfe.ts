// WSFEv1: factura electrónica. SOAP armado a mano.
import { EMPRESA } from "./crypto";
import { URLS, type Ambiente } from "./config";
import type { TA } from "./wsaa";
import { esc, mensajes, soapFault, tag, unesc, type MsgArca } from "./xml";

const NS = "http://ar.gov.afip.dif.FEV1/";

function sobre(metodo: string, cuerpo: string): string {
  return (
    `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ar="${NS}">` +
    `<soap:Header/><soap:Body><ar:${metodo}>${cuerpo}</ar:${metodo}></soap:Body></soap:Envelope>`
  );
}

function auth(ta: TA): string {
  return `<ar:Auth><ar:Token>${esc(ta.token)}</ar:Token><ar:Sign>${esc(ta.sign)}</ar:Sign><ar:Cuit>${EMPRESA.cuit}</ar:Cuit></ar:Auth>`;
}

async function llamar(ambiente: Ambiente, metodo: string, cuerpo: string): Promise<string> {
  const res = await fetch(URLS[ambiente].wsfe, {
    method: "POST",
    headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: `"${NS}${metodo}"` },
    body: sobre(metodo, cuerpo),
    signal: AbortSignal.timeout(45_000),
  });
  const xml = await res.text();
  const fault = soapFault(xml);
  if (fault) throw new Error(`WSFE ${metodo}: ${fault}`);
  return xml;
}

export async function feDummy(ambiente: Ambiente) {
  const xml = await llamar(ambiente, "FEDummy", "");
  return { appServer: tag(xml, "AppServer"), dbServer: tag(xml, "DbServer"), authServer: tag(xml, "AuthServer") };
}

export function parsearUltimo(xml: string): { numero: number; errores: MsgArca[] } {
  const errores = mensajes(tag(xml, "Errors"), "Err");
  return { numero: Number(tag(xml, "CbteNro") ?? 0), errores };
}

export async function ultimoAutorizado(ambiente: Ambiente, ta: TA, ptoVta: number, cbteTipo: number) {
  const xml = await llamar(
    ambiente,
    "FECompUltimoAutorizado",
    `${auth(ta)}<ar:PtoVta>${ptoVta}</ar:PtoVta><ar:CbteTipo>${cbteTipo}</ar:CbteTipo>`
  );
  const r = parsearUltimo(xml);
  if (r.errores.length) throw new Error(`WSFE: ${r.errores.map((e) => `${e.code} ${e.msg}`).join("; ")}`);
  return r.numero;
}

export type SolicitudCAE = {
  ptoVta: number;
  cbteTipo: number; // 1 = Factura A, 6 = Factura B
  concepto: 1 | 2 | 3;
  docTipo: number; // 80 CUIT, 99 consumidor final
  docNro: string;
  numero: number;
  fecha: string; // yyyymmdd
  servDesde?: string;
  servHasta?: string;
  vtoPago?: string;
  neto: number;
  iva: number;
  total: number;
  condicionIvaReceptor: number; // RG 5616: 1 RI, 4 Exento, 5 CF, 6 Monotributo
};

const m2 = (n: number) => n.toFixed(2);

export function armarFECAESolicitar(ta: TA, s: SolicitudCAE): string {
  const serv =
    s.concepto !== 1
      ? `<ar:FchServDesde>${s.servDesde}</ar:FchServDesde><ar:FchServHasta>${s.servHasta}</ar:FchServHasta><ar:FchVtoPago>${s.vtoPago}</ar:FchVtoPago>`
      : "";
  return (
    `${auth(ta)}<ar:FeCAEReq>` +
    `<ar:FeCabReq><ar:CantReg>1</ar:CantReg><ar:PtoVta>${s.ptoVta}</ar:PtoVta><ar:CbteTipo>${s.cbteTipo}</ar:CbteTipo></ar:FeCabReq>` +
    `<ar:FeDetReq><ar:FECAEDetRequest>` +
    `<ar:Concepto>${s.concepto}</ar:Concepto><ar:DocTipo>${s.docTipo}</ar:DocTipo><ar:DocNro>${esc(s.docNro)}</ar:DocNro>` +
    `<ar:CbteDesde>${s.numero}</ar:CbteDesde><ar:CbteHasta>${s.numero}</ar:CbteHasta><ar:CbteFch>${s.fecha}</ar:CbteFch>` +
    `<ar:ImpTotal>${m2(s.total)}</ar:ImpTotal><ar:ImpTotConc>0.00</ar:ImpTotConc><ar:ImpNeto>${m2(s.neto)}</ar:ImpNeto>` +
    `<ar:ImpOpEx>0.00</ar:ImpOpEx><ar:ImpTrib>0.00</ar:ImpTrib><ar:ImpIVA>${m2(s.iva)}</ar:ImpIVA>` +
    serv +
    `<ar:MonId>PES</ar:MonId><ar:MonCotiz>1</ar:MonCotiz>` +
    `<ar:CondicionIVAReceptorId>${s.condicionIvaReceptor}</ar:CondicionIVAReceptorId>` +
    `<ar:Iva><ar:AlicIva><ar:Id>5</ar:Id><ar:BaseImp>${m2(s.neto)}</ar:BaseImp><ar:Importe>${m2(s.iva)}</ar:Importe></ar:AlicIva></ar:Iva>` +
    `</ar:FECAEDetRequest></ar:FeDetReq></ar:FeCAEReq>`
  );
}

export type RespuestaCAE = {
  resultado: string; // A aprobado, R rechazado, P parcial
  cae: string | null;
  caeVto: string | null; // yyyymmdd
  observaciones: MsgArca[];
  errores: MsgArca[];
};

export function parsearFECAESolicitar(xml: string): RespuestaCAE {
  const det = tag(xml, "FECAEDetResponse") ?? "";
  const cae = tag(det, "CAE");
  return {
    resultado: tag(det, "Resultado") ?? tag(tag(xml, "FeCabResp") ?? "", "Resultado") ?? "R",
    cae: cae && /^\d+$/.test(cae) ? cae : null,
    caeVto: tag(det, "CAEFchVto") || null,
    observaciones: mensajes(tag(det, "Observaciones"), "Obs"),
    errores: mensajes(tag(xml, "Errors"), "Err"),
  };
}

export async function solicitarCAE(ambiente: Ambiente, ta: TA, s: SolicitudCAE): Promise<RespuestaCAE & { xml: string }> {
  const xml = await llamar(ambiente, "FECAESolicitar", armarFECAESolicitar(ta, s));
  return { ...parsearFECAESolicitar(xml), xml };
}

/** Comprobante tal como lo devuelve FECompConsultar (solo lectura). */
export type ComprobanteConsultado = {
  cbteTipo: number;
  ptoVta: number;
  numero: number;
  concepto: number;
  docTipo: number;
  docNro: string;
  fecha: string; // yyyymmdd
  neto: number;
  noGravado: number;
  exento: number;
  tributos: number;
  iva: number;
  total: number;
  monId: string;
  monCotiz: number;
  cae: string | null; // CodAutorizacion
  caeVto: string | null; // yyyymmdd
  resultado: string;
};

export type RespuestaConsulta = {
  comprobante: ComprobanteConsultado | null;
  /** true cuando ARCA dice que el comprobante no existe (error 602). */
  inexistente: boolean;
  errores: MsgArca[];
};

export function armarFECompConsultar(ta: TA, ptoVta: number, cbteTipo: number, numero: number): string {
  return (
    `${auth(ta)}<ar:FeCompConsReq>` +
    `<ar:CbteTipo>${esc(cbteTipo)}</ar:CbteTipo><ar:CbteNro>${esc(numero)}</ar:CbteNro><ar:PtoVta>${esc(ptoVta)}</ar:PtoVta>` +
    `</ar:FeCompConsReq>`
  );
}

const numeroXml = (v: string | null) => {
  const n = Number(v ?? "");
  return Number.isFinite(n) ? n : 0;
};
const entero = (v: string | null) => {
  const n = Number(v ?? "");
  return Number.isInteger(n) ? n : 0;
};

export function parsearFECompConsultar(xml: string): RespuestaConsulta {
  const errores = mensajes(tag(xml, "Errors"), "Err");
  const r = tag(xml, "ResultGet");
  if (!r) {
    return { comprobante: null, inexistente: errores.some((e) => e.code === "602"), errores };
  }
  const cae = tag(r, "CodAutorizacion");
  const fch = tag(r, "CbteFch") ?? "";
  const vto = tag(r, "FchVto") ?? "";
  return {
    comprobante: {
      cbteTipo: entero(tag(r, "CbteTipo")),
      ptoVta: entero(tag(r, "PtoVta")),
      numero: entero(tag(r, "CbteDesde")),
      concepto: entero(tag(r, "Concepto")),
      docTipo: entero(tag(r, "DocTipo")),
      docNro: (tag(r, "DocNro") ?? "").replace(/\D/g, "").slice(0, 20),
      fecha: /^\d{8}$/.test(fch) ? fch : "",
      neto: numeroXml(tag(r, "ImpNeto")),
      noGravado: numeroXml(tag(r, "ImpTotConc")),
      exento: numeroXml(tag(r, "ImpOpEx")),
      tributos: numeroXml(tag(r, "ImpTrib")),
      iva: numeroXml(tag(r, "ImpIVA")),
      total: numeroXml(tag(r, "ImpTotal")),
      monId: unesc(tag(r, "MonId") ?? "PES").slice(0, 5),
      monCotiz: numeroXml(tag(r, "MonCotiz")) || 1,
      cae: cae && /^\d+$/.test(cae) ? cae : null,
      caeVto: /^\d{8}$/.test(vto) ? vto : null,
      resultado: tag(r, "Resultado") ?? "",
    },
    inexistente: false,
    errores,
  };
}

/** FECompConsultar: trae un comprobante ya autorizado. Solo lectura, no emite nada. */
export async function consultarComprobante(
  ambiente: Ambiente,
  ta: TA,
  ptoVta: number,
  cbteTipo: number,
  numero: number
): Promise<RespuestaConsulta> {
  if (![ptoVta, cbteTipo, numero].every((n) => Number.isInteger(n) && n > 0 && n < 1e9)) {
    throw new Error("FECompConsultar: parámetros inválidos");
  }
  const xml = await llamar(ambiente, "FECompConsultar", armarFECompConsultar(ta, ptoVta, cbteTipo, numero));
  return parsearFECompConsultar(xml);
}
