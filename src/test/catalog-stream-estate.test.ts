import { describe, expect, it } from "vitest";
import { mapStreamProperty, type StreamProperty } from "../lib/catalog-stream-estate";

const sample: StreamProperty = {
  uuid: "38cb65b9-2965-4bd0-bc9b-2b8a8be7c457",
  title: "Appartement 2 pieces",
  transactionType: 1,
  propertyType: 0,
  price: 950,
  surface: 30,
  room: 3,
  city: { name: "Paris 18e", zipcode: "75018" },
  pictures: ["https://pictures.notif.immo/a.jpg"],
  expired: false,
  updatedAt: "2023-05-24T09:29:17+02:00",
  adverts: [
    {
      uuid: "21f2a17b-dae3-4ea4-976f-e521cebfe609",
      price: 950,
      surface: 30,
      url: "https://www.century21.fr/trouver_logement/detail/2424196788/",
      pictures: ["https://pictures.notif.immo/b.jpg"],
      energy: { category: "C" },
      publisher: { name: "Century21", type: 1, category: "Portails" },
      contact: { agency: "Agence Immo 2000" },
      updatedAt: "2023-05-25T09:00:00+02:00",
    },
    { uuid: "u2", price: 960, publisher: { name: "Bien'ici", type: 1 } },
  ],
};

describe("Stream Estate → annonces normalisées", () => {
  const l = mapStreamProperty(sample);
  it("une annonce par source, regroupées par l'identifiant du bien", () => {
    expect(l).toHaveLength(2);
    expect(l.every((x) => x.providerPropertyId === sample.uuid)).toBe(true);
    expect(l[0]).toMatchObject({
      transaction: "location",
      propertyType: "appartement",
      postalCode: "75018",
      city: "Paris 18e",
      portal: "century21",
      dpe: "C",
      price: 950,
      advertiserType: "agence",
      expired: false,
    });
    expect(l[0]!.photos).toEqual(["https://pictures.notif.immo/b.jpg"]);
  });
  it("complète depuis le bien quand l'annonce est incomplète", () => {
    expect(l[1]).toMatchObject({
      portal: "bienici",
      surface: 30,
      rooms: 3,
      price: 960,
      externalId: "u2",
    });
    expect(l[1]!.photos).toEqual(["https://pictures.notif.immo/a.jpg"]);
  });
  it("bien sans annonce détaillée : une annonce de repli, retrait propagé", () => {
    const r = mapStreamProperty({ uuid: "p", transactionType: 0, propertyType: 1, expired: true });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      externalId: "p",
      transaction: "achat",
      propertyType: "maison",
      expired: true,
    });
  });
});
