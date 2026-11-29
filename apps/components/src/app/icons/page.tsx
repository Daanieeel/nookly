import type { Metadata } from "next";
import { IconsPage } from "@/components/icons-page";

export const metadata: Metadata = {
  title: "Nookly icons",
  description: "Every icon Nookly draws, in light and dark.",
};

export default function Page() {
  return <IconsPage />;
}
