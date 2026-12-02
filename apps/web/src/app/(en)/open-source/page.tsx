import { OpenSourcePage } from "@/components/pages/open-source";
import { dictionary } from "@/content";
import { pageMetadata } from "@/lib/i18n";

const t = dictionary("en").meta;
export const metadata = pageMetadata("en", "openSource", {
  title: t.openSourceTitle,
  description: t.openSourceDescription,
});

export default function Page() {
  return <OpenSourcePage locale="en" />;
}
