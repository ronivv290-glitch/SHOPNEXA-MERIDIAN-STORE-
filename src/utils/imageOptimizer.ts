export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0 || !Number.isFinite(bytes)) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

const OPTIMIZABLE_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const MAX_IMAGE_DIMENSION = 1600;
const MIN_COMPRESS_THRESHOLD_BYTES = 280 * 1024;

/**
 * Client-side lossless-feel smart compression before uploading to server:
 * - Preserves GIFs, tiny icons (< 280KB), and non-raster files untouched.
 * - Scales oversized phone/DSLR photos (> 1600px) down to 1600px max side.
 * - Encodes as crisp WebP (0.85 quality) with JPEG fallback, and only replaces the
 *   original file when the compressed file is strictly smaller.
 */
export async function optimizeProductImage(file: File): Promise<File> {
  const mime = (file.type || '').toLowerCase();
  if (!OPTIMIZABLE_IMAGE_MIMES.has(mime)) {
    return file;
  }
  if (file.size <= MIN_COMPRESS_THRESHOLD_BYTES) {
    return file;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
    return file;
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      return file;
    }

    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return file;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const toBlobAsync = (type: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

    let blob = await toBlobAsync('image/webp', 0.85);
    let outExt = 'webp';
    let outMime = 'image/webp';

    if (!blob || blob.size >= file.size) {
      const jpegBlob = await toBlobAsync('image/jpeg', 0.86);
      if (jpegBlob && (!blob || jpegBlob.size < blob.size)) {
        blob = jpegBlob;
        outExt = 'jpg';
        outMime = 'image/jpeg';
      }
    }

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'product-image';
    return new File([blob], `${baseName}.${outExt}`, {
      type: outMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
