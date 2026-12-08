import { describe, expect, it } from "vitest";
import { bornesPeriode } from "./periodes";

describe("bornesPeriode", () => {
  const jeudi = "2026-12-10";

  it("calcule hier, la semaine (depuis lundi) et le mois", () => {
    expect(bornesPeriode("hier", jeudi)).toEqual({
      periode: "hier",
      debut: "2026-12-09",
      fin: "2026-12-09",
    });
    expect(bornesPeriode("semaine", jeudi)).toMatchObject({ debut: "2026-12-07", fin: jeudi });
    expect(bornesPeriode("semaine", "2026-12-13")).toMatchObject({ debut: "2026-12-07" });
    expect(bornesPeriode("mois", jeudi)).toMatchObject({ debut: "2026-12-01", fin: jeudi });
  });

  it("accepte une période personnalisée valide et refuse le reste", () => {
    expect(bornesPeriode("personnalisee", jeudi, "2026-11-01", "2026-11-30")).toMatchObject({
      debut: "2026-11-01",
      fin: "2026-11-30",
    });
    expect(bornesPeriode("personnalisee", jeudi, "2026-11-30", "2026-11-01").periode).toBe(
      "aujourdhui",
    );
    expect(bornesPeriode("personnalisee", jeudi, "2024-01-01", "2026-11-01").periode).toBe(
      "aujourdhui",
    );
    expect(bornesPeriode(undefined, jeudi)).toEqual({
      periode: "aujourdhui",
      debut: jeudi,
      fin: jeudi,
    });
  });
});
