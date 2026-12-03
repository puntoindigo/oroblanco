// Claves, CSR, certificado y firma CMS (PKCS#7) para WSAA, con node-forge.
import forge from "node-forge";

export const EMPRESA = {
  cuit: "30718188403",
  razonSocial: "TRANSPORTE Y LOGISTICA ORO BLANCO S.A.S.",
  cn: "oroblanco",
};

/** Genera clave RSA 2048 y un CSR con los datos que pide ARCA. */
export function generarClaveYCsr(): { keyPem: string; csrPem: string } {
  const keys = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const csr = forge.pki.createCertificationRequest();
  csr.publicKey = keys.publicKey;
  csr.setSubject([
    { name: "countryName", value: "AR" },
    { name: "organizationName", value: EMPRESA.razonSocial },
    { name: "commonName", value: EMPRESA.cn },
    { type: "2.5.4.5", value: `CUIT ${EMPRESA.cuit}` }, // serialNumber
  ]);
  csr.sign(keys.privateKey, forge.md.sha256.create());
  return {
    keyPem: forge.pki.privateKeyToPem(keys.privateKey),
    csrPem: forge.pki.certificationRequestToPem(csr),
  };
}

export type InfoCertificado = {
  ok: boolean;
  error?: string;
  sujeto?: string;
  emisor?: string;
  desde?: string;
  hasta?: string;
  vencido?: boolean;
};

function dn(attrs: forge.pki.CertificateField[]): string {
  return attrs.map((a) => `${a.shortName ?? a.name ?? a.type}=${a.value}`).join(", ");
}

/** Valida que el certificado sea PEM válido y corresponda a la clave privada (mismo módulo). */
export function validarCertificado(certPem: string, keyPem: string): InfoCertificado {
  let cert: forge.pki.Certificate;
  try {
    cert = forge.pki.certificateFromPem(certPem.trim());
  } catch {
    return { ok: false, error: "No es un certificado PEM válido (debe empezar con -----BEGIN CERTIFICATE-----)." };
  }
  const key = forge.pki.privateKeyFromPem(keyPem) as forge.pki.rsa.PrivateKey;
  const pub = cert.publicKey as forge.pki.rsa.PublicKey;
  const info: InfoCertificado = {
    ok: true,
    sujeto: dn(cert.subject.attributes),
    emisor: dn(cert.issuer.attributes),
    desde: cert.validity.notBefore.toISOString(),
    hasta: cert.validity.notAfter.toISOString(),
    vencido: cert.validity.notAfter.getTime() < Date.now(),
  };
  if (!pub.n || pub.n.compareTo(key.n) !== 0) {
    return { ...info, ok: false, error: "El certificado no corresponde a la clave generada acá. Subí el CSR que generaste en esta pantalla." };
  }
  return info;
}

/** Firma el TRA como CMS SignedData con el contenido adjunto; devuelve base64 (DER). */
export function firmarCms(contenido: string, certPem: string, keyPem: string): string {
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(contenido, "utf8");
  const cert = forge.pki.certificateFromPem(certPem);
  p7.addCertificate(cert);
  p7.addSigner({
    key: forge.pki.privateKeyFromPem(keyPem),
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() as unknown as string },
    ],
  });
  p7.sign();
  const der = forge.asn1.toDer(p7.toAsn1()).getBytes();
  return forge.util.encode64(der);
}
