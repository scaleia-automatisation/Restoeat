import { describe, expect, it } from "vitest";
import { distanceKm } from "./geographie";

const dakar = { latitude: 14.694, longitude: -17.444 };
const abidjan = { latitude: 5.354, longitude: -4.002 };

describe("distanceKm", () => {
  it("mesure la distance à vol d'oiseau, dans les deux sens", () => {
    expect(distanceKm(dakar, dakar)).toBe(0);
    expect(Math.round(distanceKm(dakar, abidjan) / 10)).toBe(180);
    expect(distanceKm(abidjan, dakar)).toBeCloseTo(distanceKm(dakar, abidjan), 6);
  });
});
