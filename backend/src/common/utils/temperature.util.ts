export function isTemperatureRangeCompatible(
  compartmentMinC: number,
  compartmentMaxC: number,
  cargoMinC: number,
  cargoMaxC: number,
): boolean {
  return compartmentMinC <= cargoMinC && compartmentMaxC >= cargoMaxC;
}

export function isTemperatureExcursion(
  observedTempC: number,
  allowedMinC: number,
  allowedMaxC: number,
  toleranceC = 0.5,
): boolean {
  return observedTempC < allowedMinC - toleranceC || observedTempC > allowedMaxC + toleranceC;
}
