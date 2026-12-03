import { Landmark, Receipt } from "lucide-react";
import FacturasImport from "@/components/admin/facturas-import";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";

export const dynamic = "force-dynamic";

export default function ImportarFacturasPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Importar facturas"
        description="Emitidas desde ARCA y recibidas desde Mis Comprobantes, con conciliación de gastos."
        actions={
          <>
            <ActionLink href="/admin/facturas" variant="secondary">
              <Receipt aria-hidden /> Facturas
            </ActionLink>
            <ActionLink href="/admin/cuenta-corriente" variant="secondary">
              <Landmark aria-hidden /> Cuenta corriente
            </ActionLink>
          </>
        }
      />
      <FacturasImport />
    </PageContainer>
  );
}
