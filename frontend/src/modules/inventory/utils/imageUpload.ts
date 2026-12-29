import { heicTo } from "heic-to";

// Ported from the Angular app's upload.component.ts file handling pipeline.

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

function inferMimeTypeFromFileName(fileName: string): string {
  const name = fileName.toLowerCase();
  if (name.endsWith(".heic")) return "image/heic";
  if (name.endsWith(".heif")) return "image/heif";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".webp")) return "image/webp";
  if (name.endsWith(".gif")) return "image/gif";
  if (name.endsWith(".bmp")) return "image/bmp";
  if (name.endsWith(".tif") || name.endsWith(".tiff")) return "image/tiff";
  return "";
}

function getEffectiveFileType(file: File): string {
  return (file.type || "").toLowerCase() || inferMimeTypeFromFileName(file.name);
}

function ensureKnownFileType(file: File): File {
  if (file.type) return file;
  const inferredType = inferMimeTypeFromFileName(file.name);
  if (!inferredType) return file;
  return new File([file], file.name, { type: inferredType, lastModified: file.lastModified });
}

function isHeicFile(file: File): boolean {
  const type = getEffectiveFileType(file);
  const name = file.name.toLowerCase();
  return type === "image/heic" || type === "image/heif" || name.endsWith(".heic") || name.endsWith(".heif");
}

function isLikelyImageFile(file: File): boolean {
  if (getEffectiveFileType(file).startsWith("image/")) return true;
  return /\.(heic|heif|jpg|jpeg|png|webp|gif|bmp|tif|tiff)$/i.test(file.name);
}

function isDirectlySupportedUploadImage(file: File): boolean {
  const type = getEffectiveFileType(file);
  const name = file.name.toLowerCase();
  return type === "image/jpeg" || type === "image/jpg" || type === "image/png" || name.endsWith(".jpg") || name.endsWith(".jpeg") || name.endsWith(".png");
}

async function convertHeicToJpeg(file: File): Promise<File> {
  const convertedBlob = await heicTo({ blob: file, type: "image/jpeg", quality: 0.92 });
  if (!(convertedBlob instanceof Blob) || convertedBlob.size === 0) {
    throw new Error("HEIC conversion returned an empty image.");
  }
  const baseName = file.name.replace(/\.(heic|heif)$/i, "");
  return new File([convertedBlob], `${baseName}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
}

async function convertImageToJpegViaCanvas(file: File): Promise<File> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Unable to decode image in browser."));
      img.src = objectUrl;
    });

    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error("Image dimensions are invalid for conversion.");

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available for conversion.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size === 0) {
            reject(new Error("Browser conversion produced an empty JPG."));
            return;
          }
          resolve(blob);
        },
        "image/jpeg",
        0.92
      );
    });

    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([jpegBlob], `${baseName}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function normalizeImageForUpload(file: File): Promise<File> {
  if (isHeicFile(file)) {
    try {
      return await convertHeicToJpeg(file);
    } catch {
      return file;
    }
  }
  if (!isDirectlySupportedUploadImage(file)) {
    try {
      return await convertImageToJpegViaCanvas(file);
    } catch {
      return file;
    }
  }
  return file;
}

export type PreparedUploadFile = { file: File; error: null } | { file: null; error: string };

// DEMARC's Angular upload only validates type/size (strict `file.type.startsWith('image/')`,
// no HEIC/other-format conversion) — do NOT add conversion here, it would diverge from the reference.
export function validateImageFile(file: File): PreparedUploadFile {
  if (!file.type || !file.type.startsWith("image/")) {
    return { file: null, error: "Only image files are allowed." };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return { file: null, error: "File is too large. Maximum allowed size is 5 MB." };
  }
  return { file, error: null };
}

// Inventory's Angular upload validates (image type, 5 MB max) then converts HEIC/other formats to
// JPEG, matching its onFileChange(). This conversion pipeline is specific to Inventory, not DEMARC.
export async function prepareUploadFile(rawFile: File): Promise<PreparedUploadFile> {
  const file = ensureKnownFileType(rawFile);

  if (!isLikelyImageFile(file)) {
    return { file: null, error: "Only image files are allowed." };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return { file: null, error: "File is too large. Maximum allowed size is 5 MB." };
  }

  const uploadFile = await normalizeImageForUpload(file);
  return { file: uploadFile, error: null };
}
