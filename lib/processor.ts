import { Skia, AlphaType, ColorType } from "@shopify/react-native-skia";
import { File, Paths } from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import { LUT3D, applyLUT } from "./lut-parser";

const NOISE_INTENSITY = 0.15;

function addFilmGrain(
  pixels: Uint8Array,
  width: number,
  height: number,
  intensity: number,
): void {
  for (let i = 0; i < pixels.length; i += 4) {
    const noise = (Math.random() - 0.5) * 2 * intensity * 255;
    pixels[i] = Math.max(0, Math.min(255, pixels[i] + noise));
    pixels[i + 1] = Math.max(0, Math.min(255, pixels[i + 1] + noise));
    pixels[i + 2] = Math.max(0, Math.min(255, pixels[i + 2] + noise));
  }
}

function applyLUTToPixels(pixels: Uint8Array, lut: LUT3D): void {
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i] / 255;
    const g = pixels[i + 1] / 255;
    const b = pixels[i + 2] / 255;

    const [newR, newG, newB] = applyLUT(lut, r, g, b);

    pixels[i] = Math.max(0, Math.min(255, Math.round(newR * 255)));
    pixels[i + 1] = Math.max(0, Math.min(255, Math.round(newG * 255)));
    pixels[i + 2] = Math.max(0, Math.min(255, Math.round(newB * 255)));
  }
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function processImage(
  imageUri: string,
  lut: LUT3D | null,
): Promise<string> {
  // Read image data
  const inputFile = new File(imageUri);
  const imageBuffer = await inputFile.arrayBuffer();
  const imageBytes = new Uint8Array(imageBuffer);
  const imageData = uint8ArrayToBase64(imageBytes);

  // Decode image using Skia
  const skData = Skia.Data.fromBase64(imageData);
  const image = Skia.Image.MakeImageFromEncoded(skData);

  if (!image) {
    throw new Error("Failed to decode image");
  }

  const width = image.width();
  const height = image.height();

  // Get pixel data
  const pixelData = image.readPixels(0, 0, {
    width,
    height,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });

  if (!pixelData) {
    throw new Error("Failed to read pixels");
  }

  const pixels = new Uint8Array(pixelData);

  // Apply LUT if provided
  if (lut) {
    applyLUTToPixels(pixels, lut);
  }

  // Apply film grain
  addFilmGrain(pixels, width, height, NOISE_INTENSITY);

  // Create new image from processed pixels
  const processedData = Skia.Data.fromBytes(pixels);
  const processedImage = Skia.Image.MakeImage(
    {
      width,
      height,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Unpremul,
    },
    processedData,
    width * 4,
  );

  if (!processedImage) {
    throw new Error("Failed to create processed image");
  }

  // Encode as JPEG
  const encoded = processedImage.encodeToBase64();

  // Save to temp file
  const tempFile = new File(Paths.cache, `processed_${Date.now()}.jpg`);
  const jpegBytes = base64ToUint8Array(encoded);
  tempFile.write(jpegBytes);

  // Save to media library
  const asset = await MediaLibrary.createAssetAsync(tempFile.uri);

  // Clean up temp file
  tempFile.delete();

  return asset.uri;
}
