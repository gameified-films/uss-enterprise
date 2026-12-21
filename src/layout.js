// Expand the deck plan, leaving heights, furniture and the turbolift at human scale.
export const span = 1.2
export const helmZ = -1.48
export const windshield = { width: 7.89, height: 2.69, y: 1.692, z: -5.19 }
// Fit the torn exterior shell under the original 5.049-unit crown.
export const shellHeight = (5.049 * (70 / 27.1) - 11.35) / 3.28
export const paneCurve = (x) => 0.49 * (x / 3.94) ** 2
export const glassZ = (x) => (paneCurve(x / span) + windshield.z) * span
export const threshold = 6.055 * span
export const bayRadius = 6.081
export const walkRadius = 5.34 * span
