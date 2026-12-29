// A ruled surface between pairs of Bézier curves. Closely spaced strands
// become the darker folds where the fabric turns back on itself.
export function ribbon() {
  const paths = []
  function weave(start, end, opacity, count = 92) {
    for (let i = 0; i <= count; i++) {
      const t = i / count
      const pts = start.map((a, j) => (a + (end[j] - a) * t).toFixed(1))
      const alpha = opacity * (0.32 + 0.68 * Math.pow(Math.sin(Math.PI * t), 0.65))
      paths.push(`<path d="M${pts.slice(0, 2)}C${pts.slice(2)}" opacity="${alpha.toFixed(3)}"/>`)
    }
  }
  weave([-60, 36, 172, 43, 183, 346, 525, 228], [-60, 272, 202, 168, 165, 196, 505, 318], 0.48)
  weave([-40, 99, 191, 23, 156, 332, 535, 273], [-40, 228, 157, 244, 235, 100, 545, 324], 0.29, 60)
  weave([-30, 174, 127, 364, 266, 83, 498, 302], [-30, 195, 168, 406, 220, 53, 518, 293], 0.17, 24)
  weave([890, 318, 1180, 197, 1240, 273, 1500, 32], [910, 228, 1210, 411, 1182, -5, 1500, 162], 0.51)
  weave([888, 256, 1120, 317, 1255, 96, 1490, 188], [955, 293, 1257, 344, 1224, 36, 1490, 62], 0.27, 55)
  weave([930, 292, 1140, 248, 1266, 353, 1460, 108], [940, 299, 1134, 186, 1220, 420, 1460, 122], 0.21, 30)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 400" preserveAspectRatio="none" fill="none" stroke="url(#color)" stroke-width="1">
    <linearGradient id="color" gradientUnits="userSpaceOnUse" x1="0" x2="1440">
      <stop stop-color="#9476ff"/><stop offset=".1" stop-color="#7547fc"/><stop offset=".21" stop-color="#ab91ff"/>
      <stop offset=".34" stop-color="#c697ff" stop-opacity="0"/><stop offset=".655" stop-color="#c697ff" stop-opacity="0"/>
      <stop offset=".81" stop-color="#957fff"/><stop offset=".924" stop-color="#7544fd"/><stop offset="1" stop-color="#a76eff"/>
    </linearGradient>${paths.join('')}</svg>`
}
