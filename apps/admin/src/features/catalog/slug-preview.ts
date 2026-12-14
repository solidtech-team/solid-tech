// Mirrors apps/api SlugGenerator.baseSlug() for the live read-only web address preview.
export function slugPreview(name: string): string {
  const normalized = name.normalize("NFKD").replace(/\p{M}+/gu, "");
  const slug = normalized
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) return "category";
  const trimmed = slug.slice(0, 108).replace(/-+$/g, "");
  return trimmed || "category";
}
