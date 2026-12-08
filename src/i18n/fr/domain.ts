/**
 * French for the built-in domain words: terpenes, smell families and sub-notes,
 * effect and condition tags, kinds, methods, presets, and the reference notes.
 * The data itself stays English (it is stored and compared); these are looked
 * up by the English value wherever it is shown.
 */
const fr: Record<string, string> = {
  // Terpene names (Bisabolol, Guaiol and Eucalyptol are the same in French)
  Myrcene: "Myrcène",
  Caryophyllene: "Caryophyllène",
  Limonene: "Limonène",
  Terpinolene: "Terpinolène",
  Pinene: "Pinène",
  Humulene: "Humulène",
  Linalool: "Linalol",
  Ocimene: "Ocimène",
  Nerolidol: "Nérolidol",
  Valencene: "Valencène",
  Farnesene: "Farnésène",
  Camphene: "Camphène",
  Geraniol: "Géraniol",
  Terpineol: "Terpinéol",
  Carene: "Carène",
  Cedrene: "Cédrène",
  Phellandrene: "Phellandrène",

  // Terpene families (arcs of the clock)
  "Citrus & fruit": "Agrumes et fruits",
  "Fresh & pine": "Frais et pin",
  "Earthy & spicy": "Terreux et épicé",
  "{n} o'clock": "{n} h",

  // Terpene reference notes: aroma, taste, also in, about
  "Earthy and musky, with ripe mango and a hint of clove":
    "Terreux et musqué, avec de la mangue mûre et une pointe de clou de girofle",
  "Herbal, slightly sweet, mango-like": "Herbacé, légèrement sucré, rappelant la mangue",
  "Mango, hops, thyme, lemongrass": "Mangue, houblon, thym, citronnelle",
  "The most common terpene in cannabis and usually the one at the top of the label. Often linked with heavier, couch-leaning highs.":
    "Le terpène le plus courant du cannabis, souvent le premier sur l'étiquette. On l'associe à des effets plus lourds, qui clouent au divan.",

  "Black pepper and clove, warm and woody": "Poivre noir et clou de girofle, chaud et boisé",
  "Pepper bite on the exhale, warm spice": "Piquant poivré à l'expiration, épices chaudes",
  "Black pepper, cloves, cinnamon, hops": "Poivre noir, clou de girofle, cannelle, houblon",
  "The peppery bite in gassy and OG strains. Often reported as calming and body-centred.":
    "Le piquant poivré des variétés OG et à odeur de carburant. Souvent décrit comme apaisant et centré sur le corps.",

  "Lemon and orange peel, bright and clean": "Écorce de citron et d'orange, vif et net",
  "Citrus rind, sweet-sour, candy-like": "Zeste d'agrumes, aigre-doux, façon bonbon",
  "Citrus rinds, juniper": "Écorces d'agrumes, genévrier",
  "Common in dessert and citrus strains. Often described as uplifting and mood-brightening.":
    "Courant dans les variétés dessert et aux agrumes. Souvent décrit comme stimulant et bon pour l'humeur.",

  "Fresh and piney, with floral, herbal and citrus all at once":
    "Frais et résineux, à la fois floral, herbacé et citronné",
  "Fresh, herbal, slightly sweet": "Frais, herbacé, légèrement sucré",
  "Lilac, apples, nutmeg, tea tree": "Lilas, pomme, muscade, arbre à thé",
  "Rarely the top terpene, but the signature of Jack Herer, Durban and Haze lines. Often called energetic.":
    "Rarement le terpène dominant, mais c'est la signature des lignées Jack Herer, Durban et Haze. Souvent qualifié d'énergisant.",

  "Fresh pine needles and resin": "Aiguilles de pin fraîches et résine",
  "Pine, sharp, a little herbal": "Pin, vif, un peu herbacé",
  "Pine needles, rosemary, basil": "Aiguilles de pin, romarin, basilic",
  "Alpha- and beta-pinene are counted together here. Often linked with a clearer, alert head.":
    "L'alpha-pinène et le bêta-pinène sont comptés ensemble ici. Souvent associé à un esprit plus clair et alerte.",

  "Hoppy, woody and herbal, like a dry beer": "Houblonné, boisé et herbacé, comme une bière sèche",
  "Dry, hoppy, earthy": "Sec, houblonné, terreux",
  "Hops, sage, ginseng": "Houblon, sauge, ginseng",
  "Usually travels with caryophyllene. Gives beer-like, dry, earthy notes.":
    "Accompagne habituellement le caryophyllène. Donne des notes sèches et terreuses qui rappellent la bière.",

  "Lavender: sweet floral with a little spice": "Lavande : floral sucré, légèrement épicé",
  "Perfumed, sweet, soft": "Parfumé, sucré, doux",
  "Lavender, coriander seed, basil, birch": "Lavande, graines de coriandre, basilic, bouleau",
  "Found in purple and floral strains. Often reported as soothing and relaxing.":
    "Présent dans les variétés mauves et florales. Souvent décrit comme apaisant et relaxant.",

  "Sweet and herbal, with citrus and a woody edge": "Sucré et herbacé, avec des agrumes et une touche boisée",
  "Sweet, tropical, a little green": "Sucré, tropical, un peu vert",
  "Mint, parsley, basil, orchids": "Menthe, persil, basilic, orchidées",
  "Shows up in sweet, fruity sativas. Often described as light and uplifting.":
    "Se retrouve dans les sativas sucrées et fruitées. Souvent décrit comme léger et stimulant.",

  "Soft chamomile floral, lightly sweet": "Floral doux de camomille, légèrement sucré",
  "Soft, honeyed": "Doux, miellé",
  "German chamomile, candeia tree": "Camomille allemande, arbre candeia",
  "A gentle, sweet note in smaller amounts. Common in skin-care for its mild scent.":
    "Une note douce et sucrée, en petite quantité. Courant dans les soins de la peau pour son parfum discret.",

  "Woody and floral, like fresh bark with a little fruit":
    "Boisé et floral, comme de l'écorce fraîche avec un peu de fruit",
  "Bark and flowers, soft": "Écorce et fleurs, doux",
  "Jasmine, neroli, ginger, tea tree": "Jasmin, néroli, gingembre, arbre à thé",
  "A minor terpene that adds a soft bark-and-flowers note. Often linked with sedating strains.":
    "Un terpène mineur qui ajoute une note douce d'écorce et de fleurs. Souvent associé aux variétés sédatives.",

  "Sweet orange and grapefruit, a little woody": "Orange douce et pamplemousse, un peu boisé",
  "Juicy citrus": "Agrumes juteux",
  "Valencia oranges, grapefruit": "Oranges de Valence, pamplemousse",
  "Adds juicy citrus sweetness on top of limonene.":
    "Ajoute une douceur d'agrumes juteux par-dessus le limonène.",

  "Green apple skin, then wood and earth": "Pelure de pomme verte, puis bois et terre",
  "Crisp, tart-sweet": "Croquant, aigre-doux",
  "Apple peel, ginger, turmeric, hops": "Pelure de pomme, gingembre, curcuma, houblon",
  "A fruity minor terpene, often in fruit-forward hybrids.":
    "Un terpène mineur fruité, fréquent dans les hybrides très fruités.",

  "Pine and wood with a light rose note": "Pin et bois, avec une légère note de rose",
  "Smooth wood": "Bois doux",
  "Guaiacum wood, cypress pine": "Bois de gaïac, pin cyprès",
  "A minor terpene with a smooth, woody pine note.": "Un terpène mineur à la note douce de pin boisé.",

  "Damp woods and fir needles, camphor-sharp": "Bois humide et aiguilles de sapin, vif comme le camphre",
  "Earthy, foresty": "Terreux, forestier",
  "Fir, camphor, nutmeg, ginger": "Sapin, camphre, muscade, gingembre",
  "Often mistaken for pinene. Adds an earthy, foresty depth.":
    "Souvent confondu avec le pinène. Ajoute une profondeur terreuse et forestière.",

  "Rose, sweet floral, a little fruit": "Rose, floral sucré, un peu de fruit",
  "Perfumed, a little fruit": "Parfumé, un peu de fruit",
  "Roses, geraniums, lemongrass": "Roses, géraniums, citronnelle",
  "A perfume-like note that often travels with linalool.":
    "Une note parfumée qui accompagne souvent le linalol.",

  "Cool, minty, eucalyptus": "Frais, mentholé, eucalyptus",
  "Cooling, sinus-clearing": "Rafraîchissant, dégage les sinus",
  "Eucalyptus, rosemary, sage, bay leaves": "Eucalyptus, romarin, sauge, feuilles de laurier",
  "Also called cineole. Gives a cooling edge in small amounts.":
    "Aussi appelé cinéole. Donne une touche rafraîchissante en petite quantité.",

  "Lilac with pine and a little citrus": "Lilas, avec du pin et un peu d'agrumes",
  "Floral, a little pine": "Floral, un peu de pin",
  "Lilac, pine, lime blossom": "Lilas, pin, fleur de tilleul",
  "Usually appears alongside pinene. Often linked with mellow, relaxed strains.":
    "Apparaît habituellement aux côtés du pinène. Souvent associé aux variétés douces et relaxantes.",

  "Sweet and earthy, pine and cedar": "Sucré et terreux, pin et cèdre",
  "Dry, woody": "Sec, boisé",
  "Cedar, rosemary, basil, bell pepper": "Cèdre, romarin, basilic, poivron",
  "Delta-3-carene on lab labels. A dry, woody background note.":
    "Delta-3-carène sur les étiquettes de laboratoire. Une note de fond sèche et boisée.",

  "Fresh cedar, sometimes slightly sweet": "Cèdre frais, parfois légèrement sucré",
  "Dry wood, pencil shavings": "Bois sec, copeaux de crayon",
  "Cedar, juniper": "Cèdre, genévrier",
  "The smell of a cedar chest. Uncommon on labels, a dry woody note when it shows.":
    "L'odeur d'un coffre en cèdre. Rare sur les étiquettes; une note boisée et sèche quand il est présent.",

  "Peppery citrus, a little minty": "Agrumes poivrés, un peu mentholé",
  "Peppery-citrus, cooling": "Agrumes poivrés, rafraîchissant",
  "Dill, black pepper, eucalyptus": "Aneth, poivre noir, eucalyptus",
  "A bright, peppery-citrus minor terpene.": "Un terpène mineur vif, aux notes d'agrumes poivrés.",

  // Strain types
  Indica: "Indica",
  Sativa: "Sativa",
  Hybrid: "Hybride",
  "Hybrid 50/50": "Hybride 50/50",
  "Hybrid {s}S/{i}I": "Hybride {s}S/{i}I",
  "Hybrid {i}I/{s}S": "Hybride {i}I/{s}S",

  // Categories
  "Vape Cart": "Cartouche",
  Ingestible: "Ingérable",

  // Concentrate kinds (Live Rosin, Hash Rosin, Live Resin, Hash, Badder / Budder, Shatter / Wax stay)
  "Diamonds / Sauce": "Diamants / sauce",
  Distillate: "Distillat",

  // Ingestible kinds, current and legacy (Capsule and RSO stay)
  Tincture: "Teinture",
  Gummies: "Jujubes",
  "Chocolate / Baked": "Chocolat / pâtisserie",
  "Capsules / Softgels": "Capsules / gélules",
  "Oil / Drops": "Huile / gouttes",
  Drink: "Boisson",

  // Hit methods (Joint, Blunt and RSO / FECO stay)
  "Bong / Water Pipe": "Bong / pipe à eau",
  "Pipe / Bowl": "Pipe / bol",
  "Dry Herb Vape": "Vapo d'herbe sèche",
  "Dab Rig / E-Rig": "Dab rig / e-rig",
  "Dab Pen / Straw": "Dab pen / paille",
  "Hash Pipe / Kettle": "Pipe à hash / bouilloire",
  "Concentrate Vape": "Vapo de concentré",
  "510 Cart / Pod Puff": "Cartouche 510 / pod",
  "Disposable Puff": "Vapoteuse jetable",
  "Bubbler / Bong Adapter": "Bubbler / adaptateur à bong",
  "Edible / Chew": "Comestible / à mâcher",
  "Beverage / Drink": "Boisson",
  "Capsule / Softgel": "Capsule / gélule",
  "Sublingual Tincture": "Teinture sublinguale",

  // Mix presets
  "Live Rosin + Dry Herb": "Live rosin + herbe sèche",
  "Hash + Dry Herb": "Hash + herbe sèche",
  "Hash Hole Joint": "Joint hash hole",

  // Amounts
  "{n} pcs · {mg}mg": "{n} unités · {mg} mg",

  // Label date kinds
  Packaged: "Emballé",
  Harvested: "Récolté",

  // Rebuy tiers
  "Staple — keep stocked": "Incontournable — toujours en réserve",
  "Always want a jar around": "Toujours un bocal sous la main",
  "Would buy again": "À racheter",
  "Glad to grab another batch": "Un autre lot, volontiers",
  "Try a different grower": "Essayer un autre producteur",
  "Like the cut, want better execution": "Bonne génétique, culture à améliorer",
  "Pass for now": "Pas pour l'instant",
  "Not rushing back to it": "Rien ne presse d'y revenir",

  // Time of day
  Morning: "Matin",
  Daytime: "Journée",
  Afternoon: "Après-midi",
  Evening: "Soirée",
  Nightcap: "Avant le coucher",

  // Effects
  Relaxed: "Détendu",
  Euphoric: "Euphorique",
  Focused: "Concentration",
  Creative: "Créatif",
  Giggly: "Fou rire",
  Uplifted: "Revigoré",
  Sleepy: "Somnolent",
  "Couch-Lock": "Cloué au divan",
  Talkative: "Bavard",
  Hungry: "Fringale",
  "Clear-Headed": "Esprit clair",
  "Pain Relief": "Antidouleur",

  // How it hit you
  "Dry Mouth": "Bouche sèche",
  "Dry Eyes": "Yeux secs",
  "Harsh Smoke": "Fumée âpre",
  Anxious: "Anxiété",
  Headache: "Mal de tête",
  "Short-Lived": "Effet bref",
  "Muted Terps": "Terpènes éteints",

  // Bud condition
  "Too Dry": "Trop sec",
  "Too Wet": "Trop humide",
  "Hay Smell": "Odeur de foin",
  Mold: "Moisissure",
  Oxidized: "Oxydé",
  "Old / Stale": "Vieux / éventé",
  "Seeds / Stems": "Graines / tiges",
  "Poor Trim": "Mal taillé",

  // Concentrate condition
  "Sulfur Taste": "Goût de soufre",
  Runny: "Coulant",
  "Dry / Crumbly": "Sec / friable",
  "Dark / Oxidized": "Foncé / oxydé",
  "Dirty Melt": "Fonte sale",
  "Solvent / Harsh": "Solvant / âpre",

  // Cart condition
  "Bad Tech": "Matériel défectueux",
  "Too Thick": "Trop épais",
  "Air Bubbles": "Bulles d'air",
  Clogged: "Bouché",
  Leaking: "Fuite",
  "Burnt Coil": "Résistance brûlée",
  "Old / Oxidized": "Vieux / oxydé",

  // Ingestible condition
  "Stale / Hard": "Rassis / dur",
  "Melted / Stuck": "Fondu / collé",
  "Uneven Dosing": "Dosage inégal",
  "Bad Texture": "Mauvaise texture",
  "Weedy Aftertaste": "Arrière-goût de cannabis",
  "Artificial Taste": "Goût artificiel",
  "Separated / Cloudy": "Séparé / trouble",
  "Sticky / Leaky Pack": "Emballage collant / qui fuit",

  // Condition section copy
  "Bud condition": "État de la fleur",
  "Optional. Anything wrong with the bud itself. It stays with this buy and never counts against the strain.":
    "Facultatif. Tout défaut de la fleur elle-même. Il reste lié à cet achat et ne compte jamais contre la variété.",
  "The bud in this jar": "La fleur de ce bocal",
  "Bud condition noted on this buy": "État de la fleur noté pour cet achat",
  "Concentrate condition": "État du concentré",
  "Optional. Anything wrong with this concentrate batch. It stays with this buy and never counts against the strain.":
    "Facultatif. Tout défaut de ce lot de concentré. Il reste lié à cet achat et ne compte jamais contre la variété.",
  "This concentrate batch": "Ce lot de concentré",
  "Concentrate condition noted on this buy": "État du concentré noté pour cet achat",
  "Cart condition": "État de la cartouche",
  "Optional. Anything wrong with the cart hardware or oil. It stays with this buy and never counts against the strain.":
    "Facultatif. Tout défaut de la cartouche ou de l'huile. Il reste lié à cet achat et ne compte jamais contre la variété.",
  "The cart & oil": "La cartouche et l'huile",
  "Cart condition noted on this buy": "État de la cartouche noté pour cet achat",
  "Product condition": "État du produit",
  "Optional. Anything wrong with this package or batch. It stays with this buy and never counts against the strain.":
    "Facultatif. Tout défaut de cet emballage ou de ce lot. Il reste lié à cet achat et ne compte jamais contre la variété.",
  "This batch / package": "Ce lot / cet emballage",
  "Product condition noted on this buy": "État du produit noté pour cet achat",

  // Smell and flavour families (Floral and Tropical are the same in French)
  Sweet: "Sucré",
  Citrus: "Agrumes",
  Berry: "Petits fruits",
  Creamy: "Crémeux",
  "Pastry & Cream": "Pâtisserie et crème",
  Sour: "Acide",
  Gassy: "Carburant",
  Skunky: "Mouffette",
  "Garlic / Funk": "Ail / funk",
  "Garlic & Funk": "Ail et funk",
  Earthy: "Terreux",
  Pine: "Pin",
  Woody: "Boisé",
  Herbal: "Herbacé",
  Spicy: "Épicé",
  Mint: "Menthe",

  // Sub-notes: Sweet (Caramel stays)
  Candy: "Bonbon",
  Confectionery: "Confiserie",
  Pastry: "Pâtisserie",
  "Cake / Batter": "Gâteau / pâte",
  "Cookie / Dough": "Biscuit / pâte",
  Honey: "Miel",
  Sugary: "Sucre",

  // Citrus (Lime, Orange and Tangerine stay)
  Lemon: "Citron",
  Grapefruit: "Pamplemousse",
  "Blood Orange": "Orange sanguine",
  "Zest / Peel": "Zeste / écorce",

  // Berry
  Blueberry: "Bleuet",
  Strawberry: "Fraise",
  Raspberry: "Framboise",
  Blackberry: "Mûre",
  "Grape / Purple": "Raisin / mauve",
  Cherry: "Cerise",

  // Tropical (Melon stays)
  Mango: "Mangue",
  Pineapple: "Ananas",
  Papaya: "Papaye",
  Guava: "Goyave",
  "Peach / Stone Fruit": "Pêche / fruit à noyau",
  "Green Apple": "Pomme verte",
  Pear: "Poire",

  // Creamy
  Vanilla: "Vanille",
  "Sweet Cream": "Crème sucrée",
  "Gelato / Custard": "Gelato / crème anglaise",
  Butter: "Beurre",
  "Milk / Dairy": "Lait / laitier",
  Nutty: "Noix",

  // Sour
  "Sour Candy": "Bonbon sur",
  Tart: "Aigre",
  Tangy: "Acidulé",
  "Sour Citrus": "Agrumes acides",
  Fermented: "Fermenté",

  // Gassy (Diesel stays)
  "Jet Fuel": "Carburant d'avion",
  Kerosene: "Kérosène",
  "Chem / Ammonia": "Chimique / ammoniac",
  "Burnt Rubber": "Caoutchouc brûlé",
  "Sharp / Pungent": "Vif / piquant",

  // Skunky (Dank stays)
  "Classic Skunk": "Mouffette classique",
  Acrid: "Âcre",
  "Sour Skunk": "Mouffette acide",
  Hashy: "Haschich",

  // Garlic / Funk
  "Garlic / GMO": "Ail / GMO",
  Cheese: "Fromage",
  "Onion / Savory": "Oignon / salé",
  Mushroom: "Champignon",
  "Broth / Umami": "Bouillon / umami",
  Barnyard: "Étable",

  // Earthy
  "Damp Soil": "Terre humide",
  "Forest Floor": "Sous-bois",
  "Moss / Peat": "Mousse / tourbe",
  Musky: "Musqué",
  "Coffee / Roasted": "Café / torréfié",
  Cocoa: "Cacao",

  // Pine
  "Pine Needle": "Aiguille de pin",
  "Sap / Resin": "Sève / résine",
  "Fir / Spruce": "Sapin / épinette",
  Juniper: "Genévrier",
  Rosemary: "Romarin",

  // Woody
  Cedar: "Cèdre",
  Oak: "Chêne",
  Sandalwood: "Bois de santal",
  "Dry Wood": "Bois sec",
  Bark: "Écorce",
  Incense: "Encens",

  // Herbal
  "Green Tea": "Thé vert",
  Hops: "Houblon",
  Sage: "Sauge",
  Lemongrass: "Citronnelle",
  "Fresh-Cut Grass": "Herbe coupée",
  Thyme: "Thym",

  // Floral (Rose stays)
  Lavender: "Lavande",
  Lilac: "Lilas",
  Jasmine: "Jasmin",
  Chamomile: "Camomille",
  Perfumed: "Parfumé",

  // Spicy
  "Black Pepper": "Poivre noir",
  Clove: "Clou de girofle",
  Cinnamon: "Cannelle",
  Nutmeg: "Muscade",
  Ginger: "Gingembre",
  "Anise / Licorice": "Anis / réglisse",

  // Mint (Menthol and Eucalyptus stay)
  Peppermint: "Menthe poivrée",
  Spearmint: "Menthe verte",
  Cooling: "Rafraîchissant",

  // Hours in a sentence
  "{h}:00": "{h} h",
  midnight: "minuit",
  noon: "midi",
  "{h} am": "{h} a.m.",
  "{h} pm": "{h} p.m.",

  // Themes
  "Field Guide": "Guide de terrain",
  "Swiss grid, black rules, big numerals": "Grille suisse, filets noirs, grands chiffres",
  Ledger: "Registre",
  "Warm terminal, mono data, amber": "Terminal chaleureux, données à chasse fixe, ambre",
  Gage: "Jauge",
  "Machined aluminum, recessed readouts, signal orange":
    "Aluminium usiné, cadrans encastrés, orange signal",
  Draftsman: "Dessinateur",
  "Architectural vellum & blueprint CAD, hatched meters":
    "Vélin d'architecte et plans de DAO, jauges hachurées",

  // Accent colours
  Forest: "Forêt",
  Oxblood: "Sang-de-bœuf",
  Ink: "Encre",
  Amber: "Ambre",
  Teal: "Sarcelle",
  Plum: "Prune",
  "Braun Amber": "Ambre Braun",
  "Leica Red": "Rouge Leica",
  Cobalt: "Cobalt",
  Signal: "Signal",
  Graphite: "Graphite",
  Cyanotype: "Cyanotype",
  Redline: "Trait rouge",
  Surveyor: "Arpenteur",
  Technical: "Technique",

  // Photo upload errors
  "Could not read image.": "Impossible de lire l'image.",
  "Unsupported or unreadable image.": "Image non prise en charge ou illisible.",
  "Canvas unavailable.": "Zone de dessin non disponible.",
  "Empty image file.": "Le fichier image est vide.",
  "Photo is too large (over 50 MB).": "La photo est trop lourde (plus de 50 Mo).",
  "Could not read image dimensions.": "Impossible de lire les dimensions de l'image.",
  "Couldn't process that picture. Please try a standard photo from your camera or library.":
    "Impossible de traiter cette image. Essayez une photo ordinaire de votre appareil photo ou de votre photothèque.",
  "Each jar can hold up to {n} photos.": "Chaque bocal peut contenir jusqu'à {n} photos.",
};

export default fr;
