import { redirect } from "next/navigation";

type Props = { params: Promise<{ id: string }> };

/** Dirección vieja (/admin/vehiculos/<id>/editar): la ficha ahora está en /admin/vehiculos/<patente>. */
export default async function EditarVehiculoViejo({ params }: Props) {
  const { id } = await params;
  redirect(`/admin/vehiculos/${encodeURIComponent(id)}`);
}
