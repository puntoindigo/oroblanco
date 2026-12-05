import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import AdminSidebar, { AdminBottomNav, AdminMobileHeader } from "@/components/admin/sidebar";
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

  const user = { userEmail: session.email, userName: session.name ?? undefined, userPicture: session.picture ?? undefined };

  return (
    <AdminKeyboardProvider>
      <div className="admin-shell flex min-h-screen bg-fondo">
        <AdminSidebar {...user} />
        <main className="min-w-0 flex-1 pb-bottom-nav md:pb-0">
          <AdminMobileHeader {...user} />
          <AdminBreadcrumb />
          {children}
        </main>
        <AdminBottomNav />
      </div>
    </AdminKeyboardProvider>
  );
}
