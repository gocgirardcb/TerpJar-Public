/**
 * French for the review dialogs: live sesh form, batch review, strain review,
 * and the rename / merge strain dialogs.
 */
const fr: Record<string, string> = {
  Setup: "Matériel",
  // Jar status shown beside a jar's name in pickers
  empty: "vide",
  archived: "archivé",

  // Review dialog: tabs, titles, footer
  "Review type": "Type d'évaluation",
  "Edit live sesh": "Modifier la séance",
  "Live sesh · {jar}": "Séance en direct · {jar}",
  "Link a jar to a strain to review it across buys.":
    "Associez un bocal à une variété pour l'évaluer d'un achat à l'autre.",
  "Your verdict across every buy of this cultivar. Batch reviews never overwrite this.":
    "Votre verdict sur l'ensemble des achats de ce cultivar. Les évaluations de lot ne le remplacent jamais.",
  "In-session impression. Log aroma, taste, effects, method, or notes right as you puff.":
    "Impression sur le vif. Consignez arôme, goût, effets, méthode ou notes pendant que vous consommez.",
  "Detailed dated evaluation of this specific jar.": "Évaluation détaillée et datée de ce bocal précis.",
  "Ctrl+Enter saves": "Ctrl+Entrée enregistre",
  "Ctrl+Enter saves.": "Ctrl+Entrée enregistre.",
  "Save sesh": "Enregistrer la séance",
  "Save live sesh": "Enregistrer la séance",
  "Add batch review": "Ajouter l'évaluation",
  "Save strain review": "Enregistrer l'évaluation",
  "Add strain review": "Ajouter l'évaluation",
  "Remove your strain review? Batches will speak for it again.":
    "Retirer votre évaluation de la variété? Les lots parleront de nouveau pour elle.",
  "Keep review": "Garder l'évaluation",
  "Removing…": "Retrait…",
  "Yes, remove": "Oui, retirer",
  "Delete “{label}”? This can't be undone.": "Supprimer « {label} »? Cette action est irréversible.",
  "Delete the review from {date}? This can't be undone.":
    "Supprimer l'évaluation du {date}? Cette action est irréversible.",
  "Deleting…": "Suppression…",
  "Yes, delete review": "Oui, supprimer",
  "Discard unsaved review changes?": "Abandonner les modifications non enregistrées?",
  "Discard your unsaved review changes?": "Abandonner vos modifications non enregistrées?",
  "Could not save the batch review.": "Impossible d'enregistrer l'évaluation du lot.",
  "Could not delete the batch review.": "Impossible de supprimer l'évaluation du lot.",

  // Batch review: history and sections
  "Dated batch reviews": "Évaluations datées du lot",
  "New dated review": "Nouvelle évaluation datée",
  "Batch review sections": "Sections de l'évaluation de lot",
  "Scorecard & verdict": "Pointage et verdict",
  "Aroma & taste": "Arôme et goût",
  "Condition & effects": "État et effets",

  // Overall score
  Exceptional: "Exceptionnel",
  Excellent: "Excellent",
  "Very good": "Très bon",
  Good: "Bon",
  Fine: "Correct",
  Disappointing: "Décevant",
  Poor: "Médiocre",
  "Manual score · use rated axes average ({avg})": "Note manuelle · utiliser la moyenne des critères notés ({avg})",
  "Averaged from the axes you rated. Tap any overall step to override.":
    "Moyenne des critères que vous avez notés. Touchez une valeur pour la remplacer.",
  "Overall verdict for this review. Sub-scores below are optional.":
    "Verdict global de cette évaluation. Les notes par critère ci-dessous sont facultatives.",
  "Overall rating": "Note globale",

  // Checkpoint label
  "Checkpoint label": "Étiquette du moment",
  "e.g. Fresh crack, 2 weeks cured, Bottom of jar…": "p. ex. À l'ouverture, 2 semaines d'affinage, Fond du bocal…",
  "Fresh crack": "À l'ouverture",
  "Mid jar": "Mi-bocal",
  "2 weeks cured": "2 semaines d'affinage",
  "Bottom of jar": "Fond du bocal",
  Revisit: "Nouvel essai",

  // Scorecard axes
  "Optional scorecard axes": "Critères facultatifs",
  "Slide to score from 1 to 10. Unrated axes don't affect averages.":
    "Glissez pour noter de 1 à 10. Les critères sans note ne comptent pas dans les moyennes.",
  "Clear {label}": "Effacer la note : {label}",
  "Taste & flavour": "Goût et saveur",
  "Flavour & terps": "Saveur et terpènes",
  "taste and texture": "goût et texture",
  "aroma and taste together": "arôme et goût ensemble",
  "strength for the dose": "force pour la dose",
  "Onset & feel": "Montée et ressenti",
  "Draw & smoothness": "Tirage et douceur",
  "how cleanly it comes on": "netteté de la montée",
  "airflow, throat hit": "débit d'air, sensation en gorge",
  "melt, vapor harshness": "fonte, âpreté de la vapeur",
  "throat hit, harshness": "sensation en gorge, âpreté",
  "Burn & melt": "Combustion et fonte",
  "Burn & coil": "Chauffe et résistance",
  "clean melt, residue": "fonte nette, résidus",
  "wicking, no burnt taste": "imbibition, sans goût de brûlé",
  "ash, oil ring, even burn": "cendre, anneau d'huile, combustion égale",
  Consistency: "Constance",
  "Hardware & oil": "Matériel et huile",
  "Jar appeal": "Attrait du bocal",
  "even dosing, finish": "dosage égal, finale",
  "build, oil clarity, fill": "fabrication, limpidité de l'huile, remplissage",
  "colour, texture, melt": "couleur, texture, fonte",
  "look, trim, cure": "apparence, taille, affinage",
  "for what you paid": "pour le prix payé",
  "Would you buy this batch again?": "Rachèteriez-vous ce lot?",

  // Notes
  "Tasting & cure notes": "Notes de dégustation et d'affinage",
  "Clean tart cherry taste, kicked in around 45 minutes, steady body high…":
    "Goût net de cerise acidulée, effet après environ 45 minutes, détente corporelle stable…",
  "Smooth ceramic draw, clean live-rosin citrus taste all the way through…":
    "Tirage doux sur céramique, goût net d'agrumes de live rosin du début à la fin…",
  "Clean puddle on the quartz at low temp, loud tropical terps on the exhale…":
    "Flaque nette sur le quartz à basse température, terpènes tropicaux intenses à l'expiration…",
  "White ash, loud gassy nose out of the jar, heavy behind the eyes after two rips…":
    "Cendre blanche, nez gazeux intense à l'ouverture du bocal, lourdeur derrière les yeux après deux bouffées…",

  // Aroma & taste tab
  "Aroma · the nose out of the jar": "Arôme · le nez à l'ouverture du bocal",
  "Started from your first impression on {date}. Update it if the jar evolved.":
    "Prérempli à partir de votre première impression du {date}. Ajustez si le bocal a évolué.",
  "Taste · inhale and exhale": "Goût · à l'inspiration et à l'expiration",
  "Same as aroma": "Comme l'arôme",
  "same as aroma": "comme l'arôme",

  // Condition & effects tab
  "Effects felt": "Effets ressentis",
  "Jar-only cure / trim issues — never blamed on the strain":
    "Défauts d'affinage ou de taille propres au bocal, jamais imputés à la variété",
  "How it hit · downsides": "Ressenti · inconvénients",

  // Live sesh form
  Better: "Mieux",
  Same: "Pareil",
  Faded: "Estompé",
  "Better than last time": "Mieux que la dernière fois",
  "Same as last time": "Comme la dernière fois",
  "Faded since last time": "Estompé depuis la dernière fois",
  "Could not save live sesh review.": "Impossible d'enregistrer la séance.",
  "bought {date}": "acheté le {date}",
  "day {n}": "jour {n}",
  "last entry {date}": "dernière entrée le {date}",
  "first sesh": "première séance",
  "Linked to logged hit: {hit} (won't double-deduct stash)":
    "Liée à la bouffée consignée : {hit} (aucune double déduction de la réserve)",
  "What's in the sesh": "Contenu de la séance",
  "Session jar count": "Nombre de bocaux dans la séance",
  "Single jar": "Un seul bocal",
  "Herb + Concentrate Mix": "Mélange fleur + concentré",
  "Flower jar": "Bocal de fleur",
  "Concentrate jar": "Bocal de concentré",
  "Method & setup": "Méthode et matériel",
  "Temp / setup note (optional, e.g. 505°F quartz, 190°C Venty)…":
    "Température ou matériel (facultatif, p. ex. quartz à 505 °F, Venty à 190 °C)…",
  "Stash deduction": "Déduction de la réserve",
  "Also log a hit & deduct from stash when saving":
    "Consigner aussi une bouffée et la déduire de la réserve à l'enregistrement",
  "Flower (g) per hit": "Fleur (g) par bouffée",
  "Amount ({unit}) per hit": "Quantité ({unit}) par bouffée",
  "Concentrate (g)": "Concentré (g)",
  Count: "Nombre",
  "Sesh rating": "Note de la séance",
  Unrated: "Sans note",
  "Since last time": "Depuis la dernière fois",
  "Sesh note": "Note de séance",
  "Orange peel still louder than last week, smooth low-temp finish…":
    "Zeste d'orange encore plus présent que la semaine dernière, finale douce à basse température…",
  "Updating existing sesh entry.": "Mise à jour d'une séance existante.",
  "Started from recent nose/taste tags.": "Prérempli avec vos derniers arômes et goûts.",
  "Batch review…": "Évaluation de lot…",

  // Rename strain
  "{n} note": "{n} note",
  "{n} notes": "{n} notes",
  "Couldn't rename the strain.": "Impossible de renommer la variété.",
  "Rename strain": "Renommer la variété",
  "Every buy and note ({counts}) keeps pointing at this strain under its new name.":
    "Tous les achats et toutes les notes ({counts}) restent associés à cette variété sous son nouveau nom.",
  Rename: "Renommer",
  "New name": "Nouveau nom",
  "{name} is already in your library ({counts}). Two strains can't share a name, but you can merge this one into it.":
    "{name} figure déjà dans votre bibliothèque ({counts}). Deux variétés ne peuvent pas porter le même nom, mais vous pouvez fusionner celle-ci avec l'autre.",

  // Merge strain
  "Couldn't merge the strains.": "Impossible de fusionner les variétés.",
  "Merge strain": "Fusionner la variété",
  "Merge {name} into…": "Fusionner {name} avec…",
  "Use this when the same strain ended up in the library twice, like a typo on a new buy.":
    "Utile quand la même variété se retrouve deux fois dans la bibliothèque, par exemple après une faute de frappe lors d'un achat.",
  "This can't be undone.": "Cette action est irréversible.",
  "Merging…": "Fusion…",
  "Pick a strain": "Choisir une variété",
  "There's no other strain in the library to merge into.":
    "Il n'y a aucune autre variété dans la bibliothèque avec laquelle fusionner.",
  "Find the right strain": "Trouver la bonne variété",
  "Search the library": "Rechercher dans la bibliothèque",
  "Strain to merge into": "Variété de destination",
  "No strain matches “{query}”.": "Aucune variété ne correspond à « {query} ».",
  "Looks like a match": "Correspondance probable",
  "{source} has no buys. Merging moves its notes to {target} and removes it.":
    "{source} n'a aucun achat. La fusion transfère ses notes vers {target}, puis la supprime.",
  "{counts} move from {source} to {target}, then {source} is removed from the library. {targetName}'s own type and lineage are kept.":
    "Tout le contenu ({counts}) passe de {source} à {target}, puis {source} est retirée de la bibliothèque. La variété de destination conserve son type et sa lignée.",

  // Strain review
  "Couldn't save the strain review.": "Impossible d'enregistrer l'évaluation de la variété.",
  "Batch avg {n}": "Moy. des lots {n}",
  "Jar aroma:": "Arôme des bocaux :",
  "Jar taste:": "Goût des bocaux :",
  "Your score for the strain": "Votre note pour la variété",
  "Use the batch average ({n})": "Utiliser la moyenne des lots ({n})",
  "Same as the batch average.": "Identique à la moyenne des lots.",
  "No batch has been reviewed yet.": "Aucun lot n'a encore été évalué.",
  "Strain rating": "Note de la variété",
  "Verdict & time of day": "Verdict et moment de la journée",
  "Rebuy tier": "Intention de rachat",
  "Best time of day": "Meilleur moment de la journée",
  "Signature palate": "Profil distinctif",
  "Pull from jars": "Reprendre des bocaux",
  "Effects & downsides": "Effets et inconvénients",
  "Recurring downsides across batches (jar-only cure or trim flaws belong on the batch review).":
    "Inconvénients récurrents d'un lot à l'autre (les défauts d'affinage ou de taille propres à un bocal vont dans l'évaluation de lot).",
  "Overall impression": "Impression générale",
  "What you think of {name}": "Votre avis sur {name}",
  "Evening staple. Sweet gas, calm heavy drop when the cure is fresh…":
    "Un incontournable du soir. Gazeux et sucré, détente lourde et calme quand l'affinage est récent…",
  "Across every buy of this cultivar. Batch reviews stay on each jar and never alter this verdict.":
    "Pour l'ensemble des achats de ce cultivar. Les évaluations de lot restent sur chaque bocal et ne modifient jamais ce verdict.",
  "Discard this strain review?": "Abandonner cette évaluation de la variété?",

  // One question at a time
  "Review steps": "Étapes de l'évaluation",
  Score: "Note",
  "Smell & taste": "Odeur et goût",
  Scorecard: "Pointage",
  "How was it?": "C'était comment?",
  "What did it smell and taste like?": "Qu'est-ce que ça sentait et goûtait?",
  "How did it feel?": "Quel effet ça a fait?",
  "Anything to remember?": "Quelque chose à retenir?",
  "How is this jar right now?": "Comment est ce bocal en ce moment?",
  "How does it hit, and how's the jar?": "Quel effet, et dans quel état est le bocal?",
  "Score the details? (optional)": "Noter les détails? (facultatif)",
  "Tasting and cure notes": "Notes de dégustation et d'affinage",
  "What's your verdict on the strain?": "Quel est votre verdict sur la variété?",
  "What's its signature smell and taste?": "Quels sont son odeur et son goût distinctifs?",
  "How does it usually feel?": "Quel effet fait-elle d'habitude?",
  "What do you think of it overall?": "Qu'en pensez-vous dans l'ensemble?",
  Change: "Modifier",
  "Hide setup": "Masquer la configuration",
  "linked to your logged hit": "liée à votre bouffée consignée",
  "logs a hit when saved": "consigne une bouffée à l'enregistrement",
  "First impression on {date}: {tags}": "Première impression du {date} : {tags}",
  // Trichomes
  Trichomes: "Trichomes",
  "What do the trichomes look like? (optional)": "De quoi ont l'air les trichomes? (facultatif)",
  "A loupe or a macro photo helps. Skip anything you didn't look at.":
    "Une loupe ou une photo macro aide. Passez ce que vous n'avez pas regardé.",
  "Maturity · clear, cloudy, amber": "Maturité · translucides, laiteuses, ambrées",
  "Not checked": "Non vérifié",
  "Clear heads": "Têtes translucides",
  "Cloudy heads": "Têtes laiteuses",
  "Amber heads": "Têtes ambrées",
  "glassy, not ripe yet": "vitreuses, pas encore mûres",
  "milky · whatever is left": "laiteuses · ce qui reste",
  "golden, past peak": "dorées, passé le sommet",
  "Start from": "Partir de",
  "Mostly clear": "Surtout translucides",
  "All cloudy": "Toutes laiteuses",
  "Some amber": "Un peu d'ambre",
  "Heavy amber": "Beaucoup d'ambre",
  Heads: "Têtes",
  Coverage: "Couverture",
  "Head size": "Taille des têtes",
  "still on their stalks?": "encore sur leur tige?",
  "how frosted the bud is": "à quel point la cocotte est givrée",
  "the resin gland on top of the stalk": "la glande de résine au bout de la tige",
  Intact: "Intactes",
  "Some knocked off": "Quelques-unes tombées",
  "Mostly gone": "Presque toutes parties",
  Sparse: "Clairsemée",
  Frosty: "Givrée",
  Small: "Petites",
  Medium: "Moyennes",
  Bulbous: "Bulbeuses",
  "{n}% clear": "{n} % translucides",
  "{n}% cloudy": "{n} % laiteuses",
  "{n}% amber": "{n} % ambrées",
  "Heads: {v}": "Têtes : {v}",
  "Coverage: {v}": "Couverture : {v}",
  "Head size: {v}": "Taille des têtes : {v}",
};


export default fr;
