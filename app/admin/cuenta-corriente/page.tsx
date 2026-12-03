import { listarCuentas } from "@/lib/cuenta-corriente";
import CuentaCorrienteTabla, { pesos, TramosResumen } from "@/components/admin/cuenta-corriente-tabla";
import { CreditCard, Upload } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import { FormMessage } from "@/components/ui/form";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function CuentaCorrientePage() {
  await requireSession();
  const { filas, totales, sinCliente } = await listarCuentas();
  return (
    <PageContainer>
      <PageHeader
        title="Cuenta corriente"
        description={
          <>
            Saldo = facturas emitidas − notas de crédito − cobros aplicados. Total a cobrar:{" "}
            <span className="font-semibold text-navy">{pesos(totales.saldo)}</span>
          </>
        }
        actions={
          <>
            <ActionLink href="/admin/facturas/importar" variant="secondary">
              <Upload aria-hidden /> Importar facturas
            </ActionLink>
            <ActionLink href="/admin/pagos" variant="secondary">
              <CreditCard aria-hidden /> Pagos
            </ActionLink>
          </>
        }
      />
      <div className="space-y-5">
        <TramosResumen tramos={totales.tramos} />
        {sinCliente > 0 && (
          <FormMessage tone="warning" className="text-xs">
            {sinCliente} factura(s) emitida(s) no se pudieron asignar a un cliente (sin viaje vinculado ni CUIT que coincida con un cliente).
            Cargá el CUIT en la ficha del cliente para que entren acá.
          </FormMessage>
        )}
        <CuentaCorrienteTabla filas={filas} />
      </div>
    </PageContainer>
  );
}
