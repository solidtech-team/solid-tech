// Mirrors apps/api SlugGenerator.baseSlug() for the live read-only web address preview.
export function slugPreview(name: string, maxBaseLength = 108, fallback = "category"): string {
  const normalized = name.normalize("NFKD").replace(/\p{M}+/gu, "");
  const slug = normalized
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) return fallback;
  const trimmed = slug.slice(0, maxBaseLength).replace(/-+$/g, "");
  return trimmed || fallback;
}
