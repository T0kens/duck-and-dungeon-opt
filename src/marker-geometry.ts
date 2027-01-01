/** Normalize the unscaled token aspect ratio for the attached marker image. */
export function markerGeometry(width: number, height: number, scale = {x: 1, y: 1}) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  if (!Number.isFinite(scale.x) || !Number.isFinite(scale.y) || scale.x === 0 || scale.y === 0) return null;
  const maxDimension = Math.max(width, height);
  return {
    scale: { x: width / maxDimension * Math.abs(scale.x), y: height / maxDimension * Math.abs(scale.y) },
    imageDpi: 1000 / maxDimension
  };
}
