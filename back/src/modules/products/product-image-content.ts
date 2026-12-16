import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';

export const maxProductImageBytes = 5 * 1024 * 1024;

function formatOf(buffer: Buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))
    return 'jpeg';
  if (
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return 'png';
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'webp';
  return null;
}

export async function encodeProductImage(input?: Buffer) {
  const invalid = () =>
    new BadRequestException(
      'Selecciona una imagen JPEG, PNG o WebP estática y válida.',
    );
  if (!input?.length)
    throw new BadRequestException('Selecciona un archivo de imagen.');
  if (input.length > maxProductImageBytes)
    throw new BadRequestException('La imagen supera el máximo de 5 MiB.');
  const format = formatOf(input);
  if (!format) throw invalid();
  try {
    const source = sharp(input, {
      limitInputPixels: 16_000_000,
      failOn: 'warning',
    });
    const metadata = await source.metadata();
    if (metadata.format !== format || (metadata.pages ?? 1) > 1)
      throw invalid();
    const { data: content, info } = await source
      .autoOrient()
      .resize({
        width: 2048,
        height: 2048,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 88 })
      .toBuffer({ resolveWithObject: true });
    const preview = await sharp(content)
      .resize({
        width: 240,
        height: 240,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer();
    if (content.length > maxProductImageBytes || preview.length > 262_144)
      throw new BadRequestException(
        'La imagen procesada supera el tamaño permitido.',
      );
    return { content, preview, width: info.width, height: info.height };
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    throw invalid();
  }
}
