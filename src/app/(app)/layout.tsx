import { auth } from "@/auth";
import { Header } from "@/components/layout/header";
import { Sidebar } from "@/components/layout/sidebar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = (await auth())?.user;

  return (
    <div className="flex min-h-screen flex-1">
      <div className="print:hidden">
        <Sidebar role={user?.role} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="print:hidden">
          <Header name={user?.name ?? ""} role={user?.role} />
        </div>
        <main className="min-w-0 flex-1 overflow-auto p-4 md:p-6 print:overflow-visible print:p-[14mm]">
          {children}
        </main>
      </div>
    </div>
  );
}
