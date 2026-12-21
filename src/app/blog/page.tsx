import Link from "next/link";
import type { Metadata } from "next";
import GlobalTopBar from "@/components/GlobalTopBar";
import Footer from "@/components/Footer";
import ToolIcon from "@/components/ui/ToolIcon";
import HighlightedTitle from "@/components/ui/HighlightedTitle";
import { BLOG_POSTS } from "@/lib/blogPosts";

export const metadata: Metadata = {
  title: "Blog — Local-First Guides, Releases & Engineering Deep Dives",
  description:
    "Updates, tutorials, and technical deep dives on client-side image, video, PDF, OCR, Web Crypto, design engineering, and WebMCP agent-ready browser tools.",
  alternates: { canonical: "/blog" },
};

export default function BlogIndex() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Blog",
    name: "nocaputils Blog",
    url: "https://nocaputils.com/blog",
    description:
      "Release notes and tutorials for privacy-first, 100% local in-browser utilities.",
    blogPost: BLOG_POSTS.map((post) => ({
      "@type": "BlogPosting",
      headline: post.title,
      description: post.excerpt,
      url: `https://nocaputils.com/blog/${post.slug}`,
      datePublished: post.date,
    })),
  };

  return (
    <div className="subtle-pattern min-h-screen flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <GlobalTopBar />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pb-16 pt-10 md:px-8 md:pt-14">
        <header className="mb-12 border-b-[3px] border-[var(--border-main)] pb-6">
          <h1 className="text-5xl font-black uppercase leading-[1.12] tracking-[-0.05em] text-[var(--text-main)] md:text-7xl">
            <HighlightedTitle text="The Blog" highlight="Blog" />
          </h1>
          <p className="mt-3 max-w-2xl text-base text-[var(--text-soft)]">
            Release notes, technical walkthroughs, and local-first tips ({BLOG_POSTS.length} articles).
          </p>
        </header>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {BLOG_POSTS.map((post) => (
            <article
              key={post.slug}
              className="neo-panel flex flex-col justify-between p-6 md:p-8"
            >
              <div>
                <div className="mb-4 flex items-center justify-between gap-2 border-b border-black/15 pb-3">
                  <span className="border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-accent-ink)]">
                    {post.category}
                  </span>
                  <time className="text-xs font-semibold text-[var(--text-soft)] tabular-nums">
                    {post.date}
                  </time>
                </div>

                <h2 className="text-2xl font-black tracking-[-0.03em] leading-tight text-[var(--text-main)]">
                  <Link
                    href={`/blog/${post.slug}`}
                    className="hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                  >
                    {post.title}
                  </Link>
                </h2>
                <p className="mt-3 text-sm leading-6 text-[var(--text-soft)]">
                  {post.excerpt}
                </p>
              </div>

              <div className="mt-6 flex items-center justify-between gap-3 pt-4 border-t border-black/15">
                <Link
                  href={`/blog/${post.slug}`}
                  className="neo-button neo-button-theme inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold"
                >
                  <span>Read article</span>
                  <ToolIcon name="ArrowRight" size={14} />
                </Link>
                {post.toolPath && (
                  <Link
                    href={post.toolPath}
                    className="text-xs font-bold text-[var(--text-soft)] underline hover:text-[var(--text-main)]"
                  >
                    Open tool
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      </main>

      <Footer />
    </div>
  );
}
