// Credencial de DocUX desde el Administrador de credenciales de Windows (nunca de .env ni del repo).
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));

export function credencialDocux(target = "oroblanco-docux") {
  const ps1 = execFileSync("wslpath", ["-w", path.join(dir, "leer-credencial.ps1")]).toString().trim();
  let out;
  try {
    out = execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1, "-Target", target], {
      stdio: ["ignore", "pipe", "pipe"],
    }).toString("utf8");
  } catch (e) {
    const msg = e.stderr?.toString().trim() || "no se pudo leer la credencial";
    throw new Error(`${msg}\nGuardala una vez en una terminal de Windows: cmdkey /generic:${target} /user:USUARIO /pass`);
  }
  const i = out.indexOf("\n");
  return { usuario: out.slice(0, i), clave: out.slice(i + 1) };
}
