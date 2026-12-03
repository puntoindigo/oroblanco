// Registro mínimo de auditoría: va a los logs de Vercel como una línea JSON (sin datos sensibles).
import { Prisma } from "@prisma/client";

export function logBorrado(tipo: "eir" | "pesada" | "documento" | "vehiculo", id: string, email: string) {
  console.info(JSON.stringify({ evento: "borrado", tipo, id, por: email, at: new Date().toISOString() }));
}

/** true si el error de Prisma es "registro no encontrado" (delete/update sobre un id inexistente). */
export function esNoEncontrado(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025";
}
