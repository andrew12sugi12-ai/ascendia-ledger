import { getDict } from "@/lib/i18n/server";
import { listAssemblyBikes, getAssemblyBike } from "@/server/services/assembly.service";
import { AssemblyForm, type AssemblyBike } from "@/components/warehouse/assembly-form";

export default async function NewAssemblyPage() {
  const dict = await getDict();
  const t = dict.assembly;

  const bikes = await listAssemblyBikes();
  const data = (
    await Promise.all(bikes.map((b) => getAssemblyBike(b.id)))
  ).filter((b): b is NonNullable<typeof b> => b !== null) as AssemblyBike[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.newBuild}</h1>
        <p className="text-sm text-muted-foreground">{t.newBuildHelp}</p>
      </div>
      <AssemblyForm bikes={data} />
    </div>
  );
}
