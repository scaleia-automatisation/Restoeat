import { describe, expect, it } from "vitest";
import { celluleCsv, ligneCsv } from "./csv";

describe("CSV", () => {
  it("double les guillemets et neutralise les formules", () => {
    expect(celluleCsv('Riz "rouge"')).toBe('"Riz ""rouge"""');
    expect(celluleCsv("=SOMME(A1)")).toBe(`"'=SOMME(A1)"`);
    expect(celluleCsv(-1500)).toBe('"-1500"');
    expect(celluleCsv(null)).toBe('""');
  });

  it("sépare les cellules par des points-virgules", () => {
    expect(ligneCsv(["a", 1])).toBe('"a";"1"');
  });
});
