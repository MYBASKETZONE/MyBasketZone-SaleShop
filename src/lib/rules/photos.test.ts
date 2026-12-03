import { describe, expect, it } from "vitest";

import { createUploadSignature, isTrustedPhoto, signParams } from "../cloudinary";
import { MAX_PHOTOS, movePhoto, nextAngle } from "./photos";

describe("photos", () => {
  it("attribue les angles dans l'ordre", () => {
    expect(nextAngle([])).toBe("Profil");
    expect(nextAngle(["Profil", "Face"])).toBe("Dessus");
    expect(nextAngle(["Profil", null, "Dessus"])).toBe("Face");
  });
  it("s'arrête après six photos", () => {
    expect(MAX_PHOTOS).toBe(6);
    expect(nextAngle(["Profil", "Face", "Dessus", "Semelle", "Arrière", "Détail"])).toBeNull();
  });
  it("déplace une photo sans modifier l'original", () => {
    const list = ["a", "b", "c"];
    expect(movePhoto(list, 0, 1)).toEqual(["b", "a", "c"]);
    expect(movePhoto(list, 0, 5)).toEqual(["a", "b", "c"]);
    expect(list).toEqual(["a", "b", "c"]);
  });
});

describe("signature Cloudinary", () => {
  it("reproduit l'exemple officiel de la documentation", () =>
    expect(
      signParams({ eager: "w_400,h_300,c_pad|w_260,h_200,c_crop", public_id: "sample_image", timestamp: 1315060510 }, "abcd"),
    ).toBe("bfd09f95f331f558cbd1320e67aa8d488770583e"));
  it("signe le dossier et l'horodatage", () => {
    const sig = createUploadSignature({ cloudName: "demo", apiKey: "k", apiSecret: "abcd" }, 1315060510);
    expect(sig).toMatchObject({ cloudName: "demo", folder: "mybasketzone/products", timestamp: 1315060510 });
    expect(sig.signature).toBe(signParams({ folder: "mybasketzone/products", timestamp: 1315060510 }, "abcd"));
  });
  it("n'accepte que les images de notre compte et de notre dossier", () => {
    const ok = { url: "https://res.cloudinary.com/demo/image/upload/v1/mybasketzone/products/a1.jpg", publicId: "mybasketzone/products/a1", label: "Profil" };
    expect(isTrustedPhoto(ok, "demo")).toBe(true);
    expect(isTrustedPhoto(ok, "autre")).toBe(false);
    expect(isTrustedPhoto({ ...ok, url: "https://evil.example/mybasketzone/products/a1.jpg" }, "demo")).toBe(false);
    expect(isTrustedPhoto({ ...ok, publicId: "autre/dossier/a1" }, "demo")).toBe(false);
    expect(isTrustedPhoto({ ...ok, publicId: "mybasketzone/products/../x" }, "demo")).toBe(false);
  });
});
