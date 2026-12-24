import { describe, expect, it } from "vitest";
import { lienListe, nombreDePages, numerosDePages, pageCourante } from "./pagination";

describe("pagination de la liste des restaurants", () => {
  it("compte 16 restaurants par page", () => {
    expect(nombreDePages(0)).toBe(1);
    expect(nombreDePages(16)).toBe(1);
    expect(nombreDePages(17)).toBe(2);
    expect(nombreDePages(48)).toBe(3);
  });

  it("ramène la page demandée dans les bornes", () => {
    expect(pageCourante("", 40)).toBe(1);
    expect(pageCourante("abc", 40)).toBe(1);
    expect(pageCourante("-2", 40)).toBe(1);
    expect(pageCourante("2", 40)).toBe(2);
    expect(pageCourante("99", 40)).toBe(3);
  });

  it("garde les filtres dans les liens et omet la page 1", () => {
    expect(lienListe({})).toBe("/restaurants");
    expect(lienListe({ page: 1 })).toBe("/restaurants");
    expect(lienListe({ cuisine: "africaine", page: 2 })).toBe(
      "/restaurants?cuisine=africaine&page=2",
    );
    expect(lienListe({ q: "riz gras", ville: "Dakar", ouvert: true, lat: 14.7, lng: -17.4 })).toBe(
      "/restaurants?q=riz+gras&ville=Dakar&ouvert=1&lat=14.7&lng=-17.4",
    );
    expect(lienListe({ pays: "SN", ville: "Thiès", pres: "sn-dakar" })).toBe(
      "/restaurants?pays=SN&ville=Thi%C3%A8s&pres=sn-dakar",
    );
    // La position exacte remplace la ville de référence.
    expect(lienListe({ pres: "sn-dakar", lat: 14.7, lng: -17.4 })).toBe(
      "/restaurants?lat=14.7&lng=-17.4",
    );
  });

  it("affiche des numéros de page compacts", () => {
    expect(numerosDePages(1, 3)).toEqual([1, 2, 3]);
    expect(numerosDePages(1, 10)).toEqual([1, 2, 3, 4, null, 10]);
    expect(numerosDePages(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
    expect(numerosDePages(10, 10)).toEqual([1, null, 7, 8, 9, 10]);
  });
});
