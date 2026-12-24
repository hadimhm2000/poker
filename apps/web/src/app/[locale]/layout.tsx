import "@fontsource-variable/inter";
import "@fontsource-variable/vazirmatn";
import "@fontsource-variable/noto-sans-arabic";
import "@fontsource/lalezar/arabic-400.css";
import "@fontsource/lalezar/latin-400.css";
import "../globals.css";
import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { Logo } from "@/components/Logo";
import { NavLink } from "@/components/NavLink";
import { dir, routing } from "@/i18n/routing";
import { currentUser } from "@/lib/auth";
import { signOutAction } from "../actions/auth";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { AccountMenu, SideNav, TabBar } from "@/components/shell/Nav";
import { DirectionProvider } from "@/components/ui/direction";
import { cookies } from "next/headers";
import { THEME_COOKIE, isTheme } from "@/lib/theme";
import { isAdmin } from "@/lib/admin";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    title: { default: t("title"), template: `%s · ${t("title")}` },
    description: t("description"),
    manifest: "/manifest.webmanifest",
    applicationName: "Poker Home",
    icons: { apple: "/apple-touch-icon.png" },
    openGraph: { title: t("title"), description: t("description"), type: "website", siteName: "Poker Home" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // The tab bar pads itself for the phone's home indicator (env(safe-area-inset-bottom)).
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef2ef" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1714" },
  ],
};

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("nav");
  const ts = await getTranslations("states");
  const user = await currentUser();
  const navUser = { signedIn: !!user, needsTwoFactor: !!user?.needsTwoFactor, admin: !!user && isAdmin(user) };
  const home = user ? "/homes" : "/";
  const theme = (await cookies()).get(THEME_COOKIE)?.value;

  return (
    <html lang={locale} dir={dir(locale)} data-theme={isTheme(theme) && theme !== "system" ? theme : undefined}>
      <body>
        <NextIntlClientProvider>
          <a className="skip-link" href="#main">
            {ts("skipToContent")}
          </a>
          <DirectionProvider dir={dir(locale)}>
            <aside className="side">
              <Link href={home} className="brand">
                <Logo />
                Poker Home
              </Link>
              <SideNav user={navUser} />
              <div className="side-foot">
                <LocaleSwitcher label={t("language")} />
                {user && (
                  <form action={signOutAction}>
                    <button className="linklike small" type="submit">
                      {t("signOut")}
                    </button>
                  </form>
                )}
              </div>
            </aside>
            <header className="topbar">
              <div className="shell">
                <Link href={home} className="brand">
                  <Logo />
                  Poker Home
                </Link>
                <div className="end-slot">
                  {/* The landing page has no side bar: its links stand in the bar on wide screens. */}
                  <nav className="nav landing-nav" aria-label="Poker Home">
                    {user && <NavLink href="/homes">{t("homes")}</NavLink>}
                    <NavLink href="/tools/sidepot">{t("sidepot")}</NavLink>
                    <NavLink href="/tools/showdown">{t("showdown")}</NavLink>
                    <NavLink href="/rules">{t("rules")}</NavLink>
                    <NavLink href="/pricing">{t("pricing")}</NavLink>
                  </nav>
                  <LocaleSwitcher label={t("language")} />
                  <AccountMenu user={navUser} />
                </div>
              </div>
            </header>
            <main id="main" className="shell" tabIndex={-1}>
              {children}
            </main>
            <footer className="shell footer small muted">
              <Link href="/terms">{t("terms")}</Link> · <Link href="/privacy">{t("privacy")}</Link>
            </footer>
            <TabBar user={navUser} />
          </DirectionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
