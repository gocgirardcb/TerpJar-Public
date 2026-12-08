/** French for the Settings screen (src/views/SettingsView.tsx). */
const fr: Record<string, string> = {
  // Page and sections
  "Display choices apply right away on this device. Synced settings are shared by every device.":
    "Les choix d'affichage s'appliquent tout de suite sur cet appareil. Les réglages synchronisés sont partagés par tous les appareils.",
  "Settings sections": "Sections des réglages",
  Appearance: "Apparence",
  "Dates & numbers": "Dates et nombres",
  "Jars & Library": "Bocaux et bibliothèque",
  "New buy & sub-types": "Nouvel achat et sous-types",
  "Logging & doses": "Consignation et doses",
  "Phone access": "Accès par téléphone",
  "Data & backup": "Données et sauvegarde",
  "About & shortcuts": "À propos et raccourcis",
  "This device": "Cet appareil",
  "Synced to every device": "Synchronisé sur tous les appareils",
  Mixed: "Mixte",
  Synced: "Synchronisé",

  // Save bar and toasts
  "Unsaved changes to {list}": "Modifications non enregistrées : {list}",
  doses: "doses",
  hotkey: "raccourci global",
  "account lock": "verrou de compte",
  Discard: "Abandonner",
  "Couldn't save that setting.": "Impossible d'enregistrer ce réglage.",
  "Settings saved.": "Réglages enregistrés.",
  "Failed to save settings.": "Échec de l'enregistrement des réglages.",

  // Appearance
  "The language TerpJar uses on this device. System follows your device's language.":
    "La langue de TerpJar sur cet appareil. Système suit la langue de votre appareil.",
  Theme: "Thème",
  Mode: "Mode",
  "System follows Windows or your phone's light/dark setting.":
    "Système suit le réglage clair/sombre de Windows ou de votre téléphone.",
  Light: "Clair",
  Dark: "Sombre",
  Accent: "Accent",
  "Buttons, highlights and charts. Each theme remembers its own.":
    "Boutons, mises en évidence et graphiques. Chaque thème garde le sien.",
  "Accent colour": "Couleur d'accent",
  "Text size": "Taille du texte",
  "Scales the whole interface. Useful on a phone or a 4K screen.":
    "Agrandit ou réduit toute l'interface. Pratique sur un téléphone ou un écran 4K.",
  Density: "Densité",
  "Compact tightens spacing and table rows so more fits on screen.":
    "Compacte resserre les espacements et les lignes des tableaux pour en afficher plus à l'écran.",
  Comfortable: "Aérée",
  Compact: "Compacte",
  Motion: "Animations",
  "Reduce turns off transitions; Full keeps them even if the system asks for less.":
    "Réduites désactive les transitions; Complètes les conserve même si le système en demande moins.",
  Reduce: "Réduites",
  Full: "Complètes",
  "Terpene fingerprints": "Empreintes de terpènes",
  "The small clock drawn from each jar's terpene profile. Click one to see the full breakdown.":
    "La petite horloge tracée à partir du profil de terpènes de chaque bocal. Cliquez sur l'une d'elles pour voir le détail complet.",
  "Fingerprint colours": "Couleurs des empreintes",
  "Each spoke in its terpene's colour: citrus yellow for limonene, lavender for linalool and so on. Off draws them in one ink.":
    "Chaque rayon prend la couleur de son terpène : jaune agrume pour le limonène, lavande pour le linalol, et ainsi de suite. Désactivé, ils sont tracés d'une seule encre.",

  // Dates & numbers
  Currency: "Devise",
  "Used for prices, spend and cost per hit.": "Sert aux prix, aux dépenses et au coût par bouffée.",
  "Dollar (USD, CAD, AUD)": "Dollar (USD, CAD, AUD)",
  Euro: "Euro",
  Pound: "Livre sterling",
  "Date style": "Format de date",
  "Shown on jars, the library and history: {example}":
    "Affiché sur les bocaux, dans la bibliothèque et l'historique : {example}",
  "Dec 2, 2026": "déc. 2, 2026",
  "2 Dec 2026": "2 déc. 2026",
  "2026-12-02": "2026-12-02",
  Clock: "Horloge",
  "Session times and the rhythm chart: {example}": "Heures des séances et graphique du rythme : {example}",
  "24-hour": "24 heures",
  "12-hour": "12 heures",
  "Week starts on": "Début de la semaine",
  "Sets the first row of the weekday rhythm in Insights.":
    "Détermine la première ligne du rythme hebdomadaire dans Analyses.",
  Monday: "Lundi",
  Sunday: "Dimanche",

  // Today
  "Choose what the logging screen shows. The stash and the rip button always stay.":
    "Choisissez ce que l'écran de consignation affiche. La réserve et le bouton de bouffée restent toujours là.",
  "Open on": "Ouvrir sur",
  "Which stash mode Today shows first. Automatic picks the one you have.":
    "Le mode de réserve qu'Aujourd'hui affiche en premier. Automatique choisit celui que vous avez.",
  "Open Today on": "Ouvrir Aujourd'hui sur",
  Automatic: "Automatique",
  "Pace strip": "Bandeau de rythme",
  "Today, 7-day pace, weekly burn and days until dry.":
    "Aujourd'hui, rythme sur 7 jours, consommation hebdomadaire et jours avant d'être à sec.",
  "Active rotation": "Rotation active",
  "Jar labels you can click to tag the next rip.":
    "Étiquettes de bocaux sur lesquelles cliquer pour associer la prochaine bouffée.",
  "14-day chart": "Graphique sur 14 jours",
  "Daily sessions over the last two weeks.": "Séances quotidiennes des deux dernières semaines.",
  "Sessions listed": "Séances affichées",
  "How many recent sessions the timeline shows.": "Le nombre de séances récentes dans la chronologie.",

  // Jars & Library
  "Jars open on": "Bocaux s'ouvre sur",
  "The status filter Jars starts with.": "Le filtre d'état appliqué à l'ouverture de Bocaux.",
  "All jars": "Tous les bocaux",
  "Jars layout": "Disposition des bocaux",
  "Labelled cards or a ruled list. Also changes when you switch it on Jars.":
    "Cartes étiquetées ou liste lignée. Change aussi quand vous la modifiez dans Bocaux.",
  Cards: "Cartes",
  List: "Liste",
  "Terpenes per card": "Terpènes par carte",
  "On jar cards in Today and Jars. The rest collapse into “+N more”.":
    "Sur les cartes de bocaux dans Aujourd'hui et Bocaux. Le reste est regroupé sous « +N autres ».",
  "Photos on cards": "Photos sur les cartes",
  "Shows the first photo of each buy on its card.": "Affiche la première photo de chaque achat sur sa carte.",
  "Library sort": "Tri de la bibliothèque",
  "How the strain index is ordered when you open Library.":
    "L'ordre de l'index des variétés à l'ouverture de la bibliothèque.",
  "Top rated": "Mieux notées",
  Recent: "Récentes",
  "Most bought": "Plus achetées",
  "Compact pre-picked tags in check-ins": "Étiquettes présélectionnées repliées dans les suivis",
  "Starts your previous entry's aroma and taste families folded as summary pills in Quick Check-in; click any pill to expand its sub-notes.":
    "Dans le suivi rapide, les familles d'arômes et de goûts de votre entrée précédente sont d'abord repliées en pastilles; cliquez sur une pastille pour déployer ses sous-notes.",

  // New buy & sub-types
  "Tweak how New buy, Rate/Review, and Custom sesh handle strains, sub-types, and condition tags across formats.":
    "Ajustez la façon dont Nouvel achat, Noter/Évaluer et Séance personnalisée traitent les variétés, les sous-types et les étiquettes d'état selon le format.",
  "New buy opens on": "Nouvel achat s'ouvre sur",
  "Which format tab is selected first when logging a new buy.":
    "L'onglet de format sélectionné d'abord quand vous consignez un nouvel achat.",
  "Strain is optional on": "Variété facultative pour",
  "Formats selected here ask for a product name instead of requiring a strain, keeping strainless buys out of your Library.":
    "Les formats choisis ici demandent un nom de produit au lieu d'exiger une variété; les achats sans variété restent ainsi hors de votre bibliothèque.",
  "Formats where strain is optional": "Formats où la variété est facultative",
  "Strain & terpene panel": "Panneau variété et terpènes",
  "Whether the Strain-specific / full-spectrum fields start tucked away or open on optional-strain buys.":
    "Indique si les champs propres à la variété / spectre complet sont d'abord repliés ou ouverts pour les achats à variété facultative.",
  "Tucked away": "Replié",
  "Open by default": "Ouvert par défaut",
  "Default type on strainless buys": "Type par défaut des achats sans variété",
  "Initial type badge when adding an ingestible, cart, or other strainless item.":
    "Le type proposé au départ quand vous ajoutez un produit ingérable, une cartouche ou un autre article sans variété.",
  "No type": "Aucun type",
  Indica: "Indica",
  Hybrid: "Hybride",
  Sativa: "Sativa",
  "Default unit for tinctures & RSO": "Unité par défaut des teintures et du RSO",
  "Starting unit when selecting Tincture, RSO, or any liquid ingestible sub-category without pieces.":
    "L'unité de départ quand vous choisissez Teinture, RSO ou toute sous-catégorie d'ingérable liquide sans morceaux.",
  "mL (volume)": "mL (volume)",
  "mg (cannabinoids)": "mg (cannabinoïdes)",
  "First nose on ingestibles": "Premier nez pour les ingérables",
  "Off hides the opening-aroma section when logging ingestibles. Condition tags have their own per-format setting below.":
    "Désactivé masque la section de l'arôme à l'ouverture quand vous consignez des ingérables. Les étiquettes d'état ont leur propre réglage par format ci-dessous.",
  "Condition section in New buy": "Section d'état dans Nouvel achat",
  "Show batch or hardware condition tags (dryness, sulfur, clogged cart, stale pack…) when logging a buy in these formats.":
    "Affiche les étiquettes d'état du lot ou du matériel (sécheresse, soufre, cartouche bouchée, emballage éventé…) quand vous consignez un achat dans ces formats.",
  "Formats showing condition section in New buy": "Formats affichant la section d'état dans Nouvel achat",
  "Concentrate & cart sub-types": "Sous-types de concentrés et de cartouches",
  "Sub-type chips (Live Rosin, Live Resin, Distillate…) shown under Concentrate and Vape Cart in New buy, Today Mix, and on jar labels.":
    "Les pastilles de sous-type (Live Rosin, Live Resin, Distillat…) affichées sous Concentré et Cartouche dans Nouvel achat, dans le mélange d'Aujourd'hui et sur les étiquettes de bocaux.",
  "Remove {label}": "Retirer {label}",
  "Add sub-type, e.g. Bubble Hash, Cold Cure…": "Ajouter un sous-type, p. ex. Bubble Hash, Cold Cure…",
  "New concentrate sub-type": "Nouveau sous-type de concentré",
  "Enter letters or numbers for the sub-type name.": "Entrez des lettres ou des chiffres pour le nom du sous-type.",
  "{label} is already in your concentrate sub-types.": "{label} figure déjà dans vos sous-types de concentrés.",
  "Added {label}.": "{label} ajouté.",
  "Concentrate sub-types reset.": "Sous-types de concentrés réinitialisés.",
  "Reset defaults": "Rétablir les valeurs par défaut",
  "Ingestible sub-categories": "Sous-catégories d'ingérables",
  "Sub-category chips shown under Ingestible in New buy and on item labels (Edible, Capsule, Tincture, RSO). Sub-categories marked “no pieces” skip the piece count and offer mL / mg.":
    "Les pastilles de sous-catégorie affichées sous Ingérable dans Nouvel achat et sur les étiquettes d'articles (Comestible, Capsule, Teinture, RSO). Les sous-catégories marquées « sans morceaux » sautent le nombre de morceaux et proposent mL / mg.",
  "no pieces": "sans morceaux",
  "Add form, e.g. Syrup, Sublingual Strip…": "Ajouter une forme, p. ex. Sirop, Bandelette sublinguale…",
  "New ingestible form": "Nouvelle forme d'ingérable",
  "New ingestible form counting mode": "Mode de comptage de la nouvelle forme d'ingérable",
  "Counted pieces": "Morceaux comptés",
  "Liquid · no pieces": "Liquide · sans morceaux",
  "Enter letters or numbers for the ingestible form.": "Entrez des lettres ou des chiffres pour la forme d'ingérable.",
  "{label} is already in your ingestible forms.": "{label} figure déjà dans vos formes d'ingérables.",
  "Ingestible forms reset.": "Formes d'ingérables réinitialisées.",
  "Condition & downside tags by format": "Étiquettes d'état et de défauts par format",
  "Flaw chips offered in New buy and Rate/Review for each format — bud cure issues for Flower, purge/texture issues for Concentrate, hardware/oil issues for Vape Cart, and package/batch issues for Ingestible.":
    "Les pastilles de défauts proposées dans Nouvel achat et Noter/Évaluer pour chaque format : problèmes d'affinage des cocottes pour Fleur, de purge ou de texture pour Concentré, de matériel ou d'huile pour Cartouche, et d'emballage ou de lot pour Ingérable.",
  "Format to edit condition tags for": "Format dont modifier les étiquettes d'état",
  "Section: {name}": "Section : {name}",
  "Remove {label} from {category}": "Retirer {label} du format {category}",
  "No condition tags configured for {category}.": "Aucune étiquette d'état configurée pour le format {category}.",
  "Add flaw, e.g. Sugared Up, CRC Taste…": "Ajouter un défaut, p. ex. Cristallisé, Goût de CRC…",
  "Add flaw, e.g. Weak Battery, Spitback…": "Ajouter un défaut, p. ex. Pile faible, Projections…",
  "Add flaw, e.g. Chalky, Bloomed Chocolate…": "Ajouter un défaut, p. ex. Crayeux, Chocolat blanchi…",
  "Add flaw, e.g. Foxtailed, Bleached…": "Ajouter un défaut, p. ex. Queues de renard, Décoloré…",
  "New {category} condition tag": "Nouvelle étiquette d'état pour le format {category}",
  "{label} is already in {category} condition tags.":
    "{label} figure déjà dans les étiquettes d'état du format {category}.",
  'Added "{label}" to {category}.': "« {label} » ajouté au format {category}.",
  "Condition tags reset to defaults.": "Étiquettes d'état rétablies aux valeurs par défaut.",

  // Logging & doses
  "Choose your methods of consumption for each format, add custom gear or methods, and set default per-session amounts.":
    "Choisissez vos méthodes de consommation pour chaque format, ajoutez votre matériel ou vos méthodes, et fixez les quantités par séance par défaut.",
  "Methods of consumption": "Méthodes de consommation",
  "Select how you consume each format. Enabled methods appear in Custom sesh, and the first active chip is used as that format's default.":
    "Indiquez comment vous consommez chaque format. Les méthodes activées apparaissent dans Séance personnalisée, et la première pastille active sert de méthode par défaut pour ce format.",
  "Methods of consumption for {category}": "Méthodes de consommation pour le format {category}",
  "Keep at least one method enabled for {category}.": "Gardez au moins une méthode activée pour le format {category}.",
  "Methods of consumption reset to defaults.": "Méthodes de consommation rétablies aux valeurs par défaut.",
  "Reset to defaults": "Rétablir les valeurs par défaut",
  "Custom methods": "Méthodes personnalisées",
  "Custom method": "Méthode personnalisée",
  "Add your own gear or methods (e.g. Ball Vape, Chillum, Gravity Bong, Nano Drops) with their format, unit, and default amount.":
    "Ajoutez votre matériel ou vos méthodes (p. ex. Ball Vape, Chillum, Gravity Bong, Nano Drops) avec leur format, leur unité et leur quantité par défaut.",
  "Method name, e.g. Ball Vape": "Nom de la méthode, p. ex. Ball Vape",
  "Custom method name": "Nom de la méthode personnalisée",
  "Format for custom method": "Format de la méthode personnalisée",
  "Custom method unit": "Unité de la méthode personnalisée",
  "Custom method default dose": "Dose par défaut de la méthode personnalisée",
  Dose: "Dose",
  "Add method": "Ajouter la méthode",
  "Enter letters or numbers for the method name.": "Entrez des lettres ou des chiffres pour le nom de la méthode.",
  "There is already a method called {label}.": "Il existe déjà une méthode nommée {label}.",
  "Added {label} to {category}.": "{label} ajouté au format {category}.",
  "Default log amounts": "Quantités consignées par défaut",
  "Amount deducted per 1× session when you tap +1, press the global hotkey, or log in Custom sesh.":
    "La quantité déduite pour une séance 1× quand vous touchez +1, utilisez le raccourci global ou consignez dans Séance personnalisée.",
  "One packed bowl": "Un bol bien rempli",
  "One rolled joint": "Un joint roulé",
  "One blunt / wrap": "Un blunt / une feuille",
  "One pipe bowl": "Un bol de pipe",
  "One herb chamber": "Une chambre d'herbe",
  "One rig / e-rig dab": "Un dab au rig / e-rig",
  "One pen / straw load": "Une charge de stylo / paille",
  "One hash pipe / kettle": "Une pipe à hash / bouilloire",
  "One concentrate pad": "Un tampon de concentré",
  "One 510 cartridge pull": "Une bouffée de cartouche 510",
  "One AIO pull": "Une bouffée d'AIO",
  "One adapter pull": "Une bouffée à l'adaptateur",
  "One chew / serving": "Un bonbon / une portion",
  "One drink / serving": "Une boisson / une portion",
  "One capsule / softgel": "Une capsule / gélule",
  "One sublingual dropper": "Un compte-gouttes sublingual",
  "One RSO syringe dose": "Une dose de seringue de RSO",
  "Global hotkey": "Raccourci global",
  "Logs one hit from anywhere in Windows, even when TerpJar is in the tray.":
    "Consigne une bouffée de n'importe où dans Windows, même quand TerpJar est dans la zone de notification.",
  "Press a key combination…": "Appuyez sur une combinaison de touches…",
  Record: "Enregistrer",
  "Hotkey confirmation": "Confirmation du raccourci",
  "A brief Windows notification after hotkey and tray logs. Turn off for silent fullscreen gaming.":
    "Une brève notification Windows après une consignation par raccourci ou depuis la zone de notification. Désactivez-la pour jouer en plein écran sans interruption.",

  // Phone access
  "TerpJar listens only on {ip}, never your Wi-Fi. Your phone reaches it over Tailscale: through the App Hub, which signs it in for you, or straight to TerpJar's own private address with a one-time code.":
    "TerpJar n'écoute que sur {ip}, jamais sur votre Wi-Fi. Votre téléphone s'y connecte par Tailscale : en passant par l'App Hub, qui l'authentifie pour vous, ou directement à l'adresse privée de TerpJar avec un code à usage unique.",
  Tailscale: "Tailscale",
  "Checking…": "Vérification…",
  "Not installed": "Non installé",
  Connected: "Connecté",
  "Signed out": "Déconnecté",
  "Not responding": "Ne répond pas",
  Stopped: "Arrêté",
  Refresh: "Actualiser",
  "App Hub": "App Hub",
  "Running, and it started TerpJar.": "En marche, et c'est lui qui a démarré TerpJar.",
  "Running.": "En marche.",
  "On your phone, open the Hub and tap TerpJar. A phone paired with the Hub gets in without a code.":
    "Sur votre téléphone, ouvrez le Hub et touchez TerpJar. Un téléphone jumelé au Hub entre sans code.",
  "The Hub's phone address is closed right now; open it from the Hub.":
    "L'adresse du Hub pour le téléphone est fermée en ce moment; ouvrez-la à partir du Hub.",
  "The Hub started TerpJar but isn't answering now.": "Le Hub a démarré TerpJar, mais ne répond plus.",
  "Not running. Start the Tailscale App Hub to reach every app from one address with one sign-in.":
    "À l'arrêt. Démarrez le Tailscale App Hub pour accéder à toutes vos applications à partir d'une seule adresse, avec une seule connexion.",
  "Turn on MagicDNS and HTTPS in Tailscale": "Activez MagicDNS et HTTPS dans Tailscale",
  "Direct address": "Adresse directe",
  "The Hub opens this address when a phone asks for TerpJar and closes it afterwards.":
    "Le Hub ouvre cette adresse quand un téléphone demande TerpJar, puis la referme.",
  "TerpJar's own address, for reaching it without the Hub. It stays open while this is on.":
    "L'adresse propre à TerpJar, pour y accéder sans le Hub. Elle reste ouverte tant que cette option est activée.",
  "Another app is already using this port.": "Une autre application utilise déjà ce port.",
  "Local server: {address}": "Serveur local : {address}",
  "{url} (closed)": "{url} (fermée)",
  Closed: "Fermée",
  "Updating…": "Mise à jour…",
  "Turn off": "Désactiver",
  "Turn on": "Activer",
  "TerpJar's own private address is open.": "L'adresse privée de TerpJar est ouverte.",
  "TerpJar's own private address is closed.": "L'adresse privée de TerpJar est fermée.",
  "Failed to toggle Tailscale access.": "Impossible de modifier l'accès Tailscale.",
  "Account lock": "Verrou de compte",
  "Only this Tailscale login can open TerpJar, through the Hub or directly. Left empty, it is this PC's own login.":
    "Seul ce compte Tailscale peut ouvrir TerpJar, par le Hub ou directement. Laissé vide, c'est le compte de cet ordinateur.",
  "you@example.com": "vous@exemple.com",
  "Pair a phone directly": "Jumeler un téléphone directement",
  "Only needed without the Hub. Scan the code with the phone's camera, or open the direct address and type it.":
    "Nécessaire seulement sans le Hub. Balayez le code avec l'appareil photo du téléphone, ou ouvrez l'adresse directe et tapez-le.",
  "Scan the code with the phone's camera, or open the direct address and type the code.":
    "Balayez le code avec l'appareil photo du téléphone, ou ouvrez l'adresse directe et tapez le code.",
  "New code": "Nouveau code",
  "Show pairing code": "Afficher le code de jumelage",
  "Could not generate a pairing code.": "Impossible de générer un code de jumelage.",
  "QR code to pair a phone": "Code QR pour jumeler un téléphone",
  "One-time code": "Code à usage unique",
  "Copy code": "Copier le code",
  "Expires in {time}": "Expire dans {time}",
  "Signed-in devices {count}": "Appareils connectés {count}",
  "Sign out all": "Tout déconnecter",
  "Sign out all {n} devices? Each one signs in again through the Hub, or with a new pairing code.":
    "Déconnecter les {n} appareils? Chacun se reconnectera par le Hub ou avec un nouveau code de jumelage.",
  "All devices signed out.": "Tous les appareils sont déconnectés.",
  "No phone has signed in yet.": "Aucun téléphone ne s'est encore connecté.",
  "last active {when}": "dernière activité : {when}",
  "Sign out": "Déconnecter",
  "Device signed out.": "Appareil déconnecté.",
  "Revoke failed.": "Échec de la déconnexion.",
  "You're connected privately to your PC through Tailscale. Host security settings can only be changed on the PC.":
    "Vous êtes connecté en privé à votre ordinateur par Tailscale. Les réglages de sécurité de l'hôte ne se modifient que sur l'ordinateur.",
  "This phone": "Ce téléphone",
  "Signs this phone out. Come back through the Hub, or with a new pairing code.":
    "Déconnecte ce téléphone. Revenez par le Hub ou avec un nouveau code de jumelage.",
  "Sign this phone out of TerpJar?": "Déconnecter ce téléphone de TerpJar?",
  "Sign out this phone": "Déconnecter ce téléphone",

  // Data & backup
  "Data folder": "Dossier de données",
  "Your database and photos live here, on this PC only.":
    "Votre base de données et vos photos se trouvent ici, sur cet ordinateur seulement.",
  "Copy path": "Copier le chemin",
  "Couldn't copy that. Select it and copy by hand.": "Copie impossible. Sélectionnez le texte et copiez-le à la main.",
  "Back up": "Sauvegarder",
  "A JSON file with every buy, hit, review and setting, or a CSV of hits for spreadsheets. Photos are not inside it: they stay in the photos folder of your data folder.":
    "Un fichier JSON contenant tous les achats, bouffées, évaluations et réglages, ou un CSV des bouffées pour les tableurs. Les photos n'y sont pas\u00a0: elles restent dans le dossier photos de votre dossier de données.",
  "Export JSON": "Exporter en JSON",
  "Export hits CSV": "Exporter les bouffées en CSV",
  "Exported {kind} backup.": "Sauvegarde {kind} exportée.",
  "Export failed.": "Échec de l'exportation.",
  "Imports a TerpJar JSON backup into this PC. To bring photos along, copy the photos folder into the data folder first.":
    "Importe une sauvegarde JSON de TerpJar sur cet ordinateur. Pour conserver les photos, copiez d'abord le dossier photos dans le dossier de données.",
  "Import JSON…": "Importer un JSON…",
  "Import failed.": "Échec de l'importation.",
  "Sample data pack": "Jeu de données d'exemple",
  "Loads a full demo set of strains, flower jars, concentrates, vape carts, ingestibles, reviews, and sessions so you can test every feature.":
    "Charge un jeu de démonstration complet (variétés, bocaux de fleur, concentrés, cartouches, ingérables, évaluations et séances) pour essayer toutes les fonctions.",
  "Working…": "En cours…",
  "Load sample data…": "Charger les données d'exemple…",
  "Load the TerpJar sample data pack? This imports sample strains, flower jars, rosin, vape carts, ingestibles, reviews, and sessions so you can test every feature.":
    "Charger le jeu de données d'exemple de TerpJar? Il importe des variétés, des bocaux de fleur, du rosin, des cartouches, des ingérables, des évaluations et des séances d'exemple pour essayer toutes les fonctions.",
  "Sample data loaded ({details})": "Données d'exemple chargées ({details})",
  "Could not load sample data.": "Impossible de charger les données d'exemple.",
  "Clear stash & history": "Effacer la réserve et l'historique",
  "Wipes all jars, strains, reviews, notes, and logged sessions on this PC (handy after testing sample data). Settings and paired devices stay intact.":
    "Efface tous les bocaux, variétés, évaluations, notes et séances consignées sur cet ordinateur (pratique après avoir essayé les données d'exemple). Les réglages et les appareils jumelés sont conservés.",
  "Clear all data…": "Effacer toutes les données…",
  "Clear every jar, strain, review, check-in, note, and logged session on this PC? Your settings and paired devices stay intact. This cannot be undone.":
    "Effacer tous les bocaux, variétés, évaluations, suivis, notes et séances consignées sur cet ordinateur? Vos réglages et vos appareils jumelés sont conservés. Cette action est irréversible.",
  "All stash and session data cleared.": "Toutes les données de réserve et de séances ont été effacées.",
  "Could not clear data.": "Impossible d'effacer les données.",
  "Display preferences": "Préférences d'affichage",
  "Puts theme, accent, text size and every other choice on this device back to the defaults. Your language and your data aren't touched.":
    "Rétablit le thème, l'accent, la taille du texte et tous les autres choix de cet appareil aux valeurs par défaut. Votre langue et vos données ne sont pas touchées.",
  "Reset display preferences on this device?": "Réinitialiser les préférences d'affichage de cet appareil?",
  "Reset this device": "Réinitialiser cet appareil",

  // About & shortcuts
  Version: "Version",
  "Your data stays in the data folder on the PC, across updates.":
    "Vos données restent dans le dossier de données de l'ordinateur d'une mise à jour à l'autre.",
  "Switch screens: Today, Jars, Library, Terpenes, Insights, Settings":
    "Changer d'écran : Aujourd'hui, Bocaux, Bibliothèque, Terpènes, Analyses, Réglages",
  "Search on Jars and Library": "Rechercher dans Bocaux et Bibliothèque",
  Esc: "Échap",
  "Clear a search or close a dialog": "Effacer une recherche ou fermer une boîte de dialogue",
  "Ctrl + Enter": "Ctrl + Entrée",
  "Save dialogs and submit journal notes or first impressions in Library":
    "Enregistrer les boîtes de dialogue et soumettre les notes de journal ou les premières impressions dans Bibliothèque",
  "Log one hit from anywhere (global hotkey)": "Consigner une bouffée de n'importe où (raccourci global)",
};

export default fr;
