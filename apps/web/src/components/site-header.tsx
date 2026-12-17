import Link from "next/link";
import { Button } from "@agilesaas/ui";
import { site } from "@/lib/site";

const links = [
  { href: "/features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/blog", label: "Blog" },
  { href: "/docs", label: "Docs" },
  { href: "/about", label: "About" },
];

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="container flex h-16 items-center justify-between">
        <Link href="/" className="text-lg font-semibold">
          {site.name}
        </Link>
        <nav aria-label="Main" className="hidden gap-6 text-sm md:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="text-muted-foreground hover:text-foreground"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/sign-up">Get started</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t py-8 text-sm text-muted-foreground">
      <div className="container flex flex-wrap items-center justify-between gap-4">
        <p>
          &copy; {new Date().getFullYear()} {site.name}
        </p>
        <nav aria-label="Footer" className="flex gap-4">
          <Link href="/contact">Contact</Link>
          <Link href="/feed.xml">RSS</Link>
          <Link href="/llms.txt">llms.txt</Link>
        </nav>
      </div>
    </footer>
  );
}
