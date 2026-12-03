import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import AdminSidebar from "@/components/admin/sidebar";
import AdminBreadcrumb from "@/components/admin/breadcrumb";
import AdminKeyboardProvider from "@/components/admin/AdminKeyboardProvider";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect("/admin/login");

  return (
    <AdminKeyboardProvider>
      <div className="flex min-h-screen bg-blanco">
        <AdminSidebar userEmail={session.email} userName={session.name ?? undefined} userPicture={session.picture ?? undefined} />
        <main className="min-w-0 flex-1 pt-14 md:pt-0">
          <AdminBreadcrumb />
          {children}
        </main>
      </div>
    </AdminKeyboardProvider>
  );
}
