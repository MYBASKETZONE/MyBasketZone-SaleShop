/** Côté navigateur : allège une image puis l'envoie directement à Cloudinary (envoi signé par le serveur). */

const MAX_SIDE = 1600;
const QUALITY = 0.85;
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

export type UploadSignature = { cloudName: string; apiKey: string; folder: string; timestamp: number; signature: string };

/** Réduit à 1 600 px de côté au plus et recompresse en JPEG (photos de téléphone : plusieurs Mo). */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file; // format que le navigateur ne décode pas : Cloudinary s'en charge
  }
}

export async function uploadPhoto(file: File, sign: UploadSignature): Promise<{ url: string; publicId: string }> {
  if (!file.type.startsWith("image/")) throw new Error("Ce fichier n’est pas une image.");
  if (file.size > MAX_PHOTO_BYTES) throw new Error("Image trop lourde (15 Mo maximum).");
  const body = new FormData();
  body.append("file", await shrink(file));
  body.append("api_key", sign.apiKey);
  body.append("timestamp", String(sign.timestamp));
  body.append("folder", sign.folder);
  body.append("signature", sign.signature);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${sign.cloudName}/image/upload`, { method: "POST", body });
  if (!res.ok) throw new Error("L’envoi de la photo a échoué. Réessayez.");
  const data = (await res.json()) as { secure_url?: string; public_id?: string };
  if (!data.secure_url || !data.public_id) throw new Error("Réponse inattendue du service photo.");
  return { url: data.secure_url, publicId: data.public_id };
}
