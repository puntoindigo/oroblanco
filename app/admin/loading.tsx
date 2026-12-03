import { LoadingState } from "@/components/ui/empty-state";
import { PageContainer } from "@/components/ui/page-header";

// Estado de carga uniforme para todas las páginas del admin mientras se resuelven en el servidor.
export default function AdminLoading() {
  return (
    <PageContainer>
      <div className="mb-6 space-y-2" aria-hidden>
        <div className="h-7 w-48 animate-pulse rounded bg-navy/10" />
        <div className="h-4 w-72 max-w-full animate-pulse rounded bg-navy/6" />
      </div>
      <LoadingState rows={6} />
    </PageContainer>
  );
}
