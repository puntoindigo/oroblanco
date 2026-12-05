// Planilla de seguros (stream "seguros", /admin/flota/seguros). Queda fixme mientras la ruta no exista.
// Seed (fechas relativas a hoy): AE123BC al día · AD456FG impago (2 cupones vencidos) · MKP987 póliza
// por vencer · AF789HJ sin seguro · AB111CD póliza vencida · AC222DE sin cupones. Chofer Torres con
// accidentes personales vencido.
import { cargar, expect, fixmeSiNoExiste, test } from "./fixtures";

const RUTA = "/admin/flota/seguros";

test("muestra la planilla con el semáforo de cada vehículo", async ({ page, erroresConsola }) => {
  await fixmeSiNoExiste(page, RUTA);
  await cargar(page, RUTA);

  for (const patente of ["AE123BC", "AD456FG", "MKP987", "AF789HJ", "AB111CD"]) {
    await expect(page.getByText(patente).first(), patente).toBeVisible();
  }
  // Semáforo: tienen que aparecer los tres colores/estados.
  await expect(page.getByText(/al d[ií]a/i).first()).toBeVisible();
  await expect(page.getByText(/impag|sin pagar|debe/i).first()).toBeVisible();
  await expect(page.getByText(/vencid|por vencer/i).first()).toBeVisible();
  expect(erroresConsola).toEqual([]);
});
