import { LoadingState } from "@/components/shared/loading-state";

export default function RootLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <LoadingState label="Initializing GEN CUT AI..." />
    </div>
  );
}
