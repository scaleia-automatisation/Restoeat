import { describe, expect, it } from "vitest";
import { lireTheme } from "./theme";

describe("lireTheme", () => {
  it("garde une valeur connue", () => {
    expect(lireTheme("sombre")).toBe("sombre");
    expect(lireTheme("clair")).toBe("clair");
  });
  it("revient au thème du système pour une valeur inconnue ou absente", () => {
    expect(lireTheme("rose")).toBe("systeme");
    expect(lireTheme(undefined)).toBe("systeme");
  });
});
