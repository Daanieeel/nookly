import { IconMenu2 } from "@/components/icons";
import { dictionary } from "@/content";
import { type Locale, type Page, packagePage, pathFor } from "@/lib/i18n";
import { ICON_PACKS } from "@/lib/open-source";
import { starCount } from "@/lib/releases";
import { DownloadButton } from "./download-button";
import { GithubStars } from "./github-stars";
import { HomeLink } from "./home-link";
import { LanguageLink, LanguageSwitch } from "./language-switch";
import { ThemeSwitch } from "./theme-switch";
import { Logo } from "./logo";
import { NavShell, ScrolledOnly } from "./nav-shell";
import { OpenSourceMenu } from "./open-source-menu";

/// The bar at the top of every page. `page` keeps the language link on the same page.
export async function Nav({ locale, page }: { locale: Locale; page: Page }) {
  const t = dictionary(locale).nav;
  const stars = await starCount();
  const home = pathFor(locale, "home");
  const links = [
    { href: `${home === "/" ? "" : home}/#features`, label: t.features },
    { href: pathFor(locale, "download"), label: t.download },
    { href: pathFor(locale, "status"), label: t.status },
    { href: `${home === "/" ? "" : home}/#faq`, label: t.faq },
  ];
  const source = dictionary(locale).openSource;
  const packs = ICON_PACKS.map((pack) => ({
    slug: pack.slug,
    href: pathFor(locale, packagePage(pack.slug)),
    name: source.packs[pack.slug].name,
    tagline: source.packs[pack.slug].tagline,
  }));
  const allSource = { href: pathFor(locale, "openSource"), label: source.all };

  return (
    <NavShell
      logo={
        <HomeLink href={home} aria-label="Nookly" className="shrink-0">
          <Logo />
        </HomeLink>
      }
      links={
        <nav aria-label={t.menu} className="hidden items-center gap-1 md:flex">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {link.label}
            </a>
          ))}
          <OpenSourceMenu
            label={t.openSource}
            title={source.packsTitle}
            packs={packs}
            all={allSource}
          />
        </nav>
      }
      actions={
        <div className="ml-auto flex items-center gap-2">
          <span className="flex items-center">
            <span className="hidden sm:inline-flex">
              <LanguageSwitch locale={locale} page={page} />
            </span>
            <ThemeSwitch locale={locale} />
          </span>
          <GithubStars locale={locale} initial={stars} />
          <ScrolledOnly>
            <DownloadButton locale={locale} size="sm" />
          </ScrolledOnly>
          <details className="group relative md:hidden">
            <summary
              aria-label={t.menu}
              className="flex size-8 cursor-pointer list-none items-center justify-center rounded-md hover:bg-accent [&::-webkit-details-marker]:hidden"
            >
              <IconMenu2 size={18} aria-hidden />
            </summary>
            <div className="absolute top-10 right-0 flex w-56 flex-col rounded-lg border border-border bg-popover p-1.5 shadow-lg">
              {links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="rounded-md px-2.5 py-2 text-sm transition-colors hover:bg-accent"
                >
                  {link.label}
                </a>
              ))}
              <p className="px-2.5 pt-2 pb-1 text-xs text-muted-foreground">{t.openSource}</p>
              {[
                ...packs.map((pack) => ({ href: pack.href, label: pack.name })),
                { href: allSource.href, label: allSource.label },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="rounded-md px-2.5 py-2 text-sm transition-colors hover:bg-accent"
                >
                  {link.label}
                </a>
              ))}
              <LanguageLink locale={locale} page={page} />
            </div>
          </details>
        </div>
      }
    />
  );
}
