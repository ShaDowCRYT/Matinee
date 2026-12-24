// Pure contrast math for token tests (WCAG 2.x relative luminance).
export function hexToRgb(hex: string): { r: number; g: number; b: number; a: number } {
  const raw = hex.replace("#", "");
  const expanded = raw.length === 8 ? raw : `${raw}ff`;
  const value = Number.parseInt(expanded, 16);
  return {
    r: (value >> 24) & 255,
    g: (value >> 16) & 255,
    b: (value >> 8) & 255,
    a: (value & 255) / 255,
  };
}

function toLinear(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(foreground: string, background: string): number {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function formatRatio(ratio: number): string {
  return `${ratio.toFixed(2)}:1`;
}
