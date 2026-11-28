import { env } from "@/lib/env";

export type JobEventHandler = (event: {
  jobId: string;
  status: string;
  progress: number;
}) => void;

/**
 * WebSocket client scaffold for real-time Celery/FFmpeg render progress streams.
 */
export function createJobProgressSocket(
  jobId: string,
  onEvent: JobEventHandler
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  let socket: WebSocket | null = null;

  try {
    socket = new WebSocket(`${env.wsUrl}/jobs/${jobId}`);
    socket.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data);
        onEvent(parsed);
      } catch {
        // Ignore malformed frames
      }
    };
  } catch {
    // Backend WebSocket endpoint not active yet
  }

  return () => {
    socket?.close();
  };
}
