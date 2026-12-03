import { createHash } from "node:crypto";

import { CLOUDINARY_FOLDER, type PhotoInput } from "@/lib/rules/photos";

export type CloudinaryConfig = { cloudName: string; apiKey: string; apiSecret: string };

export function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  return cloudName && apiKey && apiSecret ? { cloudName, apiKey, apiSecret } : null;
}

/** Signature Cloudinary : paramètres triés, « clé=valeur » joints par « & », puis le secret, en SHA-1. */
export function signParams(params: Record<string, string | number>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .filter((k) => params[k] !== "" && params[k] !== undefined)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(toSign + apiSecret).digest("hex");
}

/** Paramètres signés pour un envoi direct depuis le navigateur (le secret ne quitte jamais le serveur). */
export function createUploadSignature(config: CloudinaryConfig, now = Math.floor(Date.now() / 1000)) {
  const params = { folder: CLOUDINARY_FOLDER, timestamp: now };
  return {
    cloudName: config.cloudName,
    apiKey: config.apiKey,
    folder: params.folder,
    timestamp: params.timestamp,
    signature: signParams(params, config.apiSecret),
  };
}

/** N'accepte que des images de NOTRE compte Cloudinary, dans notre dossier (le navigateur n'est pas fiable). */
export function isTrustedPhoto(photo: PhotoInput, cloudName: string): boolean {
  const prefix = `https://res.cloudinary.com/${cloudName}/image/upload/`;
  return (
    photo.url.startsWith(prefix) &&
    !photo.url.includes("..") &&
    photo.publicId.startsWith(`${CLOUDINARY_FOLDER}/`) &&
    !photo.publicId.includes("..") &&
    photo.url.includes(photo.publicId)
  );
}

/** Supprime des images chez Cloudinary (au mieux : une image orpheline ne bloque rien). */
export async function destroyPhotos(publicIds: string[]): Promise<void> {
  const config = getCloudinaryConfig();
  if (!config || publicIds.length === 0) return;
  await Promise.allSettled(
    publicIds.map(async (publicId) => {
      const timestamp = Math.floor(Date.now() / 1000);
      const body = new URLSearchParams({
        public_id: publicId,
        timestamp: String(timestamp),
        invalidate: "true", // purge aussi la copie en cache du CDN
        api_key: config.apiKey,
        signature: signParams({ public_id: publicId, timestamp, invalidate: "true" }, config.apiSecret),
      });
      await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/image/destroy`, { method: "POST", body });
    }),
  );
}
