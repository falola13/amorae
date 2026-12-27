import type { PhotoTicket } from "./types";

/** Ten megabytes, the cap Q-06 chose. Checked before anything is sent. */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** Sends one photo straight to Cloudinary, on a ticket our own API signed. */
export async function uploadPhoto(ticket: PhotoTicket, photo: Blob): Promise<void> {
  const form = new FormData();
  // Exactly what the server signed: the signature covers this list.
  for (const [key, value] of Object.entries(ticket.fields)) form.append(key, value);
  form.append("file", photo);

  const upload = await fetch(ticket.upload_url, { method: "POST", body: form });
  if (!upload.ok) {
    // The body says why; the status alone cannot tell a wrong cloud name
    // from a refused signature.
    throw new Error(`photo upload refused (${upload.status}): ${await upload.text()}`);
  }
}

/**
 * The photo at a size worth sending: a camera's twelve megapixels are slow to
 * upload several at a time and never seen. Anything this browser can't redraw
 * goes as it is.
 */
export async function shrinkPhoto(photo: File, longest = 2000): Promise<Blob> {
  try {
    const picture = await createImageBitmap(photo);
    const scale = Math.min(1, longest / Math.max(picture.width, picture.height));
    if (scale === 1 && photo.size < 1024 * 1024) return photo;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const smaller = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, "image/jpeg", 0.88),
    );
    return smaller && smaller.size < photo.size ? smaller : photo;
  } catch {
    return photo;
  }
}
