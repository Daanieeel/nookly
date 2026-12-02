import "@nookly/ui/fonts";
import "@fontsource/nanum-pen-script/latin-400.css";
import "@/app/globals.css";
import type { ReactNode } from "react";
import { TooltipProvider } from "@nookly/ui/components/tooltip";
import type { Locale } from "@/lib/i18n";
import { SiteIconLooks } from "./icons";
import { ThemeScript } from "./theme-script";

/// The `<html>` of one language. English and German each have their own root layout, so
/// every page says which language it is in.
export function RootLayout({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale} data-glass-motion suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="bg-background text-foreground">
        <SiteIconLooks>
          <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
        </SiteIconLooks>
      </body>
    </html>
  );
}
