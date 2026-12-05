// Tests de CUIT (dígito verificador, formato) y del parseo del padrón de ARCA (sin red).
// Uso: npx tsx scripts/test-cuit.mts
import { digitoVerificadorCuit, digitosCuit, esCuitValido, formatearCuit, validarCuitDv } from "../lib/cuit";
import { parsearPersona, sobreGetPersona } from "../lib/arca/padron";
import { validarCliente } from "../lib/clientes";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};

// Dígito verificador
ok(digitoVerificadorCuit("3071818840") === 3, "DV de Oro Blanco = 3");
ok(digitoVerificadorCuit("2335250140") === 9, "DV de 23-35250140 = 9");
ok(digitoVerificadorCuit("123") === null, "DV con base corta = null");
ok(esCuitValido("30718188403"), "30718188403 válido");
ok(esCuitValido("30-71818840-3"), "con guiones válido");
ok(esCuitValido("30 71818840 3"), "con espacios válido");
ok(esCuitValido("23-35250140-9"), "23-35250140-9 válido");
ok(esCuitValido("20123456786"), "20123456786 válido");
ok(!esCuitValido("30718188404"), "DV incorrecto inválido");
ok(!esCuitValido("3071818840"), "10 dígitos inválido");
ok(!esCuitValido("307181884031"), "12 dígitos inválido");
ok(!esCuitValido("11718188403"), "prefijo 11 inválido");
ok(!esCuitValido(null) && !esCuitValido(""), "vacío inválido");
const r = validarCuitDv("30-71818840-4");
ok(!r.ok && /verificador/.test(r.error), "mensaje de dígito verificador");
const r2 = validarCuitDv("123");
ok(!r2.ok && /11 dígitos/.test(r2.error), "mensaje de largo");
// Resto 10 (no hay DV posible): 20-00000005-? → suma 10, 11-10 = 10 → null
ok(digitoVerificadorCuit("2000000005") === null || esCuitValido(`2000000005${digitoVerificadorCuit("2000000005")}`), "resto 10 sin DV");
// Todos los DV del 0 al 9 se aceptan solo cuando corresponden
for (let i = 0; i <= 9; i++) {
  const base = `30${String(71818840 + i)}`;
  const dv = digitoVerificadorCuit(base);
  if (dv === null) continue;
  ok(esCuitValido(`${base}${dv}`) && !esCuitValido(`${base}${(dv + 1) % 10}`), `DV ${base} = ${dv}`);
}

// Formato
ok(formatearCuit("30718188403") === "30-71818840-3", "formatear");
ok(formatearCuit(30718188403) === "30-71818840-3", "formatear número");
ok(formatearCuit("123") === "123", "formatear corto deja dígitos");
ok(digitosCuit("30-71818840-3") === "30718188403", "solo dígitos");

// Validación del alta de clientes
const v1 = validarCliente({ nombre: "  ACME SA ", cuit: "30-71818840-3", condicionIva: "RI" });
ok(v1.ok && v1.datos.nombre === "ACME SA" && v1.datos.cuit === "30718188403" && v1.datos.condicionIva === "RI", "alta válida normaliza CUIT");
const v2 = validarCliente({ nombre: "ACME", cuit: "30-71818840-4" });
ok(!v2.ok && /verificador/.test(v2.error), "alta con CUIT inválido rechazada");
const v3 = validarCliente({ nombre: "", cuit: "30718188403" });
ok(!v3.ok && /nombre/.test(v3.error), "alta sin nombre rechazada");
const v4 = validarCliente({ nombre: "Sin CUIT", cuit: "", condicionIva: "OTRA" });
ok(v4.ok && v4.datos.cuit === null && v4.datos.condicionIva === null, "alta sin CUIT ok");

// Padrón ARCA: sobre y parseo
const sobre = sobreGetPersona({ ns: "http://a5.soap.ws.server.puc.sr/", metodo: "getPersona_v2" }, { token: "T<", sign: "S", expira: "" }, "30718188403", "20123456786");
ok(sobre.includes("<a:getPersona_v2>") && sobre.includes("<token>T&lt;</token>") && sobre.includes("<idPersona>20123456786</idPersona>"), "sobre getPersona");

const a5 = `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><ns2:getPersona_v2Response xmlns:ns2="http://a5.soap.ws.server.puc.sr/"><personaReturn>
<datosGenerales><domicilioFiscal><direccion>CALLE 1</direccion></domicilioFiscal><razonSocial>LOGISTICA &amp; FLETES SA</razonSocial><tipoPersona>JURIDICA</tipoPersona></datosGenerales>
<datosRegimenGeneral><impuesto><idImpuesto>10</idImpuesto></impuesto><impuesto><idImpuesto>30</idImpuesto></impuesto></datosRegimenGeneral>
</personaReturn></ns2:getPersona_v2Response></soap:Body></soap:Envelope>`;
const p5 = parsearPersona(a5);
ok(p5?.razonSocial === "LOGISTICA & FLETES SA" && p5.condicionIva === "RI", "A5 jurídica RI");

const a5mono = `<personaReturn><datosGenerales><apellido>PEREZ</apellido><nombre>JUAN CARLOS</nombre></datosGenerales><datosMonotributo><categoriaMonotributo/></datosMonotributo></personaReturn>`;
const pm = parsearPersona(a5mono);
ok(pm?.razonSocial === "PEREZ JUAN CARLOS" && pm.condicionIva === "MONOTRIBUTO", "A5 física monotributo");

const a13 = `<ns2:getPersonaResponse xmlns:ns2="http://a13.soap.ws.server.puc.sr/"><personaReturn><metadata/><persona><apellido>GOMEZ</apellido><nombre>ANA</nombre><idPersona>27111111111</idPersona></persona></personaReturn></ns2:getPersonaResponse>`;
const p13 = parsearPersona(a13);
ok(p13?.razonSocial === "GOMEZ ANA" && p13.condicionIva === null, "A13 persona física");

const fault = `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><soap:Fault><faultcode>soap:Server</faultcode><faultstring>No existe persona con ese Id</faultstring></soap:Fault></soap:Body></soap:Envelope>`;
let msg = "";
try {
  parsearPersona(fault);
} catch (e) {
  msg = (e as Error).message;
}
ok(msg === "No existe persona con ese Id", "Fault del padrón lanza con el mensaje");

const sinConstancia = `<personaReturn><errorConstancia><error>La CUIT no esta activa</error></errorConstancia></personaReturn>`;
msg = "";
try {
  parsearPersona(sinConstancia);
} catch (e) {
  msg = (e as Error).message;
}
ok(msg === "La CUIT no esta activa", "errorConstancia lanza");
ok(parsearPersona("<x/>") === null, "respuesta vacía = null");

console.log(fallas ? `\n${fallas} FALLA(S)` : "\nTodo ok");
process.exit(fallas ? 1 : 0);
