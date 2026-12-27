import "server-only";

type Kind = { type: "image/jpeg" | "image/png" | "image/webp" | "application/pdf"; extension: string };

/** The type according to the file's own bytes. Its name and what the browser says about it prove nothing. */
export function fileType(bytes: Uint8Array): Kind | undefined {
  const starts = (...values: number[]) => values.every((value, i) => bytes[i] === value);
  const end = Buffer.from(bytes.subarray(-1024));
  if (starts(0xff, 0xd8, 0xff)) return { type: "image/jpeg", extension: "jpg" };
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) && end.includes("IEND")) return { type: "image/png", extension: "png" };
  if (starts(0x52, 0x49, 0x46, 0x46) && Buffer.from(bytes.subarray(8, 12)).toString("latin1") === "WEBP") return { type: "image/webp", extension: "webp" };
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d) && end.includes("%%EOF")) return { type: "application/pdf", extension: "pdf" };
}
