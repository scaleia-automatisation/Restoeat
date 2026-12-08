import { afterEach, describe, expect, it, vi } from "vitest";
import { lireEnvPublic, supabaseConfigure } from "./env";

afterEach(() => vi.unstubAllEnvs());

describe("lireEnvPublic", () => {
  it("lit une configuration complète", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "cle-publique");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    expect(lireEnvPublic()).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "cle-publique",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    });
    expect(supabaseConfigure()).toBe(true);
  });

  it("explique clairement ce qui manque", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "pas-une-url");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    expect(() => lireEnvPublic()).toThrow(/Configuration incomplète/);
    expect(supabaseConfigure()).toBe(false);
  });
});
