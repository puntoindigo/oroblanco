/**
 * Migración: agrega `Viaje.numero` (número visible "V-0012") numerando los viajes existentes por fecha de alta.
 * Es idempotente — corre en cada deploy, ANTES de `prisma db push` (ver "build" en package.json).
 *
 * Por qué antes y no después: si `db push` agrega la columna solo, Postgres hace `ADD COLUMN "numero" SERIAL`
 * y numera las filas existentes en el orden físico de la tabla (no por createdAt). Acá la creamos nosotros
 * exactamente como la crearía Prisma (secuencia "Viaje_numero_seq" + índice único "Viaje_numero_key"), así
 * `db push` la encuentra en sync y no toca nada.
 *
 * - Tabla Viaje inexistente (base nueva): no hace nada, la crea `db push`.
 * - Columna inexistente: la agrega, numera 1..N por (createdAt, id), crea la secuencia (sigue en N+1),
 *   el default, NOT NULL y el índice único. Todo en una transacción.
 * - Columna existente: solo numera las filas que tengan numero NULL (no debería haber), a continuación del máximo.
 *   Nunca renumera un viaje que ya tiene número.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  datasourceUrl: process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_PRISMA_URL || undefined,
});

const log = (...a) => console.log("[numerar-viajes]", ...a);

async function main() {
  const [{ tabla }] = await prisma.$queryRawUnsafe(`SELECT to_regclass('"Viaje"')::text AS tabla`);
  if (!tabla) {
    log("No existe la tabla Viaje (base nueva): la crea db push.");
    return;
  }

  const col = await prisma.$queryRawUnsafe(
    `SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'Viaje' AND column_name = 'numero'`
  );

  if (col.length === 0) {
    const n = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`LOCK TABLE "Viaje" IN ACCESS EXCLUSIVE MODE`);
      await tx.$executeRawUnsafe(`ALTER TABLE "Viaje" ADD COLUMN "numero" INTEGER`);
      const filas = await tx.$executeRawUnsafe(
        `UPDATE "Viaje" v SET "numero" = s.n
           FROM (SELECT id, row_number() OVER (ORDER BY "createdAt", id) AS n FROM "Viaje") s
          WHERE v.id = s.id`
      );
      await tx.$executeRawUnsafe(`CREATE SEQUENCE "Viaje_numero_seq" AS integer OWNED BY "Viaje"."numero"`);
      await tx.$executeRawUnsafe(
        `SELECT setval('"Viaje_numero_seq"', COALESCE((SELECT MAX("numero") FROM "Viaje"), 0) + 1, false)`
      );
      await tx.$executeRawUnsafe(
        `ALTER TABLE "Viaje" ALTER COLUMN "numero" SET DEFAULT nextval('"Viaje_numero_seq"'),
                             ALTER COLUMN "numero" SET NOT NULL`
      );
      await tx.$executeRawUnsafe(`CREATE UNIQUE INDEX "Viaje_numero_key" ON "Viaje"("numero")`);
      return filas;
    });
    log(`Columna numero creada; ${n} viajes numerados por fecha de alta.`);
    return;
  }

  // Ya existe: completar las que falten (solo posible si alguien la dejó nullable), sin tocar las numeradas.
  const n = await prisma.$executeRawUnsafe(
    `UPDATE "Viaje" v SET "numero" = s.n
       FROM (SELECT id, (SELECT COALESCE(MAX("numero"), 0) FROM "Viaje")
                        + row_number() OVER (ORDER BY "createdAt", id) AS n
               FROM "Viaje" WHERE "numero" IS NULL) s
      WHERE v.id = s.id`
  );
  if (n > 0) {
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('"Viaje"', 'numero'), (SELECT MAX("numero") FROM "Viaje"))
        WHERE pg_get_serial_sequence('"Viaje"', 'numero') IS NOT NULL`
    );
  }
  log(n > 0 ? `${n} viajes sin número numerados.` : "Sin viajes por numerar.");
}

main()
  .catch((e) => {
    console.error("[numerar-viajes] Error:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
