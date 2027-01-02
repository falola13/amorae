import type { QueryClient } from "@tanstack/react-query";

import { uploadPhoto } from "@/lib/api/upload";
import { keys } from "@/lib/query/keys";
import { studioApi } from "../api";
import { limits } from "../registry";
import type { Asset } from "../schemas";

const LONGEST = 2000;

/** Something about the photograph itself, in words to show. */
export class PhotoProblem extends Error {}

/**
 * The photograph drawn again as a plain JPEG. Unlike shrinkPhoto this never
 * sends the original: a camera's file says where and when it was taken, and
 * that is not ours to pass on.
 */
export async function redraw(photo: File): Promise<Blob> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(photo);
  } catch {
    throw new PhotoProblem(
      "This phone can’t open that photo. Try saving it as a JPEG, or choose another.",
    );
  }
  try {
    const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const pen = canvas.getContext("2d");
    if (!pen) throw new PhotoProblem("This phone couldn’t prepare that photo. Try another.");
    // A see-through picture would otherwise come out on black.
    pen.fillStyle = "#ffffff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
    if (!jpeg) throw new PhotoProblem("This phone couldn’t prepare that photo. Try another.");
    if (jpeg.size > limits.image_bytes)
      throw new PhotoProblem("That photo is too large, even made smaller. Try another.");
    return jpeg;
  } finally {
    picture.close();
  }
}

/** One photograph, from the phone to ready to use. */
export async function addPhoto(experienceId: string, photo: File): Promise<Asset> {
  if (photo.type !== "" && !photo.type.startsWith("image/"))
    throw new PhotoProblem("That file isn’t a photo.");
  const jpeg = await redraw(photo);
  const { id, ticket } = await studioApi.reserve(experienceId, jpeg);
  try {
    await uploadPhoto(ticket, jpeg);
  } catch {
    throw new PhotoProblem(
      "That photo didn’t finish sending. Check your connection and try again.",
    );
  }
  return studioApi.confirm(experienceId, id);
}

/** So the new photograph can be drawn without waiting for the list again. */
export const rememberAsset = (qc: QueryClient, experienceId: string, asset: Asset) =>
  qc.setQueriesData<Asset[]>(
    { queryKey: keys.studioAssets, predicate: (q) => q.queryKey.at(-1) === experienceId },
    (old) => [...(old ?? []).filter((a) => a.id !== asset.id), asset],
  );
