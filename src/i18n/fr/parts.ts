/**
 * French for the shared jar parts and terpene pieces: custom sesh dialog,
 * smell map, terpene editor, fingerprint and its detail popup, aroma picker.
 */
const fr: Record<string, string> = {
  // Jar parts
  More: "Plus",
  "+{n} more": "+{n} de plus",

  // Custom sesh (QuickLogModal)
  "Log##noun": "Consignation",
  "Pick what you're having, how you're consuming it, and how much.":
    "Choisissez ce que vous consommez, de quelle façon et en quelle quantité.",
  "Discard this sesh?": "Abandonner cette séance?",
  "Could not log the session.": "Impossible de consigner la séance.",
  "Log it": "Consigner",
  "Log {n}×": "Consigner {n}×",
  "From##source": "Provenance",
  How: "Comment",
  "How much": "Combien",
  Source: "Source",
  "Method of consumption": "Méthode de consommation",
  "Flower stash (mix)": "Réserve de fleurs (mélange)",
  "Active flower jars": "Bocaux de fleurs actifs",
  "Concentrate stash": "Réserve de concentré",
  "Concentrate stash (mix)": "Réserve de concentré (mélange)",
  "Active concentrates": "Concentrés actifs",
  "Active vape carts": "Cartouches actives",
  "Active ingestibles": "Ingérables actifs",
  "Untagged vape cart": "Cartouche hors réserve",
  "Untagged ingestible": "Ingérable hors réserve",
  "Untagged {kind}": "{Kind} hors réserve",
  "no carts in stash": "aucune cartouche dans la réserve",
  "not from a tracked cart": "pas d'une cartouche suivie",
  "no items in stash": "aucun produit dans la réserve",
  "not from a tracked item": "pas d'un produit suivi",
  "no jars open": "aucun bocal ouvert",
  "mixed from {n} jar": "mélange de {n} bocal",
  "mixed from {n} jars": "mélange de {n} bocaux",
  "stash pool": "réserve commune",
  "in stash": "dans la réserve",
  "{amount} left": "reste {amount}",
  Hits: "Bouffées",
  Servings: "Portions",
  "Drinks / servings": "Boissons / portions",
  "Cans / bottles": "Canettes / bouteilles",
  "One fewer": "Un de moins",
  "One more": "Un de plus",
  "Exact amount": "Quantité exacte",
  "e.g. Cold-cure rosin dab, temple ball hash…": "p. ex. dab de rosin cold cure, hash temple ball…",
  "e.g. Half gummy before dinner, 0.05 mL RSO…": "p. ex. demi-jujube avant le souper, 0,05 mL de RSO…",
  "e.g. Two quick puffs on walk…": "p. ex. deux petites bouffées en marchant…",
  "e.g. Mixed bowl, GMO and Blue Dream": "p. ex. bol mélangé, GMO et Blue Dream",

  // Smell map editor
  "Your nose": "Votre nez",
  "Smell map": "Carte des odeurs",
  "Place where each aroma word sits relative to the twelve terpenes. Moving a word updates every nose ring right away.":
    "Placez chaque mot d'arôme par rapport aux douze terpènes. Déplacer un mot met à jour tous les anneaux du nez sur-le-champ.",
  "Reset all to defaults": "Tout rétablir par défaut",
  "At {terp}": "Sur {terp}",
  "Between {a} and {b}": "Entre {a} et {b}",
  "Off the clock": "Hors horloge",
  "off the clock": "hors horloge",
  "not on the clock": "hors horloge",
  "On the clock": "Sur l'horloge",
  "Use 30 characters or fewer.": "Utilisez 30 caractères ou moins.",
  "A family name can't contain a colon. Add sub-notes from the aroma picker.":
    "Un nom de famille ne peut pas contenir de deux-points. Ajoutez les sous-notes à partir du sélecteur d'arômes.",
  "A family name can't contain a colon.": "Un nom de famille ne peut pas contenir de deux-points.",
  "{sub} is already a sub-note under {family}.": "{sub} est déjà une sous-note de la famille {family}.",
  "{word} is already on the map.": "{word} figure déjà sur la carte.",
  "{word} already exists.": "{word} existe déjà.",
  "Enter a word.": "Entrez un mot.",
  "Couldn't add word.": "Impossible d'ajouter le mot.",
  "Couldn't rename word.": "Impossible de renommer le mot.",
  'Delete "{word}"? Existing tasting notes will keep the word, and it will leave the pickers.':
    "Supprimer « {word} »? Les notes de dégustation existantes garderont le mot, mais il disparaîtra des sélecteurs.",
  "Reset all built-in aroma words to their default slots? Your custom words will stay.":
    "Rétablir la position par défaut de tous les mots d'arôme intégrés? Vos mots personnalisés resteront.",
  "{word} at {angle} degrees. Arrow keys move 15 degrees, Delete puts off the clock.":
    "{word} à {angle} degrés. Les flèches déplacent de 15 degrés; Suppr retire de l'horloge.",
  "{word}, off the clock. Press Enter to put on the clock.":
    "{word}, hors horloge. Appuyez sur Entrée pour placer sur l'horloge.",
  "Drag a word to any of the 24 rim slots or into the tray below. Focused chips move 15° with Left/Right and leave the clock with Delete.":
    "Faites glisser un mot vers l'une des 24 positions du pourtour ou dans le plateau ci-dessous. Une pastille sélectionnée se déplace de 15° avec les flèches gauche et droite et quitte l'horloge avec Suppr.",
  "No terpene home": "Aucun terpène associé",
  "No terpene home. Gas, diesel and funk mostly come from sulfur compounds, not terpenes.":
    "Aucun terpène associé. Les odeurs d'essence, de diesel et de funk viennent surtout de composés soufrés, pas de terpènes.",
  "Nothing off the clock right now.": "Rien hors horloge pour l'instant.",
  "Add an aroma word": "Ajouter un mot d'arôme",
  "Add an aroma word (starts off the clock)…": "Ajouter un mot d'arôme (d'abord hors horloge)…",
  "Rename {word}": "Renommer {word}",
  "Position for {word}": "Position de {word}",
  yours: "à vous",
  moved: "déplacé",

  // Fingerprint
  "{list} and {last}": "{list} et {last}",
  "No terpene data": "Aucune donnée sur les terpènes",
  "Terpene clock: {list} named as dominant, no percentages":
    "Horloge des terpènes : {list} indiqués comme dominants, sans pourcentages",
  "Terpene clock: {list}": "Horloge des terpènes : {list}",
  "{name} {pct}%": "{name} {pct} %",
  "{name} (dominant, no %)": "{name} (dominant, sans %)",
  "{summary}. You noted: {words}": "{summary}. Vous avez noté : {words}",
  "Dominant terpene: {name}": "Terpène dominant : {name}",
  "Top terpene: {name}": "Terpène principal : {name}",
  "2nd terpene: {name}": "2e terpène : {name}",
  "3rd terpene: {name}": "3e terpène : {name}",
  "avg {pct}%": "moy. {pct} %",
  "no %": "sans %",
  "Terpene fingerprint for {name}: open the breakdown": "Empreinte de terpènes de {name} : ouvrir le détail",
  "Open the terpene breakdown": "Ouvrir le détail des terpènes",

  // Fingerprint detail popup
  "Terpene fingerprint": "Empreinte de terpènes",
  "Lines up with the label": "Concorde avec l'étiquette",
  "You smell it, the label doesn't name it": "Vous le sentez, l'étiquette ne le nomme pas",
  "Removed from your smell map": "Retiré de votre carte des odeurs",
  "{label}:": "{label} :",
  "{pct}% total terpenes": "{pct} % de terpènes au total",
  "{n} listed": "{n} répertorié",
  "{n} listed##plural": "{n} répertoriés",
  '"Typical" is what people commonly report. Your notes are yours.':
    "« Typique » correspond à ce que les gens rapportent couramment. Vos notes sont les vôtres.",
  "Open in Library": "Ouvrir dans la bibliothèque",
  "No terpenes logged for this one yet. Add them from the jar's lab label with Edit details.":
    "Aucun terpène consigné pour l'instant. Ajoutez-les à partir de l'étiquette de laboratoire du bocal avec Modifier les détails.",
  "{word} ({count} of {total} buys)": "{word} ({count} achats sur {total})",
  "No aroma notes yet. Add a check-in to see your nose against the label.":
    "Aucune note d'arôme pour l'instant. Ajoutez un suivi pour comparer votre nez à l'étiquette.",
  "Average across jars: {details}": "Moyenne des bocaux : {details}",
  "From the label: {details}": "Selon l'étiquette : {details}",
  "No percentages were logged, so the spokes show which terpenes are present, not how much.":
    "Aucun pourcentage n'a été consigné : les rayons indiquent quels terpènes sont présents, pas leur quantité.",
  "Your notes on this jar": "Vos notes sur ce bocal",
  "Your notes on this strain": "Vos notes sur cette variété",
  "{n} entry · last {date}": "{n} entrée · dernière le {date}",
  "{n} entries · last {date}": "{n} entrées · dernière le {date}",
  "What does it smell and taste like?": "Qu'est-ce que ça sent et goûte?",
  "Nothing noted on this jar yet.": "Rien de noté sur ce bocal pour l'instant.",
  "Nothing noted on this strain yet.": "Rien de noté sur cette variété pour l'instant.",
  "+ Add a tasting or aroma note": "+ Ajouter une note de dégustation ou d'arôme",
  "+ Add a tasting or aroma note ({date} buy)": "+ Ajouter une note de dégustation ou d'arôme (achat du {date})",
  "{pct}% of terps": "{pct} % des terpènes",
  Typical: "Typique",
  "also in {plants}": "aussi dans : {plants}",
  "You noted": "Vous avez noté",
  "You smell": "Vous sentez",
  "{word} ({a} of {n} jars, {b} of {m} without)": "{word} ({a} sur {n} bocaux, {b} sur {m} sans)",
  "{word} ({a} of {n}, {b} of {m})": "{word} ({a} sur {n}, {b} sur {m})",
  "A less common terpene: no notes for it yet.": "Un terpène moins courant : aucune note à son sujet pour l'instant.",
  "All about these terpenes →": "Tout sur ces terpènes →",
  "Similar profiles in your library": "Profils semblables dans votre bibliothèque",
  "Nothing close yet. Log terpenes on more buys to see matches here.":
    "Rien de proche pour l'instant. Consignez les terpènes d'autres achats pour voir des correspondances ici.",
  "rated {rating}": "note de {rating}",
  "you noted {tags}": "vous avez noté {tags}",
  "{pct}% match": "{pct} % similaire",

  // Terpene editor
  "How it smells, in a phrase": "Son odeur, en quelques mots",
  "How it tends to taste": "Son goût habituel",
  "Also in": "Aussi dans",
  "Other plants that have it": "D'autres plantes qui en contiennent",
  About: "À propos",
  "Anything else worth remembering": "Tout autre détail à retenir",
  "New terpene": "Nouveau terpène",
  "Built-in terpene": "Terpène intégré",
  "Your terpene": "Votre terpène",
  "Add a terpene": "Ajouter un terpène",
  "Add terpene": "Ajouter le terpène",
  "Add notes for {name}": "Ajouter des notes pour {name}",
  "Edit {name}": "Modifier {name}",
  "Your wording replaces the app's everywhere this terpene is shown. You can put the original back at any time.":
    "Votre formulation remplace celle de l'application partout où ce terpène est affiché. Vous pouvez rétablir l'originale en tout temps.",
  "Its notes show on the Terpenes page and wherever a jar lists it.":
    "Ses notes s'affichent sur la page Terpènes et partout où un bocal le mentionne.",
  "Delete {name}?": "Supprimer {name}?",
  "Delete {name}? {n} of your strains list it. They keep it on their labels, but its notes here are gone.##one":
    "Supprimer {name}? {n} de vos variétés le mentionne. Elle le garde sur son étiquette, mais ses notes ici disparaîtront.",
  "Delete {name}? {n} of your strains list it. They keep it on their labels, but its notes here are gone.":
    "Supprimer {name}? {n} de vos variétés le mentionnent. Elles le gardent sur leurs étiquettes, mais ses notes ici disparaîtront.",
  "Card preview": "Aperçu de la fiche",
  "A clock spoke with its own colour. Its smell family decides which arc it sits in.":
    "Un rayon de l'horloge avec sa propre couleur. Sa famille d'odeurs détermine l'arc où il se trouve.",
  "A clock spoke drawn in {family}'s colour, in that family's arc.":
    "Un rayon de l'horloge tracé dans la couleur de la famille {family}, dans l'arc de cette famille.",
  "Off the clock. It keeps its own colour and is listed under {family}.":
    "Hors horloge. Il garde sa propre couleur et figure sous la famille {family}.",
  "Off the clock. It is drawn in {family}'s colour and listed under that family.":
    "Hors horloge. Il est tracé dans la couleur de la famille {family} et figure sous celle-ci.",
  "It is a clock spoke: give its spoke to another terpene first.":
    "C'est un rayon de l'horloge : donnez d'abord son rayon à un autre terpène.",
  "Reset to original": "Rétablir l'original",
  "fixed, so lab labels keep matching": "fixe, pour que les étiquettes de laboratoire continuent de correspondre",
  "as printed on your labels": "tel qu'imprimé sur vos étiquettes",
  "e.g. Sabinene": "p. ex. Sabinène",
  "{name} already exists: edit that one instead.": "{name} existe déjà : modifiez plutôt celui-là.",
  "That is a spelling of {name}: edit that one instead.": "C'est une graphie de {name} : modifiez plutôt celui-là.",
  "Smell family": "Famille d'odeurs",
  "its arc on the clock": "son arc sur l'horloge",
  "where it is listed": "où il figure",
  "Original: {value} · {undo}": "Original : {value} · {undo}",
  "put back": "rétablir",
  "none##tags": "aucune",
  "Clock spoke": "Rayon de l'horloge",
  "the clock always has twelve": "l'horloge en compte toujours douze",
  "Keeps its spoke": "Garde son rayon",
  "Give its spoke to {name}": "Donner son rayon à {name}",
  "Take {name}'s spoke": "Prendre le rayon de {name}",
  "Every fingerprint in the app is redrawn with {on} on the clock and {off} off it.":
    "Toutes les empreintes de l'application sont retracées avec {on} sur l'horloge et {off} en dehors.",
  "Aroma tags": "Étiquettes d'arôme",
  "Taste tags": "Étiquettes de goût",
  "Tags are compared with the aroma notes on your jars.":
    "Les étiquettes sont comparées aux notes d'arôme de vos bocaux.",
  "Tags are compared with your tasting notes.": "Les étiquettes sont comparées à vos notes de dégustation.",

  // Aroma / taste picker
  "Pick any family above to open its specific sub-notes (leaving sub-notes blank keeps the broad tag).":
    "Choisissez une famille ci-dessus pour ouvrir ses sous-notes précises (sans sous-note, l'étiquette générale est conservée).",
  "Click to edit {family} sub-notes": "Cliquez pour modifier les sous-notes de {family}",
  "Your nose ties this to the terpenes on this jar": "Votre nez associe cette famille aux terpènes de ce bocal",
  broad: "général",
  "+ custom…": "+ perso…",
  "Add custom note under {family}": "Ajouter une note personnalisée sous {family}",
};

export default fr;
