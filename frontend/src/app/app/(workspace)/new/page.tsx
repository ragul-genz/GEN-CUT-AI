import { redirect } from "next/navigation";
import { ROUTES } from "@/lib/constants/routes";

export default function LegacyNewProjectRedirect() {
  redirect(ROUTES.app.newProject);
}
