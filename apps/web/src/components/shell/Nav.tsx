"use client";

import { BookOpen, CircleUser, CreditCard, House, Layers, LogIn, LogOut, Settings, ShieldCheck, Tag, Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import { startTransition } from "react";
import { signOutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link, usePathname } from "@/i18n/navigation";

export interface NavUser {
  signedIn: boolean;
  needsTwoFactor: boolean;
  admin: boolean;
}

interface Place {
  href: string;
  icon: typeof House;
  label: string;
  /** Other addresses that belong to this place. */
  also?: string[];
}

const isAt = (pathname: string, { href, also = [] }: Place) =>
  [href, ...also].some((h) => (h === "/" ? pathname === "/" : pathname === h || pathname.startsWith(`${h}/`)));

function Item(place: Place) {
  const { href, icon: Icon, label } = place;
  const active = isAt(usePathname(), place);
  return (
    <Link href={href} className="nav-item" aria-current={active ? "page" : undefined}>
      <Icon aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
}

/**
 * Phones: the five places you need at the table, under the thumb. A poker chip marks where you are
 * and slides along the felt to the next place; the felt opens a round hollow for it.
 */
export function TabBar({ user }: { user: NavUser }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const places: Place[] = [
    { href: user.signedIn ? "/homes" : "/", icon: House, label: t("homesShort"), also: user.signedIn ? ["/games", "/draws"] : [] },
    { href: "/tools/sidepot", icon: Layers, label: t("sidepotShort") },
    { href: "/tools/showdown", icon: Trophy, label: t("showdownShort") },
    { href: "/rules", icon: BookOpen, label: t("rules") },
    user.signedIn
      ? { href: "/settings", icon: CircleUser, label: t("account"), also: ["/account", "/security", "/admin", "/pricing"] }
      : { href: "/signin", icon: LogIn, label: t("signIn"), also: ["/signup", "/forgot", "/reset"] },
  ];
  const at = places.findIndex((p) => isAt(pathname, p));
  return (
    <nav className={`tabbar${at < 0 ? " nowhere" : ""}`} aria-label={t("menu")} style={{ "--at": Math.max(at, 0) } as React.CSSProperties}>
      <span className="tab-felt" aria-hidden="true" />
      <span className="tab-chip" aria-hidden="true" />
      {places.map((p) => (
        <Item key={p.href} {...p} />
      ))}
    </nav>
  );
}

/** Wide screens: everything, always in view. */
export function SideNav({ user }: { user: NavUser }) {
  const t = useTranslations("nav");
  return (
    <>
      <Item
        href={user.signedIn ? "/homes" : "/"}
        icon={House}
        label={t(user.signedIn ? "homes" : "homesShort")}
        also={user.signedIn ? ["/games", "/draws"] : []}
      />
      <Item href="/tools/sidepot" icon={Layers} label={t("sidepot")} />
      <Item href="/tools/showdown" icon={Trophy} label={t("showdown")} />
      <Item href="/rules" icon={BookOpen} label={t("rules")} />
      <span className="push" />
      <Item href="/pricing" icon={Tag} label={t("pricing")} />
      {user.signedIn ? (
        <>
          {!user.needsTwoFactor && <Item href="/account/billing" icon={CreditCard} label={t("billing")} />}
          <Item href="/settings" icon={Settings} label={t("settings")} also={["/security"]} />
          {user.admin && <Item href="/admin" icon={ShieldCheck} label={t("admin")} />}
        </>
      ) : (
        <Item href="/signin" icon={LogIn} label={t("signIn")} />
      )}
    </>
  );
}

/** Phones: what does not fit the tab bar. */
export function AccountMenu({ user }: { user: NavUser }) {
  const t = useTranslations("nav");
  const link = (href: string, label: string, Icon: typeof House) => (
    <DropdownMenuItem asChild>
      <Link href={href} className="min-h-11 text-foreground no-underline">
        <Icon />
        {label}
      </Link>
    </DropdownMenuItem>
  );
  if (!user.signedIn)
    return (
      <Button asChild variant="outline" className="h-10 no-underline">
        <Link href="/signin">{t("signIn")}</Link>
      </Button>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-11" aria-label={t("account")}>
          <CircleUser className="size-6" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuGroup>
          {link("/settings", t("settings"), Settings)}
          {!user.needsTwoFactor && link("/account/billing", t("billing"), CreditCard)}
          {link("/pricing", t("pricing"), Tag)}
          {user.admin && link("/admin", t("admin"), ShieldCheck)}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-11" onSelect={() => startTransition(() => void signOutAction())}>
          <LogOut />
          {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
