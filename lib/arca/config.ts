// Configuración y credenciales de ARCA guardadas cifradas en ConfigSecreto.
import { guardarSecreto, leerSecreto } from "../config-secreto";

export type Ambiente = "homologacion" | "produccion";
export type ArcaConfig = { ambiente: Ambiente; puntoVenta: number };

export const K = {
  key: "ARCA_PRIVATE_KEY",
  csr: "ARCA_CSR",
  cert: "ARCA_CERT",
  config: "ARCA_CONFIG",
  ta: (amb: Ambiente) => `ARCA_TA_${amb}`,
  taServicio: (amb: Ambiente, servicio: string) => `ARCA_TA_${amb}_${servicio}`,
} as const;

export const URLS: Record<Ambiente, { wsaa: string; wsfe: string }> = {
  homologacion: {
    wsaa: "https://wsaahomo.afip.gov.ar/ws/services/LoginCms",
    wsfe: "https://wswhomo.afip.gov.ar/wsfev1/service.asmx",
  },
  produccion: {
    wsaa: "https://wsaa.afip.gov.ar/ws/services/LoginCms",
    wsfe: "https://servicios1.afip.gov.ar/wsfev1/service.asmx",
  },
};

export async function leerConfig(): Promise<ArcaConfig> {
  const raw = await leerSecreto(K.config);
  try {
    const c = raw ? (JSON.parse(raw) as Partial<ArcaConfig>) : {};
    return {
      ambiente: c.ambiente === "produccion" ? "produccion" : "homologacion",
      puntoVenta: Number.isInteger(c.puntoVenta) && c.puntoVenta! > 0 ? c.puntoVenta! : 1,
    };
  } catch {
    return { ambiente: "homologacion", puntoVenta: 1 };
  }
}

export async function guardarConfig(c: ArcaConfig) {
  await guardarSecreto(K.config, JSON.stringify(c));
}

export async function credenciales(): Promise<{ keyPem: string | null; csrPem: string | null; certPem: string | null }> {
  const [keyPem, csrPem, certPem] = await Promise.all([leerSecreto(K.key), leerSecreto(K.csr), leerSecreto(K.cert)]);
  return { keyPem, csrPem, certPem };
}
