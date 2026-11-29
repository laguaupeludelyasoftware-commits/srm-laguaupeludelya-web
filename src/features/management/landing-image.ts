const maxBytes = 256 * 1024;

/** Rasteriza una imagen estática y la vuelve a codificar sin los metadatos del original. */
export async function convertLandingImage(file: File): Promise<string> {
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Elige una imagen JPG, PNG o WebP de hasta 12 MB.');
  }
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const content = String.fromCharCode(...header);
  const type = content.startsWith('\x89PNG\r\n\x1a\n')
    ? 'image/png'
    : header[0] === 255 && header[1] === 216 && header[2] === 255
      ? 'image/jpeg'
      : content.startsWith('RIFF') && content.slice(8) === 'WEBP'
        ? 'image/webp'
        : null;
  if (!type) throw new Error('El archivo no es una imagen JPG, PNG o WebP válida.');
  const url = URL.createObjectURL(file.slice(0, file.size, type));
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error('No se pudo abrir la imagen.');
    });
    if (image.naturalWidth * image.naturalHeight > 25_000_000) {
      throw new Error('La imagen supera los 25 megapíxeles.');
    }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo preparar la imagen.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    let encode: ((quality: number) => Promise<ArrayBuffer>) | undefined;
    for (const quality of [0.86, 0.72, 0.58, 0.44, 0.3]) {
      let result: ArrayBuffer;
      if (encode) {
        result = await encode(quality);
      } else {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/webp', quality),
        );
        if (blob?.type === 'image/webp') {
          result = await blob.arrayBuffer();
        } else {
          const { default: encodeWebp } = await import('@jsquash/webp/encode.js');
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
          encode = (level) => encodeWebp(pixels, { quality: level * 100 });
          result = await encode(quality);
        }
      }
      if (result.byteLength <= maxBytes) {
        const bytes = new Uint8Array(result);
        let binary = '';
        for (let offset = 0; offset < bytes.length; offset += 8192) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
        }
        return btoa(binary);
      }
    }
    throw new Error('No se pudo reducir la imagen a 256 KB. Prueba con una imagen más pequeña.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
