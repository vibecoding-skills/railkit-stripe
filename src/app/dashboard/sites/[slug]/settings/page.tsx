import { DeleteSite, GeneralSettings } from "@/components/dashboard/SettingsForms";
import { loadSite } from "@/lib/dashboardData";

export default async function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { site } = await loadSite(slug);
  return (
    <div className="space-y-6">
      <GeneralSettings slug={slug} name={site.project.name} description={site.project.description} />
      <DeleteSite slug={slug} name={site.project.name} />
    </div>
  );
}
