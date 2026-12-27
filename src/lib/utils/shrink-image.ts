import { ApiError } from "@/lib/api/errors";

const WIDEST = 1600;

/** A smaller copy for the web, so a poster of many megabytes can be sent and opens quickly on a phone. It also leaves out where a photo was taken. */
export async function shrinkImage(file: File): Promise<File> {
  const unreadable = new ApiError("VALIDATION", "This picture can't be opened. Choose a JPG, PNG or WebP file.");
  const picture = await createImageBitmap(file).catch(() => { throw unreadable; });
  const scale = Math.min(1, WIDEST / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const paper = canvas.getContext("2d");
  if (!paper) throw unreadable;
  // JPEG has no transparency, and would show it as black.
  paper.fillStyle = "#fff";
  paper.fillRect(0, 0, canvas.width, canvas.height);
  paper.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.86));
  if (!blob) throw unreadable;
  return new File([blob], "poster.jpg", { type: "image/jpeg" });
}
