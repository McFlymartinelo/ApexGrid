/**
 * Editorial history shown on a driver sheet. Keys are canonical Jolpica
 * `driverId`s (e.g. `max_verstappen`).
 */
const DRIVER_BIOS: Record<string, string> = {
  max_verstappen:
    "Révélé à 17 ans chez Toro Rosso, Max Verstappen est devenu en 2021 le premier champion du monde néerlandais, puis a enchaîné les titres avec Red Bull. Sa saison 2023 (19 victoires) reste un record. Agressif, complet et d'une régularité rare, il est la référence de sa génération.",
  antonelli:
    "Formé par le programme junior de Mercedes, Andrea Kimi Antonelli a sauté la F2 pour succéder à Lewis Hamilton en 2025. L'Italien a justifié la confiance de Brackley en signant des victoires dès sa première saison, avant de décrocher le titre mondial. Le début d'une nouvelle ère pour les Flèches d'argent.",
  russell:
    "Champion de F2 en 2018, George Russell a impressionné chez Williams avant de rejoindre Mercedes en 2022. Vainqueur de Grands Prix et régulier aux avant-postes, il incarne la relève britannique aux côtés de Hamilton puis d'Antonelli.",
  norris:
    "Détecté par McLaren dès le karting, Lando Norris a attendu 2024 pour signer ses premières victoires en F1. Drôle et rapide, il est devenu le leader de Woking et l'un des candidats au titre les plus constants du plateau.",
  hamilton:
    "Sept fois champion du monde et recordman absolu des victoires (104), Lewis Hamilton a dominé l'ère hybride avec Mercedes avant de rejoindre Ferrari en 2025. Au-delà des chiffres, il reste l'un des plus grands ambassadeurs de la Formule 1.",
  leclerc:
    "Champion de GP3 et de F2, Charles Leclerc a rejoint Ferrari dès 2019 après une saison remarquée chez Sauber. Poleman prolifique et vainqueur de Grands Prix, le Monégasque porte les espoirs de Maranello saison après saison.",
  piastri:
    "Champion de F3 puis de F2, Oscar Piastri a débarqué chez McLaren en 2023 après une année de réserve. Vainqueur dès sa deuxième saison, l'Australien s'impose comme l'un des talents les plus complets de sa génération.",
  hadjar:
    "Passé par le programme Red Bull, Isack Hadjar s'est illustré en F2 avant de débuter en F1 chez Racing Bulls. Promu chez Red Bull Racing, le Français s'impose comme une des révélations du plateau.",
  lawson:
    "Formé par Red Bull, Liam Lawson a multiplié les piges convaincantes avant de décrocher un volant titulaire chez Racing Bulls. Le Néo-Zélandais a aussi goûté à la pression du baquet Red Bull en 2025.",
  gasly:
    "Champion de GP2 en 2016, Pierre Gasly a connu un passage difficile chez Red Bull avant de rebondir chez Toro Rosso puis AlphaTauri. Sa victoire à Monza en 2020 reste l'un des moments forts de sa carrière. Il défend désormais les couleurs d'Alpine.",
  arvid_lindblad:
    "Pur produit de la filière Red Bull, Arvid Lindblad a impressionné en F3 par sa précocité et sa vitesse. Sa promotion en Formule 1 avec Racing Bulls en 2026 fait de lui l'un des rookies les plus attendus.",
  colapinto:
    "Révélé chez Williams en 2024, Franco Colapinto a marqué les esprits par son adaptation immédiate et son sens du combat. L'Argentin poursuit sa carrière chez Alpine, où il défend les couleurs d'une écurie en reconstruction.",
  bearman:
    "Membre de la Ferrari Driver Academy, Oliver Bearman a fait sensation en remplaçant Carlos Sainz au pied levé à Djeddah en 2024, marquant des points pour ses débuts. Le Britannique est depuis installé chez Haas.",
  bortoleto:
    "Champion de F3 puis de F2, Gabriel Bortoleto a rejoint Sauber puis Audi avec l'étiquette de grand espoir brésilien. Sa maturité et sa régularité en font un pilier du projet Audi.",
  hulkenberg:
    "Vétéran du plateau et vainqueur des 24 Heures du Mans 2015, Nico Hülkenberg a longtemps collectionné les places d'honneur sans podium. Sa ténacité a finalement été récompensée, et il accompagne aujourd'hui le projet Audi.",
  sainz:
    "Fils du rallyman Carlos Sainz Sr., l'Espagnol a piloté pour Toro Rosso, Renault, McLaren puis Ferrari, où il a signé plusieurs victoires. Réputé pour son intelligence de course, il mène désormais Williams.",
  ocon:
    "Vainqueur du GP de Hongrie 2021 avec Alpine, Esteban Ocon est un compétiteur acharné, formé par Mercedes. Après un passage chez Haas, il continue de défendre ses chances au milieu du peloton.",
  alonso:
    "Double champion du monde 2005-2006 avec Renault, Fernando Alonso a tout gagné : 32 victoires, deux titres, Le Mans et l'endurance. À plus de 40 ans, l'Espagnol reste un adversaire redoutable chez Aston Martin.",
  albon:
    "Formé chez Red Bull, Alexander Albon a connu un passage difficile dans l'écurie mère avant de se reconstruire chez Williams. Solide et rapide, le Thaïlandais est devenu le leader de Grove.",
  tsunoda:
    "Révélé par la filière Honda puis Red Bull, Yuki Tsunoda défend les couleurs de Racing Bulls depuis 2021. Sa vitesse brute et son caractère bien trempé en font un pilier de l'écurie italienne.",
  ryo_hirakawa:
    "Champion du monde d'endurance avec Toyota, Ryo Hirakawa a rejoint la Formule 1 comme pilote de réserve avant de disputer des courses avec Haas. Le Japonais apporte son expérience du très haut niveau.",
  stroll:
    "Fils de Lawrence Stroll, Lance Stroll a signé un podium à Bakou dès sa saison rookie en 2017. Pilote rapide sur son jour, il évolue chez Aston Martin où il contribue au développement de l'équipe.",
  bottas:
    "Vainqueur de dix Grands Prix avec Mercedes, Valtteri Bottas a été le coéquipier de Hamilton durant cinq saisons. Après un passage chez Alfa Romeo, le Finlandais rejoint Cadillac pour le nouveau projet américain.",
  perez:
    "Vainqueur de six Grands Prix, Sergio Pérez a été le coéquipier de Verstappen chez Red Bull et un spécialiste des circuits urbains. Le Mexicain apporte son expérience à Cadillac pour ses débuts en 2026.",
  rafael_camara:
    "Jeune pilote brésilien issu des formules de promotion, Rafael Camara s'est illustré avant de rejoindre Haas. Il incarne l'avenir du Brésil en Formule 1.",
};

export function driverBio(
  driverExternalId: string | null | undefined,
): string | null {
  if (!driverExternalId) return null;
  return DRIVER_BIOS[driverExternalId] ?? null;
}
