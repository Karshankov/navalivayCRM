const LIQUID_SLUG_KEYWORDS = ["liquid", "liq", "zhidk", "juice", "salt"];
const LIQUID_NAME_KEYWORDS = ["жидк", "солев", "liquid", "juice", "salt"];

export function resolveCategoryDisplayMode(
  category: { id: string; slug: string; name: string; displayMode?: string | null } | null,
  productsPool: readonly { categoryId?: string | null; strength?: string | null }[] = [],
): "default" | "liquid" | "visual" {
  if (!category) return "default";
  if (category.displayMode === "liquid" || category.displayMode === "visual") {
    return category.displayMode;
  }

  const slug = (category.slug || "").toLowerCase();

  // Исключения: категории устройств всегда используют стандартный режим
  if (
    slug.includes("pod") ||
    slug.includes("disposable") ||
    slug === "ustrojstva"
  ) {
    return "default";
  }

  if (LIQUID_SLUG_KEYWORDS.some((keyword) => slug.includes(keyword))) {
    return "liquid";
  }

  const name = (category.name || "").toLowerCase();
  if (LIQUID_NAME_KEYWORDS.some((keyword) => name.includes(keyword))) {
    return "liquid";
  }

  if (productsPool.length) {
    const inCategory = productsPool.filter(
      (product) => product.categoryId === category.id,
    );
    if (inCategory.length) {
      const withStrength = inCategory.filter(
        (product) =>
          typeof product.strength === "string" &&
          product.strength.trim().length > 0,
      );
      if (
        withStrength.length >= Math.max(1, Math.round(inCategory.length * 0.4))
      ) {
        return "liquid";
      }
    }
  }

  return "default";
}
