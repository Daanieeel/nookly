import { ReportPage } from "../../screens/settings/ReportPage.tsx";
import { SettingsDialog } from "../../screens/SettingsDialog.tsx";
import { useIsTablet } from "../../ui/pane.tsx";

export default function ReportRoute() {
  return useIsTablet() ? <SettingsDialog initial="report" /> : <ReportPage />;
}
