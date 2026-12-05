// Planilla de seguros (stream "seguros", /admin/flota/seguros).
// Seed (fechas relativas a hoy): AE123BC al día · AD456FG impago (2 cupones vencidos) · MKP987 póliza
// por vencer · AF789HJ sin seguro · AB111CD póliza vencida · AC222DE sin cupones. Chofer Torres con
// accidentes personales vencido.
import { cargar, expect, test } from "./fixtures";

const RUTA = "/admin/flota/seguros";

test("muestra la planilla con el semáforo de cada vehículo", async ({ page, erroresConsola }) => {
  await cargar(page, RUTA);

  for (const patente of ["AE123BC", "AD456FG", "MKP987", "AF789HJ", "AB111CD"]) {
    // La planilla tiene vista tabla (escritorio) y tarjetas (celular): vale la que esté visible.
    await expect(page.getByText(patente).filter({ visible: true }).first(), patente).toBeVisible();
  }
  // Semáforo: tienen que aparecer los tres colores/estados.
  await expect(page.getByText(/al d[ií]a/i).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/impag|sin pago|sin pagar|debe/i).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/vencid|por vencer/i).filter({ visible: true }).first()).toBeVisible();
  expect(erroresConsola).toEqual([]);
});
