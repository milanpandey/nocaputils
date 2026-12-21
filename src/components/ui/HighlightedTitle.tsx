export interface HighlightedTitleProps {
  text: string;
  highlight?: string;
  markClassName?: string;
}

export default function HighlightedTitle({
  text,
  highlight,
  markClassName = "nc-tilt-mark",
}: HighlightedTitleProps) {
  const target = highlight?.trim();
  if (!target) return <>{text}</>;

  // Escape regex specials and prefer a whole-word boundary match when possible
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const wordRegex = new RegExp(
    `(^|[^\\p{L}\\p{N}])(${escaped})(?=$|[^\\p{L}\\p{N}])`,
    "iu"
  );
  const match = wordRegex.exec(text);

  if (match && match.index !== undefined) {
    const start = match.index + match[1].length;
    const end = start + match[2].length;
    return (
      <>
        {text.slice(0, start)}
        <span className={markClassName}>{text.slice(start, end)}</span>
        {text.slice(end)}
      </>
    );
  }

  // Fallback: first case-insensitive substring match
  const idx = text.toLowerCase().indexOf(target.toLowerCase());
  if (idx === -1) return <>{text}</>;

  return (
    <>
      {text.slice(0, idx)}
      <span className={markClassName}>{text.slice(idx, idx + target.length)}</span>
      {text.slice(idx + target.length)}
    </>
  );
}
