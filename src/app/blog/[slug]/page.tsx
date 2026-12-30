import Link from "next/link";
import type { Metadata } from "next";
import GlobalTopBar from "@/components/GlobalTopBar";
import Footer from "@/components/Footer";
import ToolIcon from "@/components/ui/ToolIcon";
import { BLOG_POSTS, getPostBySlug } from "@/lib/blogPosts";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post) {
    return {
      title: "Post Not Found | nocaputils Blog",
      description: "The requested blog post could not be found.",
    };
  }
  return {
    title: `${post.title} | nocaputils Blog`,
    description: post.excerpt || post.content.slice(0, 160),
    keywords: [...post.tags, "nocaputils", "client-side", "privacy-first"],
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: {
      title: post.title,
      description: post.excerpt,
      url: `https://nocaputils.com/blog/${post.slug}`,
      type: "article",
      images: [{ url: "/og-image.jpg", width: 1024, height: 689, alt: post.title }],
    },
  };
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(
    /(\[[^\]]+\]\((?:https?:\/\/[^\s)]+|\/[^\s)]+)\)|\*\*[^*]+\*\*|`[^`]+`)/g
  );
  return parts.map((part, idx) => {
    const linkMatch = part.match(
      /^\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)$/
    );
    if (linkMatch) {
      const [, label, href] = linkMatch;
      const linkClassName =
        "font-bold text-[var(--text-main)] underline decoration-2 underline-offset-4 hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]";
      if (href.startsWith("http")) {
        return (
          <a
            key={idx}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClassName}
          >
            {label}
          </a>
        );
      }
      return (
        <Link key={idx} href={href} className={linkClassName}>
          {label}
        </Link>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-bold text-[var(--text-main)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="border border-black/20 bg-[var(--bg-panel-muted)] px-1 py-0.5 font-mono text-[0.875em] text-[var(--text-main)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function renderContent(content: string): React.ReactNode[] {
  const lines = content.split(/\r?\n/);
  const nodes: React.ReactNode[] = [];
  let listItems: string[] = [];
  let paraLines: string[] = [];
  let keyCounter = 0;

  const flushParagraph = () => {
    if (paraLines.length === 0) return;
    const text = paraLines.join(" ").trim();
    if (text) {
      nodes.push(
        <p key={`p-${keyCounter++}`} className="text-[var(--text-soft)] leading-7">
          {renderInlineMarkdown(text)}
        </p>
      );
    }
    paraLines = [];
  };

  const flushList = () => {
    if (listItems.length === 0) return;
    nodes.push(
      <ul key={`ul-${keyCounter++}`} className="list-disc space-y-2 pl-5 text-[var(--text-soft)]">
        {listItems.map((item, i) => (
          <li key={i} className="leading-6">
            {renderInlineMarkdown(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    if (line.startsWith("### ")) {
      flushParagraph();
      flushList();
      nodes.push(
        <h2 key={`h2-${keyCounter++}`} className="pt-5 text-xl font-black tracking-[-0.02em] text-[var(--text-main)]">
          {renderInlineMarkdown(line.slice(4))}
        </h2>
      );
    } else if (line.startsWith("## ")) {
      flushParagraph();
      flushList();
      nodes.push(
        <h2 key={`h2-${keyCounter++}`} className="pt-6 text-2xl font-black tracking-[-0.03em] text-[var(--text-main)]">
          {renderInlineMarkdown(line.slice(3))}
        </h2>
      );
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      flushParagraph();
      listItems.push(line.slice(2));
    } else {
      flushList();
      paraLines.push(line);
    }
  }
  flushParagraph();
  flushList();
  return nodes;
}

export default async function BlogPost({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = getPostBySlug(slug);

  if (!post) {
    return (
      <div className="subtle-pattern min-h-screen flex flex-col">
        <GlobalTopBar />
        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 py-16 md:px-8">
          <article className="neo-panel p-8 md:p-12 text-center">
            <h1 className="text-4xl font-black uppercase">Post not found</h1>
            <p className="mt-4 text-sm text-[var(--text-soft)]">
              The requested article does not exist.
            </p>
            <Link
              href="/blog"
              className="neo-button neo-button-theme mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold"
            >
              <ToolIcon name="ArrowLeft" size={15} />
              <span>Return to blog</span>
            </Link>
          </article>
        </main>
        <Footer />
      </div>
    );
  }

  const dedupedTags = post.tags.filter(
    (tag) => tag.toLowerCase() !== post.category.toLowerCase()
  );

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        headline: post.title,
        description: post.excerpt,
        datePublished: post.date,
        url: `https://nocaputils.com/blog/${post.slug}`,
        keywords: post.tags.join(", "),
        author: { "@type": "Organization", name: "nocaputils" },
        publisher: { "@type": "Organization", name: "nocaputils", url: "https://nocaputils.com" },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: "https://nocaputils.com" },
          { "@type": "ListItem", position: 2, name: "Blog", item: "https://nocaputils.com/blog" },
          { "@type": "ListItem", position: 3, name: post.title, item: `https://nocaputils.com/blog/${post.slug}` },
        ],
      },
    ],
  };

  return (
    <div className="subtle-pattern min-h-screen flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <GlobalTopBar />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 pb-16 pt-8 md:px-8 md:pt-12">
        <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-1.5 text-xs font-semibold text-[var(--text-soft)]">
          <Link href="/" className="hover:underline hover:text-[var(--text-main)]">Home</Link>
          <ToolIcon name="ChevronRight" size={13} />
          <Link href="/blog" className="hover:underline hover:text-[var(--text-main)]">Blog</Link>
          <ToolIcon name="ChevronRight" size={13} />
          <span className="truncate text-[var(--text-main)]">{post.title}</span>
        </nav>

        <article className="neo-panel p-6 md:p-12">
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <span className="border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-accent-ink)]">
              {post.category}
            </span>
            {dedupedTags.map((tag) => (
              <span
                key={tag}
                className="border border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-main)]"
              >
                {tag}
              </span>
            ))}
          </div>

          <time className="mb-3 block text-xs font-semibold text-[var(--text-soft)] tabular-nums">
            {post.date}
          </time>

          <h1 className="mb-8 text-3xl font-black tracking-[-0.04em] leading-[1.05] text-[var(--text-main)] md:text-5xl">
            {post.title}
          </h1>

          <div className="space-y-4 text-base">
            {renderContent(post.content)}
          </div>

          {post.cta && post.cta.links.length > 0 && (
            <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t-[3px] border-[var(--border-main)] pt-8 md:flex-row md:items-center">
              <div>
                <h2 className="text-xl font-black uppercase tracking-[-0.03em] text-[var(--text-main)]">
                  {post.cta.heading}
                </h2>
                <p className="mt-1 text-sm text-[var(--text-soft)]">
                  {post.cta.description}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {post.cta.links.map((ctaLink) => {
                  const isExternal = ctaLink.href.startsWith("http");
                  const buttonClassName = ctaLink.primary
                    ? "neo-button inline-flex items-center gap-2 bg-[var(--color-accent)] px-6 py-3 text-sm font-extrabold text-[var(--color-accent-ink)] whitespace-nowrap"
                    : "neo-button neo-button-theme inline-flex items-center gap-2 px-6 py-3 text-sm font-extrabold whitespace-nowrap";
                  if (isExternal) {
                    return (
                      <a
                        key={ctaLink.href}
                        href={ctaLink.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonClassName}
                      >
                        <span>{ctaLink.label}</span>
                        <ToolIcon name="ArrowUpRight" size={16} />
                      </a>
                    );
                  }
                  return (
                    <Link
                      key={ctaLink.href}
                      href={ctaLink.href}
                      className={buttonClassName}
                    >
                      <span>{ctaLink.label}</span>
                      <ToolIcon name="ArrowUpRight" size={16} />
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {post.toolPath && (
            <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t-[3px] border-[var(--border-main)] pt-8 md:flex-row md:items-center">
              <div>
                <h3 className="text-xl font-black uppercase tracking-[-0.03em] text-[var(--text-main)]">
                  Try it locally
                </h3>
                <p className="mt-1 text-sm text-[var(--text-soft)]">
                  100% private. Runs completely in your browser with zero uploads.
                </p>
              </div>
              <Link
                href={post.toolPath}
                className="neo-button inline-flex items-center gap-2 bg-[var(--color-accent)] px-6 py-3 text-sm font-extrabold text-[var(--color-accent-ink)] whitespace-nowrap"
              >
                <span>Open tool</span>
                <ToolIcon name="ArrowUpRight" size={16} />
              </Link>
            </div>
          )}
        </article>
      </main>

      <Footer />
    </div>
  );
}

export async function generateStaticParams() {
  return BLOG_POSTS.map((post) => ({ slug: post.slug }));
}
