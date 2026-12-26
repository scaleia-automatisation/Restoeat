import { describe, expect, it } from "vitest";
import { formatTelephone, grouperTelephone } from "./telephone-national";

describe("numéro de téléphone national", () => {
  it("demande 9 chiffres au Sénégal, avec l'indicatif +221", () => {
    expect(formatTelephone("SN")).toEqual({ indicatif: "+221", minimum: 9, maximum: 9 });
  });
  it("reste souple quand la longueur n'est pas fixée, et suit le Sénégal par défaut", () => {
    expect(formatTelephone("FR")).toEqual({ indicatif: "+33", minimum: 6, maximum: 14 });
    expect(formatTelephone("??")).toEqual(formatTelephone("SN"));
  });
  it("groupe les chiffres, même pendant la saisie", () => {
    expect(grouperTelephone("772542425")).toBe("77 254 24 25");
    expect(grouperTelephone("7725", 9)).toBe("77 25");
    expect(grouperTelephone("0712345678")).toBe("07 12 34 56 78");
    expect(grouperTelephone("")).toBe("");
  });
});
