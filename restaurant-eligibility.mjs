const unresolvedNote = /候选记录|旧目录待复核|不计入已核查数量|尚未完成[^。；;]*核查/;

export function isPublicRestaurant(row) {
  if (!row || row.operating_status !== "confirmed_open") return false;
  const reviewText = [row.status, row.verification_note].filter((value) => typeof value === "string").join(" ");
  return !unresolvedNote.test(reviewText);
}
