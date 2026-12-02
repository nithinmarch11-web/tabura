import { getUserSettings } from "@/app/actions/settings";
import SettingsClient from "@/components/SettingsClient";

export default async function SettingsPage() {
  const user = await getUserSettings();
  return <SettingsClient initialUser={user} />;
}