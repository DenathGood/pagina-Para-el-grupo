export const maxEvidenceSize = 5 * 1024 * 1024;
const maxEvidenceSourceSize = 40 * 1024 * 1024;
const maxEvidenceDimension = 1920;
const allowedEvidenceTypes = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp']
]);

function loadEvidenceImage(file) {
  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  return new Promise((resolve, reject) => {
    image.onload = () => resolve({
      image,
      release: () => URL.revokeObjectURL(objectUrl)
    });
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('El teléfono no pudo abrir esta imagen. Guarda o comparte la foto como JPG y vuelve a elegirla.'));
    };
    image.src = objectUrl;
  });
}

function canvasToJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('No se pudo preparar la foto. Prueba con otra imagen.'));
        return;
      }
      resolve(blob);
    }, 'image/jpeg', quality);
  });
}

export async function prepareEvidence(file, { forceJpeg = false } = {}) {
  if (!file || file.size === 0) {
    throw new Error('El archivo está vacío. Elige otra foto.');
  }
  if (file.size > maxEvidenceSourceSize) {
    throw new Error('La foto original supera 40 MB. Elige una foto más pequeña.');
  }

  const extension = allowedEvidenceTypes.get((file.type || '').toLowerCase());
  if (!forceJpeg && extension && file.size <= maxEvidenceSize) {
    return { file, extension, contentType: file.type };
  }

  const { image, release } = await loadEvidenceImage(file);
  try {
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error('No se pudo leer la foto. Guarda o comparte la imagen como JPG y vuelve a elegirla.');
    }
    const scale = Math.min(
      1,
      maxEvidenceDimension / image.naturalWidth,
      maxEvidenceDimension / image.naturalHeight
    );
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context || typeof canvas.toBlob !== 'function') {
      throw new Error('Este navegador no puede optimizar la foto. Prueba con Chrome actualizado.');
    }

    for (const reduction of [1, 0.85, 0.7, 0.55]) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale * reduction));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale * reduction));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.82, 0.72, 0.62]) {
        const compressedFile = await canvasToJpeg(canvas, quality);
        if (compressedFile.size <= maxEvidenceSize) {
          return {
            file: compressedFile,
            extension: 'jpg',
            contentType: 'image/jpeg'
          };
        }
      }
    }
    throw new Error('No se pudo reducir la foto a 5 MB. Elige una imagen más pequeña.');
  } finally {
    release();
  }
}

export function createEvidenceId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
