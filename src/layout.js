// Expand the deck plan, leaving heights, furniture and the turbolift at human scale.
export const span = 1.2
export const helmZ = -1.48
export const paneCurve = (x) => 0.49 * (x / 3.94) ** 2
export const glassZ = (x) => (paneCurve(x / span) - 5.19) * span
export const threshold = 6.055 * span
export const bayRadius = 6.081
export const walkRadius = 5.34 * span
