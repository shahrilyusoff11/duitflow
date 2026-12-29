// iOS matches the portrait launch image using CSS pixels and screen scale.
export const startupImages = [
  [320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3],
  [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 2],
  [414, 896, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3],
  [768, 1024, 2], [820, 1180, 2], [1024, 1366, 2],
].map(([width, height, scale]) => ({
  width: width * scale, height: height * scale, scale,
  url: `/launch/${width * scale}x${height * scale}.png`,
  media: `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${scale}) and (orientation: portrait)`,
}));
