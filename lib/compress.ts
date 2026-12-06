export async function compressPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.size > 30 * 1024 * 1024)
    throw new Error(
      "Choose an image under 30 MB. Convert HEIC to JPEG if your browser cannot open it.",
    );
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Cannot open this image. Try JPEG, PNG, or WebP.");
  });
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Photo processing is unavailable");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let result: Blob | null = null;
    for (const quality of [0.86, 0.75, 0.64, 0.52, 0.4]) {
      result = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (result && result.size <= 500 * 1024) break;
    }
    if (!result || result.size > 2 * 1024 * 1024)
      throw new Error("Photo is too large after compression");
    return result;
  } finally {
    bitmap.close();
  }
}
