export const MAX_PARTY_SIZE = 5;
export const MIN_PARTY_SIZE = 2;
/** Bonus de XP por cada miembro extra en la party (+10 %, hasta +40 % con 5). */
export const PARTY_XP_BONUS_PER_MEMBER = 0.1;

/** Multiplicador de XP del personaje y sus criaturas según el tamaño de la party. */
export function partyXpMultiplier(partySize: number): number {
  const size = Math.max(1, Math.min(MAX_PARTY_SIZE, Math.floor(partySize || 1)));
  return 1 + PARTY_XP_BONUS_PER_MEMBER * (size - 1);
}

/** Porcentaje legible del bonus de party (0, 10, 20…). */
export function partyXpBonusPercent(partySize: number): number {
  return Math.round((partyXpMultiplier(partySize) - 1) * 100);
}
