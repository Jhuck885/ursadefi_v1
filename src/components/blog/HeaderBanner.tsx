/**
 * Theme-aware 1600x600 header. Both images are in the HTML; the site's `dark` class on <html>
 * picks which one shows. Only the light image carries alt text; the dark duplicate has alt="" so screen readers announce the title once.
 */
export default function HeaderBanner({ name, title }: { name: string; title: string }) {
  const base = `/blog/header/${name}`;
  const cls = 'w-full h-auto rounded-[var(--r-lg)] border border-[var(--border)]';
  return (
    <div className="aspect-[8/3] mb-8" data-testid="blog-header">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${base}-light.webp`} alt={title} width={1600} height={600} className={`${cls} dark:hidden`} fetchPriority="high" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${base}-dark.webp`} alt="" width={1600} height={600} className={`${cls} hidden dark:block`} fetchPriority="high" />
    </div>
  );
}
