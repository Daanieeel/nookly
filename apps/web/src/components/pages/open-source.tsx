import { dictionary } from "@/content";
import { type Locale, packagePage, pathFor } from "@/lib/i18n";
import { ICON_PACKS } from "@/lib/open-source";
import { ICON_COUNT } from "../open-source/counts";
import { PackPreview } from "../open-source/previews";
import { PackMotion } from "../open-source/pack-motion";
import { SiteShell } from "../site-shell";

/// Everything Nookly gives away. Today that is icon packs; each pack is a card that opens its
/// own page.
export function OpenSourcePage({ locale }: { locale: Locale }) {
  const t = dictionary(locale).openSource;
  return (
    <SiteShell locale={locale} page="openSource">
      <PackMotion>
        <div className="bg-background">
          <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 pt-28 pb-20 sm:px-6 sm:pt-32">
            <header className="flex max-w-2xl flex-col gap-3">
              <p className="text-sm font-medium text-primary">{t.eyebrow}</p>
              <h1 className="font-display text-[clamp(2.4rem,6vw,3.6rem)] leading-none font-semibold">
                {t.title}
              </h1>
              <p className="text-lg text-muted-foreground">{t.subtitle}</p>
            </header>
            <section aria-labelledby="packs" className="flex flex-col gap-5">
              <div className="flex flex-col gap-1">
                <h2 id="packs" className="text-xl font-semibold">
                  {t.packsTitle}
                </h2>
                <p className="text-muted-foreground">{t.packsBody}</p>
              </div>
              <ul className="grid gap-4 sm:grid-cols-2">
                {ICON_PACKS.map((pack) => {
                  const text = t.packs[pack.slug];
                  return (
                    <li key={pack.slug}>
                      <a
                        href={pathFor(locale, packagePage(pack.slug))}
                        // The pictures move while the pointer is anywhere on the card.
                        data-glass-group=""
                        className="flex h-full flex-col gap-5 rounded-2xl border border-border bg-card p-6 transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <PackPreview slug={pack.slug} />
                        <span className="flex flex-col gap-1">
                          <span className="text-lg font-semibold">{text.name}</span>
                          <span className="text-muted-foreground">{text.tagline}</span>
                        </span>
                        <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <code className="font-mono">{pack.npm}</code>
                          <span>{t.iconCount(ICON_COUNT[pack.slug])}</span>
                          <span>{t.license}</span>
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </div>
      </PackMotion>
    </SiteShell>
  );
}
