export function isPublicRestaurant(row) {
  if (!row || row.operating_status !== "confirmed_open" || row.memorial) return false;
  if (row.release_status) return row.release_status === "verified";
  // Versions of the catalog before structured publication review had no release status.
  const reviewText = [row.status, row.verification_note].filter((value) => typeof value === "string").join(" ");
  return !/候选记录|旧目录待复核|不计入已核查数量|尚未完成[^。；;]*核查/.test(reviewText);
}
