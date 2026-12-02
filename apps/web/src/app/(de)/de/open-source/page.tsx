import { OpenSourcePage } from "@/components/pages/open-source";
import { dictionary } from "@/content";
import { pageMetadata } from "@/lib/i18n";

const t = dictionary("de").meta;
export const metadata = pageMetadata("de", "openSource", {
  title: t.openSourceTitle,
  description: t.openSourceDescription,
});

export default function Page() {
  return <OpenSourcePage locale="de" />;
}
