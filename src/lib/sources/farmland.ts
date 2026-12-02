import "server-only";
import snapshot from "@/data/pai-farmland.json";
import type { FarmlandData } from "../types";

/**
 * Agricultural land-use polygons mapped in OpenStreetMap inside the Pai bounding box.
 * This is crowd-sourced map data, NOT an official plot registry, and it may be incomplete.
 *
 * Served from a snapshot committed to the repo (src/data/pai-farmland.json). Querying the public
 * Overpass servers at request time took up to 45 s on a cold serverless start and could fail,
 * which left the layer empty for some visitors. Refresh the snapshot with:
 *   node scripts/refresh-farmland.mjs
 */
export async function fetchFarmland(): Promise<FarmlandData> {
  return snapshot as unknown as FarmlandData;
}
