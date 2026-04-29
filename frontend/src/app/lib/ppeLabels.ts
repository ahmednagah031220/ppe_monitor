export const PPE_SLUGS = ["helmet", "vest", "gloves", "boots", "goggles"] as const;
export type PPESlug = (typeof PPE_SLUGS)[number];

const LABELS: Record<PPESlug, string> = {
  helmet: "Helmet",
  vest: "Vest",
  gloves: "Gloves",
  boots: "Boots",
  goggles: "Goggles",
};

export function normalizePpeSlug(raw: string): string {
  return raw.trim().toLowerCase();
}

export function displayPpe(raw: string): string {
  const s = normalizePpeSlug(raw) as PPESlug;
  return LABELS[s] ?? raw;
}

export function isMissingPpe(missingList: string[], slug: PPESlug): boolean {
  return missingList.some((p) => normalizePpeSlug(p) === slug);
}
