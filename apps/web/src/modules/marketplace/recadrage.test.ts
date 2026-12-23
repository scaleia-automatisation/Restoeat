import { describe, expect, it } from "vitest";
import {
  cadreInitial,
  deplacer,
  FORMAT_COUVERTURE,
  FORMAT_LOGO,
  limiterCadre,
  tailleExport,
  zoneVisible,
  ZOOM_MAX,
  zoomer,
  zoomMin,
} from "./recadrage";

const paysage = { largeur: 4000, hauteur: 3000 };
const large = { largeur: 1000, hauteur: 250 };

describe("recadrage", () => {
  it("remplit le cadre de la couverture, image centrée", () => {
    const cadre = cadreInitial(paysage, FORMAT_COUVERTURE);
    expect(cadre).toEqual({ zoom: 1, x: 0.5, y: 0.5 });
    expect(zoneVisible(paysage, FORMAT_COUVERTURE, cadre)).toEqual({
      x: 0,
      y: 500,
      largeur: 4000,
      hauteur: 2000,
    });
  });

  it("montre un logo large en entier, avec des marges", () => {
    const cadre = cadreInitial(large, FORMAT_LOGO);
    expect(cadre.zoom).toBe(0.25);
    expect(zoneVisible(large, FORMAT_LOGO, cadre)).toEqual({
      x: 0,
      y: -375,
      largeur: 1000,
      hauteur: 1000,
    });
    expect(zoomMin(large, FORMAT_COUVERTURE)).toBe(1);
  });

  it("ne laisse jamais de vide au bord", () => {
    const cadre = deplacer(paysage, FORMAT_COUVERTURE, { zoom: 2, x: 0.5, y: 0.5 }, 10, -10);
    const zone = zoneVisible(paysage, FORMAT_COUVERTURE, cadre);
    expect(zone.x).toBeCloseTo(0);
    expect(zone.y + zone.hauteur).toBeCloseTo(3000);
  });

  it("limite le zoom", () => {
    const cadre = { zoom: 1, x: 0.5, y: 0.5 };
    expect(zoomer(paysage, FORMAT_COUVERTURE, cadre, 99).zoom).toBe(ZOOM_MAX);
    expect(zoomer(paysage, FORMAT_COUVERTURE, cadre, 0).zoom).toBe(1);
    expect(limiterCadre(large, FORMAT_LOGO, { zoom: 0, x: 0, y: 0 })).toEqual({
      zoom: 0.25,
      x: 0.5,
      y: 0.5,
    });
  });

  it("garde le point visé en place pendant le zoom", () => {
    const ancre = { x: 0.7, y: 0.4 };
    const avant = { zoom: 1.5, x: 0.5, y: 0.5 };
    const point = (cadre: typeof avant) => {
      const zone = zoneVisible(paysage, FORMAT_COUVERTURE, cadre);
      return [zone.x + ancre.x * zone.largeur, zone.y + ancre.y * zone.hauteur];
    };
    const apres = zoomer(paysage, FORMAT_COUVERTURE, avant, 3, ancre);
    expect(point(apres)[0]).toBeCloseTo(point(avant)[0]!);
    expect(point(apres)[1]).toBeCloseTo(point(avant)[1]!);
  });

  it("exporte aux bonnes proportions, sans agrandir", () => {
    const cadre = { zoom: 1, x: 0.5, y: 0.5 };
    expect(tailleExport(paysage, FORMAT_COUVERTURE, cadre)).toEqual({
      largeur: 1600,
      hauteur: 800,
    });
    expect(tailleExport({ largeur: 300, hauteur: 200 }, FORMAT_LOGO, cadre)).toEqual({
      largeur: 200,
      hauteur: 200,
    });
  });
});
