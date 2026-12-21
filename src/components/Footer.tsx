import Link from "next/link";
import ThemeToggle from "@/components/ThemeToggle";
import { getTripTeaLink } from "@/lib/constants";

export default function Footer() {
  return (
    <footer className="mt-16 border-t-[3px] border-[var(--border-main)] bg-[var(--bg-panel)] py-10">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 md:flex-row md:items-center md:justify-between md:px-8">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3 text-xs font-bold">
            <span className="text-[var(--text-soft)]">A project by</span>
            <a
              href={getTripTeaLink("footer")}
              target="_blank"
              rel="noopener noreferrer"
              className="border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-0.5 text-xs font-black text-[var(--color-accent-ink)] hover:underline"
            >
              TripTea
            </a>
          </div>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-[var(--text-soft)]">
            <Link href="/tools" className="hover:text-[var(--text-main)] hover:underline">All tools</Link>
            <Link href="/blog" className="hover:text-[var(--text-main)] hover:underline">Blog</Link>
            <Link href="/privacy" className="hover:text-[var(--text-main)] hover:underline">Privacy</Link>
            <Link href="/terms" className="hover:text-[var(--text-main)] hover:underline">Terms</Link>
            <a href="/llms.txt" className="hover:text-[var(--text-main)] hover:underline">llms.txt</a>
            <a href="/tools.json" className="hover:text-[var(--text-main)] hover:underline">tools.json</a>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-[var(--text-soft)]">
            Zero uploads · Browser-only processing
          </span>
          <ThemeToggle />
        </div>
      </div>
    </footer>
  );
}
