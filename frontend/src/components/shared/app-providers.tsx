"use client";

import * as React from "react";
import { AuthProvider } from "@/hooks/use-auth";

/**
 * Root client provider composition (Auth, Theme, Query/Toast hooks ready).
 */
export function AppProviders({ children }: { children: React.ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
