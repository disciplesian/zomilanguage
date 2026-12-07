import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/**
 * Shrinks a photo to a sharp-enough size for reading text (longest side about
 * 1600 px) and returns it as JPEG base64, so uploads stay small and fast.
 */
export async function preparePhoto(
  uri: string,
  width?: number,
  height?: number
): Promise<{ uri: string; data: string; mimeType: string }> {
  const landscape = (width ?? 0) > (height ?? 0);
  const ctx = ImageManipulator.manipulate(uri);
  const longest = Math.max(width ?? 0, height ?? 0);
  if (longest === 0 || longest > 1600) ctx.resize(landscape ? { width: 1600 } : { height: 1600 });
  const image = await ctx.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.72, base64: true });
  return { uri: result.uri, data: result.base64 ?? '', mimeType: 'image/jpeg' };
}
