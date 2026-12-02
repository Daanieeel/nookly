import { notFound } from "next/navigation";
import { OpenSourcePackagePage, packageMetadata } from "@/components/pages/open-source-package";
import { ICON_PACKS, packBySlug } from "@/lib/open-source";

export const dynamicParams = false;

export const generateStaticParams = () => ICON_PACKS.map((pack) => ({ slug: pack.slug }));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const pack = packBySlug((await params).slug);
  return pack ? packageMetadata("de", pack.slug) : {};
}

export default async function Page({ params }: Props) {
  const pack = packBySlug((await params).slug);
  if (!pack) notFound();
  return <OpenSourcePackagePage locale="de" slug={pack.slug} />;
}
