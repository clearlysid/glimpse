export interface LUT3D {
  title: string;
  size: number;
  data: Float32Array; // RGB values flattened: [r,g,b, r,g,b, ...]
}

export function parseCubeFile(content: string): LUT3D {
  const lines = content.split("\n");
  let title = "Untitled";
  let size = 0;
  const values: number[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    if (trimmed.startsWith("TITLE")) {
      title = trimmed.replace(/^TITLE\s*"?/, "").replace(/"$/, "");
    } else if (trimmed.startsWith("LUT_3D_SIZE")) {
      size = parseInt(trimmed.split(/\s+/)[1], 10);
    } else if (trimmed.startsWith("DOMAIN_MIN") || trimmed.startsWith("DOMAIN_MAX")) {
      continue; // skip domain lines
    } else {
      const parts = trimmed.split(/\s+/);
      if (parts.length >= 3) {
        values.push(
          parseFloat(parts[0]),
          parseFloat(parts[1]),
          parseFloat(parts[2])
        );
      }
    }
  }

  return {
    title,
    size,
    data: new Float32Array(values),
  };
}

// Trilinear interpolation for LUT lookup
export function applyLUT(lut: LUT3D, r: number, g: number, b: number): [number, number, number] {
  const size = lut.size;
  const maxIdx = size - 1;

  // Scale input to LUT indices
  const rIdx = r * maxIdx;
  const gIdx = g * maxIdx;
  const bIdx = b * maxIdx;

  // Get integer and fractional parts
  const r0 = Math.floor(rIdx);
  const g0 = Math.floor(gIdx);
  const b0 = Math.floor(bIdx);
  const r1 = Math.min(r0 + 1, maxIdx);
  const g1 = Math.min(g0 + 1, maxIdx);
  const b1 = Math.min(b0 + 1, maxIdx);

  const rFrac = rIdx - r0;
  const gFrac = gIdx - g0;
  const bFrac = bIdx - b0;

  const getColor = (ri: number, gi: number, bi: number): [number, number, number] => {
    const idx = (bi * size * size + gi * size + ri) * 3;
    return [lut.data[idx], lut.data[idx + 1], lut.data[idx + 2]];
  };

  // Trilinear interpolation
  const c000 = getColor(r0, g0, b0);
  const c100 = getColor(r1, g0, b0);
  const c010 = getColor(r0, g1, b0);
  const c110 = getColor(r1, g1, b0);
  const c001 = getColor(r0, g0, b1);
  const c101 = getColor(r1, g0, b1);
  const c011 = getColor(r0, g1, b1);
  const c111 = getColor(r1, g1, b1);

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  const result: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const c00 = lerp(c000[i], c100[i], rFrac);
    const c01 = lerp(c001[i], c101[i], rFrac);
    const c10 = lerp(c010[i], c110[i], rFrac);
    const c11 = lerp(c011[i], c111[i], rFrac);
    const c0 = lerp(c00, c10, gFrac);
    const c1 = lerp(c01, c11, gFrac);
    result[i] = lerp(c0, c1, bFrac);
  }

  return result;
}
