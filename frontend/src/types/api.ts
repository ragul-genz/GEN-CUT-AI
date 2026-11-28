export interface ApiErrorPayload {
  code: string;
  message: string;
  status: number;
  details?: Record<string, unknown>;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface BackendHealthStatus {
  service: string;
  company: string;
  status: "healthy" | "degraded" | "offline";
  environment: string;
  timestamp: string;
  dependencies: Record<string, string>;
}
