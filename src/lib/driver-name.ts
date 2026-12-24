const PARTICLES = new Set(["de", "van", "von", "der", "den", "di", "da", "del"]);

/** Family name with its particles: "Nyck de Vries" gives "de Vries". */
export function driverLastName(fullName: string): string {
  const words = fullName.trim().split(/\s+/);
  let start = words.length - 1;
  while (start > 1 && PARTICLES.has(words[start - 1]!.toLowerCase())) {
    start -= 1;
  }
  return words.slice(start).join(" ");
}
