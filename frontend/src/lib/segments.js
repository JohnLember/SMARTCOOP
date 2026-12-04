// Farmer segment labels and colors, shared by the staff page and the MAO dashboard.
export const SEGMENTS = ["CORE", "STEADY", "OCCASIONAL", "DORMANT"];
export const SEGMENT = {
  CORE: { label: "Core", priority: "Priority 1", color: "green", accent: "emerald", rule: "Delivered 9+ of 12 months, top third by kg" },
  STEADY: { label: "Steady", priority: "Priority 2", color: "blue", accent: "blue", rule: "Delivered 6+ of 12 months" },
  OCCASIONAL: { label: "Occasional", priority: "Priority 3", color: "amber", accent: "amber", rule: "Delivered 1–5 months, still delivering" },
  DORMANT: { label: "Dormant", priority: "No priority", color: "slate", accent: "red", rule: "Nothing in the last 3 months — follow up" },
};

export const peso = (n) => `₱${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
