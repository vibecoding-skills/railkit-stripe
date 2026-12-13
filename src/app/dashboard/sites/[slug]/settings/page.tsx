import { DeleteSite, GeneralSettings } from "@/components/dashboard/SettingsForms";
import { loadSite } from "@/lib/dashboardData";
import { OwnerWebhookForm } from "@/components/dashboard/OwnerWebhookForm";
import { Card, CardHeader } from "@/components/ui/primitives";

export default async function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { site } = await loadSite(slug);
  return (
    <div className="space-y-6">
      <GeneralSettings slug={slug} name={site.project.name} description={site.project.description} />
      <Card>
        <CardHeader
          title="Webhooks"
          description="Get signed events on your server: purchases, low balances, top-ups, flagged buyers and new trials."
        />
        <OwnerWebhookForm
          slug={slug}
          current={
            site.project.ownerWebhook
              ? { url: site.project.ownerWebhook.url, deliveries: site.project.ownerWebhook.deliveries ?? [] }
              : null
          }
        />
      </Card>
      <DeleteSite slug={slug} name={site.project.name} />
    </div>
  );
}
