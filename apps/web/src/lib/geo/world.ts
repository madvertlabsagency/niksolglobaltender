import "server-only";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import world from "world-atlas/countries-110m.json";
import isoNumeric from "./iso-numeric.json";

/** Country outlines projected with Equal Earth (equal-area, so regions are not visually inflated). */
const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
function project(lon: number, lat: number): [number, number] {
  const l = (lon * Math.PI) / 180;
  const p = (lat * Math.PI) / 180;
  const t = Math.asin(M * Math.sin(p));
  const t2 = t * t, t6 = t2 * t2 * t2;
  const x = (l * Math.cos(t)) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
  const y = t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
  return [x, -y];
}
const SCALE = 150;
const [X0] = project(-180, 0);
const [, Y0] = project(0, 90);
export const MAP_WIDTH = Math.round(-X0 * 2 * SCALE);
export const MAP_HEIGHT = Math.round(-Y0 * 2 * SCALE);

function ringPath(ring: number[][]) {
  let d = "";
  let prevLon: number | null = null;
  for (const [lon, lat] of ring) {
    const [x, y] = project(lon, lat);
    const px = ((x - X0) * SCALE).toFixed(1);
    const py = ((y - Y0) * SCALE).toFixed(1);
    d += (prevLon === null || Math.abs(lon - prevLon) > 180 ? "M" : "L") + px + "," + py;
    prevLon = lon;
  }
  return d + "Z";
}

let cache: { code: string; name: string; d: string }[] | null = null;
export function countryShapes() {
  if (cache) return cache;
  const topo = world as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
  const fc = feature(topo, topo.objects.countries) as unknown as GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon, { name: string }>;
  const map = isoNumeric as Record<string, string>;
  cache = fc.features
    .filter((f) => f.properties?.name !== "Antarctica")
    .map((f) => {
      const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
      const d = polys.map((poly) => poly.map(ringPath).join("")).join("");
      const id = String(f.id ?? "").padStart(3, "0");
      return { code: map[id] ?? map[String(f.id)] ?? "", name: f.properties?.name ?? "", d };
    });
  return cache;
}
