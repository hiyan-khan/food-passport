import { isPublicRestaurant } from "./eligibility.mjs";
import { matchesAttributes, verifiedPrice, verifiedDiet } from "./attributes.mjs";
import { distanceKm } from "./queries.mjs";

export function matchesExploration(row, { dietarySelections = [], methodSelections = [], directoryBudget = "", directoryDistance = "", userLocation = null, legacyHalalWhole = false } = {}) {
  if (!isPublicRestaurant(row) || !matchesAttributes(row, dietarySelections, methodSelections)) return false;
  if (legacyHalalWhole && dietarySelections.includes("halal_friendly") && verifiedDiet(row, "halal_friendly")?.scope !== "whole_restaurant") return false;
  const budget = Number(directoryBudget), price = verifiedPrice(row);
  if (budget && (!price || price.max > budget)) return false;
  const radius = Number(directoryDistance);
  if (radius && userLocation) {
    const distance = distanceKm(userLocation, row);
    if (!Number.isFinite(distance) || distance > radius) return false;
  }
  return true;
}
