import { MetricsOverview } from "@/features/analytics";
import { ProjectListOverview } from "@/features/projects";

export default function DashboardPage() {
  return (
    <div className="space-y-8">
      <MetricsOverview />
      <ProjectListOverview />
    </div>
  );
}
