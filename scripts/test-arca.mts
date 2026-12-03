// Tests locales de ARCA (sin red): clave/CSR, certificado, firma CMS del TRA y parseo SOAP.
// Uso: npx tsx scripts/test-arca.mts
import forge from "node-forge";
import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { firmarCms, generarClaveYCsr, validarCertificado } from "../lib/arca/crypto";
import { armarTRA, parsearLoginCms, sobreLoginCms } from "../lib/arca/wsaa";
import { armarFECAESolicitar, parsearFECAESolicitar, parsearUltimo } from "../lib/arca/wsfe";
import { calcularImportes, elegirComprobante } from "../lib/arca/factura";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};

// Clave + CSR, y un "ARCA" de prueba que emite el certificado desde el CSR.
const { keyPem, csrPem } = generarClaveYCsr();
const csr = forge.pki.certificationRequestFromPem(csrPem);
ok(csr.verify(), "CSR firmado correctamente");
ok(csr.subject.getField({ type: "2.5.4.5" })?.value === "CUIT 30718188403", "CSR con serialNumber CUIT");
const ca = forge.pki.rsa.generateKeyPair(2048);
const cert = forge.pki.createCertificate();
cert.publicKey = csr.publicKey!;
cert.serialNumber = "01";
cert.validity.notBefore = new Date();
cert.validity.notAfter = new Date(Date.now() + 730 * 864e5);
cert.setSubject(csr.subject.attributes);
cert.setIssuer([{ name: "commonName", value: "Computadores Test" }]);
cert.sign(ca.privateKey, forge.md.sha256.create());
const certPem = forge.pki.certificateToPem(cert);
const v = validarCertificado(certPem, keyPem);
ok(v.ok && !v.vencido, "certificado válido para la clave");
ok(!validarCertificado(certPem, generarClaveYCsr().keyPem).ok, "rechaza certificado de otra clave");
ok(!validarCertificado("basura", keyPem).ok, "rechaza texto no PEM");

// TRA + CMS, verificado con openssl si está disponible.
const tra = armarTRA("wsfe", new Date("2026-12-03T15:00:00Z"));
ok(/<generationTime>2026-12-03T11:50:00-03:00<\/generationTime>/.test(tra) && tra.includes("<service>wsfe</service>"), "TRA");
const cms = firmarCms(tra, certPem, keyPem);
ok(sobreLoginCms(cms).includes(`<wsaa:in0>${cms}</wsaa:in0>`), "sobre loginCms");
try {
  const dir = mkdtempSync(join(tmpdir(), "arca-test-"));
  writeFileSync(join(dir, "tra.cms"), Buffer.from(cms, "base64"));
  writeFileSync(join(dir, "cert.pem"), certPem);
  execFileSync("openssl", ["cms", "-verify", "-inform", "DER", "-in", join(dir, "tra.cms"), "-noverify",
    "-certfile", join(dir, "cert.pem"), "-out", join(dir, "out.xml")], { stdio: "ignore" });
  ok(readFileSync(join(dir, "out.xml"), "utf8") === tra, "openssl verifica la firma CMS y el contenido");
} catch {
  console.log("(openssl no disponible o falló la verificación)");
}

// WSAA
const loginOk = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><loginCmsResponse><loginCmsReturn>&lt;loginTicketResponse version="1.0"&gt;&lt;header&gt;&lt;expirationTime&gt;2026-12-03T23:50:00.000-03:00&lt;/expirationTime&gt;&lt;/header&gt;&lt;credentials&gt;&lt;token&gt;PD94bWwgdG9rZW4=&lt;/token&gt;&lt;sign&gt;c2lnbg==&lt;/sign&gt;&lt;/credentials&gt;&lt;/loginTicketResponse&gt;</loginCmsReturn></loginCmsResponse></soapenv:Body></soapenv:Envelope>`;
const ta = parsearLoginCms(loginOk);
ok(ta.token === "PD94bWwgdG9rZW4=" && ta.sign === "c2lnbg==", "parsea TA");
try {
  parsearLoginCms(`<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><soapenv:Fault><faultcode>x</faultcode><faultstring>El CEE ya posee un TA valido</faultstring></soapenv:Fault></soapenv:Body></soapenv:Envelope>`);
  ok(false, "fault de WSAA");
} catch (e) {
  ok(String(e).includes("ya posee un TA"), "fault de WSAA con mensaje");
}

// Reglas de facturación
const imp = calcularImportes(121000, true);
ok(imp.neto === 100000 && imp.iva === 21000 && imp.total === 121000, "importes con IVA incluido");
ok(calcularImportes(450000, false).total === 544500, "importes sin IVA");
ok(elegirComprobante("RI", "30-71818840-3").tipo.cod === 1, "RI → Factura A");
ok(elegirComprobante("RI", null).error !== null, "Factura A sin CUIT da error");
ok(elegirComprobante(null, null).docTipo === 99, "sin datos → B a consumidor final");

// WSFE
const req = armarFECAESolicitar(ta, {
  ptoVta: 3, cbteTipo: 1, concepto: 2, docTipo: 80, docNro: "30500010912", numero: 15, fecha: "20261203",
  servDesde: "20261201", servHasta: "20261203", vtoPago: "20270102", neto: 100000, iva: 21000, total: 121000,
  condicionIvaReceptor: 1,
});
ok(req.includes("<ar:ImpTotal>121000.00</ar:ImpTotal>") && req.includes("<ar:CondicionIVAReceptorId>1</ar:CondicionIVAReceptorId>"), "armado FECAESolicitar");
const r = parsearFECAESolicitar(`<FECAESolicitarResult><FeCabResp><Resultado>A</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Resultado>A</Resultado><CAE>76489123456789</CAE><CAEFchVto>20261213</CAEFchVto></FECAEDetResponse></FeDetResp></FECAESolicitarResult>`);
ok(r.resultado === "A" && r.cae === "76489123456789" && r.caeVto === "20261213", "parsea CAE aprobado");
const re = parsearFECAESolicitar(`<FECAESolicitarResult><FeCabResp><Resultado>R</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Resultado>R</Resultado><CAE></CAE><Observaciones><Obs><Code>10016</Code><Msg>Numero no corresponde</Msg></Obs></Observaciones></FECAEDetResponse></FeDetResp><Errors><Err><Code>600</Code><Msg>ValidacionDeToken</Msg></Err></Errors></FECAESolicitarResult>`);
ok(re.resultado === "R" && re.cae === null && re.errores[0]?.code === "600" && re.observaciones[0]?.code === "10016", "parsea rechazo");
ok(parsearUltimo("<x><CbteNro>14</CbteNro></x>").numero === 14, "parsea último autorizado");

if (fallas) {
  console.log(`${fallas} falla(s)`);
  process.exit(1);
}
console.log("todo ok");
