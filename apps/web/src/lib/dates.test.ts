import { describe, expect, it } from "vitest";
import { formaterDateHeure, formaterHeure } from "./dates";

describe("dates", () => {
  it("affiche l'heure dans le fuseau du restaurant", () => {
    const iso = "2026-12-08T13:05:00Z";
    expect(formaterHeure(iso, "Africa/Dakar")).toBe("13:05");
    expect(formaterHeure(iso, "Africa/Douala")).toBe("14:05");
    expect(formaterDateHeure(iso, "Africa/Dakar")).toContain("2026");
  });
});
