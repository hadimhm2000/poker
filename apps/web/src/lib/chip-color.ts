/** Which of the six chip colours a player has: the same everywhere (screen, result card, reports). */
export function chipIndex(id: string): number {
  let n = 0;
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return n % 6;
}
