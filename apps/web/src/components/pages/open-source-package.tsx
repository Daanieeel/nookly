import type { Metadata } from "next";
import { Badge } from "@nookly/ui/components/badge";
import { dictionary } from "@/content";
import { type Locale, packagePage, pageMetadata, pathFor } from "@/lib/i18n";
import { type PackSlug, installCommand, npmUrl, packBySlug } from "@/lib/open-source";
import { PackBrowser } from "../open-source/browsers";
import { InstallCommand } from "../open-source/install-command";
import { ICON_COUNT } from "../open-source/counts";
import { PackMotion } from "../open-source/pack-motion";
import { SiteShell } from "../site-shell";

export function packageMetadata(locale: Locale, slug: PackSlug): Metadata {
  const text = dictionary(locale).openSource.packs[slug];
  return pageMetadata(locale, packagePage(slug), {
    title: `${text.name}: ${text.tagline}`,
    description: text.description,
  });
}

/// One open source package: what it is, how to install it, and its pictures to browse.
export function OpenSourcePackagePage({ locale, slug }: { locale: Locale; slug: PackSlug }) {
  const t = dictionary(locale).openSource;
  const text = t.packs[slug];
  const pack = packBySlug(slug)!;
  const install = installCommand(pack);
  return (
    <SiteShell locale={locale} page={packagePage(slug)}>
      <PackMotion>
        <div className="bg-background">
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 pt-28 pb-20 sm:px-6 sm:pt-32">
            <header className="flex max-w-2xl flex-col gap-4">
              <a
                href={pathFor(locale, "openSource")}
                className="w-fit text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                ← {t.back}
              </a>
              <h1 className="font-display text-[clamp(2.4rem,6vw,3.6rem)] leading-none font-semibold">
                {text.name}
              </h1>
              <p className="text-lg text-muted-foreground">{text.description}</p>
              <div className="flex flex-wrap items-center gap-3">
                <InstallCommand command={install} copyLabel={`${t.copy}: ${install}`} />
                <a
                  href={npmUrl(pack)}
                  className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  {t.npm}
                </a>
                <a
                  href={pack.github}
                  className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  {t.github}
                </a>
                <Badge variant="secondary">{t.license}</Badge>
                <span className="text-sm text-muted-foreground">
                  {t.iconCount(ICON_COUNT[slug])}
                </span>
              </div>
            </header>
            <PackBrowser slug={slug} locale={locale} />
          </div>
        </div>
      </PackMotion>
    </SiteShell>
  );
}
