// Acceso directo a la DB LOCAL de QA desde los tests (para verificar lo que hizo la UI).
import { PrismaClient } from "@prisma/client";
import { assertLocal, DATABASE_URL } from "../scripts/dev-db/env.mjs";

assertLocal(DATABASE_URL);

let cliente: PrismaClient | null = null;
export function db() {
  cliente ??= new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  return cliente;
}
