// Phone photos are several megabytes; the server accepts card images up to 400 KB.

const readAsDataUrl = (file: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error('The file could not be read.'));
  reader.readAsDataURL(file);
});

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('Choose a PNG or JPEG image.'));
  img.src = src;
});

/** Base64 length to bytes. */
const bytesOf = (dataUrl: string) => Math.ceil(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);

/** Shrink an image to a JPEG data URL under `maxBytes`, keeping it readable. */
export async function shrinkImage(file: File, maxBytes = 400_000, maxSide = 1600): Promise<string> {
  if (!['image/png', 'image/jpeg'].includes(file.type)) throw new Error('Choose a PNG or JPEG image.');
  const original = await readAsDataUrl(file);
  if (file.size <= maxBytes) return original;
  const img = await loadImage(original);
  let side = maxSide;
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff'; // transparent PNG areas would turn black in a JPEG
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.55]) {
      const out = canvas.toDataURL('image/jpeg', quality);
      if (bytesOf(out) <= maxBytes) return out;
    }
    side = Math.round(side * 0.75);
  }
  throw new Error('This image is too large. Try a smaller photo.');
}
