/**
 * Strict cold-chain temperature containment check:
 * A truck compartment can safely carry cargo ONLY if the compartment's
 * certified operating range fully encompasses the cargo's permitted range.
 *
 * Example:
 * - Cargo requires [2, 8]°C, compartment operates [0, 8]°C  => COMPATIBLE
 * - Cargo requires [2, 8]°C, compartment operates [-25, -18]°C => INCOMPATIBLE
 * - Cargo requires [-20, -18]°C, compartment operates [-22, -16]°C => COMPATIBLE
 */
export function isTemperatureRangeCompatible(
  compartmentMinC: number,
  compartmentMaxC: number,
  cargoMinC: number,
  cargoMaxC: number,
): boolean {
  return compartmentMinC <= cargoMinC && compartmentMaxC >= cargoMaxC;
}

/**
 * Checks whether an observed live sensor temperature breaches the cargo safe range.
 */
export function isTemperatureExcursion(
  observedTempC: number,
  allowedMinC: number,
  allowedMaxC: number,
  toleranceC = 0.5,
): boolean {
  return observedTempC < allowedMinC - toleranceC || observedTempC > allowedMaxC + toleranceC;
}
