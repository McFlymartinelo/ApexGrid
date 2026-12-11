/**
 * Editorial history shown on a constructor sheet. Keys follow the Jolpica
 * constructor ids; `rb` covers the whole Toro Rosso → AlphaTauri → RB lineage.
 */
const CONSTRUCTOR_BIOS: Record<string, string> = {
  ferrari:
    "Présente depuis 1950, la Scuderia Ferrari est la doyenne et l'écurie la plus titrée de l'histoire. Les rouges de Maranello ont régné avec Ascari, Lauda, Schumacher — cinq couronnes consécutives de 2000 à 2004 — puis avec Räikkönen en 2007. Le dernier titre constructeurs remonte à 2008.",
  mercedes:
    "Héritière de la marque qui domina 1954-1955 avec Fangio, Mercedes revient en 2010 en rachetant Brawn GP. De 2014 à 2021, la flèche d'argent enchaîne huit titres constructeurs consécutifs, portée par Hamilton et Rosberg. Une dynastie sans équivalent dans l'ère moderne.",
  red_bull:
    "Arrivée en 2005 sur les bases de Jaguar, Red Bull Racing s'impose dès 2010 avec Sebastian Vettel : quatre doublés pilotes-constructeurs d'affilée. Après l'ère hybride, Max Verstappen relance l'écurie de Milton Keynes à partir de 2021. Un outsider devenu référence.",
  mclaren:
    "Fondée par Bruce McLaren en 1963, l'écurie de Woking a écrit certaines des plus belles pages du sport avec Senna, Prost, Häkkinen puis Hamilton. Multiple championne du monde, elle reste une référence d'ingénierie et joue régulièrement les premiers rôles.",
  williams:
    "Fondée en 1977 par Frank Williams et Patrick Head, Williams domine les années 1980-1990 avec neuf titres constructeurs. Mansell, Prost, Senna, Hill et Villeneuve y furent champions du monde. Depuis, l'écurie de Grove cherche à retrouver son lustre d'antan.",
  aston_martin:
    "L'écurie de Silverstone descend de Jordan (1991), devenue Force India puis Racing Point. Sous le nom Aston Martin depuis 2021, elle s'appuie sur un ambitieux programme technique et sur Fernando Alonso pour viser le haut de la grille.",
  alpine:
    "Alpine est l'héritière de l'écurie Renault d'Enstone, championne du monde en 2005 et 2006 avec Fernando Alonso. Rachetée par le groupe Renault, elle porte les couleurs d'Alpine depuis 2021, avec l'ambition de renouer avec les podiums et les titres.",
  rb:
    "Née Minardi en 1985, l'écurie italienne devient Toro Rosso en 2006, AlphaTauri en 2020, RB en 2024 puis Racing Bulls. Elle a offert à Sebastian Vettel (Monza 2008) et Pierre Gasly (Monza 2020) leurs premières victoires. Un laboratoire de talents pour Red Bull.",
  sauber:
    "Fondée en 1993 par Peter Sauber, l'écurie suisse a grandi avec Mercedes puis BMW, signant la victoire de Robert Kubica à Montréal en 2008. Portée par Alfa Romeo de 2019 à 2023, elle passe sous pavillon Audi en 2026.",
  audi:
    "Audi reprend l'écurie Sauber en 2026 pour sa première saison en Formule 1 en tant que constructeur. La marque aux anneaux engage un moteur maison et ambitionne de rejoindre rapidement le sommet de la grille.",
  haas:
    "Fondée en 2016 par Gene Haas, l'écurie américaine s'appuie sur un partenariat technique avec Ferrari. Sa meilleure saison reste 2018 (5e au championnat constructeurs). Elle a depuis connu des hauts et des bas, sans jamais quitter le plateau.",
  cadillac:
    "Cadillac arrive en 2026 comme onzième écurie, la première nouvelle équipe depuis Haas en 2016. Soutenue par General Motors, elle incarne l'ambition américaine de s'installer durablement en Formule 1.",
};

const CONSTRUCTOR_BIO_ALIASES: Record<string, string> = {
  racing_bulls: "rb",
  toro_rosso: "rb",
  alphatauri: "rb",
  kick_sauber: "sauber",
};

export function constructorBio(
  constructorId: string | null | undefined,
): string | null {
  if (!constructorId) return null;
  const key = CONSTRUCTOR_BIO_ALIASES[constructorId] ?? constructorId;
  return CONSTRUCTOR_BIOS[key] ?? null;
}
