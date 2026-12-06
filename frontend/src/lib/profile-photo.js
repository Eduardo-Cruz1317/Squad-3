// Foto de perfil: corta no centro em quadrado e reduz para 256×256 no navegador,
// antes de enviar (a API guarda a imagem pequena, em data URL, em users.image).

export const PHOTO_SIZE = 256;
export const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const PHOTO_MAX_BYTES = 8 * 1024 * 1024; // arquivo original escolhido

/** Recorte quadrado central de uma imagem w×h: { sx, sy, side }. Função pura (testável). */
export function centerSquare(width, height) {
  const side = Math.min(width, height);
  return { sx: Math.round((width - side) / 2), sy: Math.round((height - side) / 2), side };
}

/** Valida o arquivo escolhido. Devolve a mensagem de erro ou '' se estiver ok. */
export function photoFileError(file) {
  if (!file) return 'Escolha uma imagem.';
  if (!PHOTO_TYPES.includes(file.type)) return 'Escolha uma imagem PNG, JPG ou WEBP.';
  if (file.size > PHOTO_MAX_BYTES) return 'A imagem passa de 8 MB. Escolha uma menor.';
  return '';
}

/** Lê o arquivo, recorta e reduz. Devolve um data URL JPEG (~30 KB). */
export async function resizePhoto(file, size = PHOTO_SIZE) {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Não foi possível ler esta imagem.'));
      img.src = url;
    });
    const { sx, sy, side } = centerSquare(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff'; // PNG transparente vira fundo branco no JPEG
    context.fillRect(0, 0, size, size);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}
