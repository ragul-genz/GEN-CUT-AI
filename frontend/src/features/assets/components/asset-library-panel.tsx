import { UploadCloud } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

export function AssetLibraryPanel() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Media Assets</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Upload raw footage, audio stems, and brand overlays for FFprobe indexing.
        </p>
      </div>
      <EmptyState
        icon={UploadCloud}
        title="No media uploaded yet"
        description="Presigned S3/R2 multipart ingest and FFmpeg proxy generation will connect here in Phase 3."
        action={<Button variant="outline">Configure Storage Bucket</Button>}
      />
    </div>
  );
}
