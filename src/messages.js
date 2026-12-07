// -----------------------------------------------------------------------------
// Texts sent from the container (feature names, action messages, widget
// contents, scene outputs), in the four languages of the Gladys interface.
// Entries are strings or functions of one parameter object. German says "du",
// Spanish "usted". Brand, line, stop and destination names never translate:
// they are shown as TMB writes them, in Catalan.
// -----------------------------------------------------------------------------

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

// Feature names (frozen when the device is created, in the configured language).
export const NAMES = {
  en: { next: 'Next arrival', following: 'Following arrival', line: 'Line and destination' },
  fr: { next: 'Prochain passage', following: 'Passage suivant', line: 'Ligne et destination' },
  de: { next: 'Nächste Ankunft', following: 'Übernächste Ankunft', line: 'Linie und Ziel' },
  es: { next: 'Próxima llegada', following: 'Llegada siguiente', line: 'Línea y destino' },
};

export const MODE_NAMES = {
  en: { bus: 'Bus', metro: 'Metro' },
  fr: { bus: 'Bus', metro: 'Métro' },
  de: { bus: 'Bus', metro: 'U-Bahn' },
  es: { bus: 'Autobús', metro: 'Metro' },
};

export const TEXT = {
  en: {
    credentialsMissing: 'Enter your TMB app_id and app_key in the configuration.',
    credentialsRefused: 'TMB refuses the app_id and app_key: check them in the configuration.',
    quota: ({ minutes }) =>
      `TMB answers "too many requests": no request for ${minutes} min. Read less often or watch fewer stops.`,
    serviceDown: ({ error }) => `TMB cannot be reached (${error}). Try again in a moment.`,
    searchNeedText: 'Type a stop or station name, or its code, e.g. Catalunya.',
    searchNone: ({ query }) => `No bus stop or metro station matches "${query}".`,
    searchFound: ({ count, shown }) =>
      count > shown ? `${count} found, the first ${shown}:` : `${count} found:`,
    searchHint: 'To watch one, copy its code (in brackets) into "Add a stop".',
    addNeedMode: 'Choose bus stop or metro station.',
    addUnknown: ({ query }) => `TMB knows no such stop or station: "${query}".`,
    addAmbiguous: 'Several match: use the code of the one you want.',
    addUnknownLines: ({ lines, available }) =>
      `Line(s) not serving this station: ${lines}. Lines: ${available}.`,
    noteLines: ({ lines, available }) =>
      `Note: no ${lines} announced right now (lines announced: ${available}).`,
    noteDirection: ({ direction, available }) =>
      `Note: nothing towards "${direction}" right now (destinations: ${available}).`,
    added: ({ name }) => `${name} added.
Open the Discover tab to create its device.`,
    alreadyWatched: ({ name }) => `${name} is already watched with these filters.`,
    tooMany: ({ max }) => `You already watch ${max} stops, the maximum.`,
    removed: ({ name }) => `${name} is no longer watched. Delete its device in Gladys if you wish.`,
    removeUnknown: ({ query }) => `No watched stop matches "${query}".`,
    removeAmbiguous:
      'Several watched stops match: use the full name shown by "Show what is watched".',
    statusNone: 'No stop watched yet: use "Find a stop" then "Add a stop".',
    statusHeader: ({ count }) => `Watched stops: ${count}`,
    statusCreated: 'device created',
    statusNotCreated: 'device not created yet (Discover tab)',
    statusRefreshed: ({ age }) => `Last read from TMB: ${age} min ago.`,
    statusNeverRefreshed: 'Not read from TMB yet (only the created devices are read).',
    statusPaused: ({ time }) => `Nothing announced soon: next read at ${time}.`,
    statusError: ({ error }) => `Last error: ${error}`,
    statusUsage: ({ count }) => `Requests to TMB today: ${count}.`,
    now: 'now',
    in: ({ minutes }) => `in ${minutes} min`,
    inTwo: ({ first, second }) => `in ${first} and ${second} min`,
    nowThen: ({ second }) => `now, then in ${second} min`,
    sentence: ({ line, destination, stop, when }) =>
      `${line} to ${destination} at ${stop}: ${when}`,
    noArrival: 'No arrival announced',
    nothingAt: ({ stop }) => `${stop}: no arrival announced.`,
    pickStop: 'Choose a stop in the widget settings.',
    loading: 'Arrivals are being read…',
    gone: 'This stop is no longer watched.',
    legend: 'Minutes to wait · predicted time (TMB real time).',
    unavailable: 'Arrivals not available yet, try again in a minute.',
  },
  fr: {
    credentialsMissing: 'Saisissez votre app_id et votre app_key TMB dans la configuration.',
    credentialsRefused: "TMB refuse l'app_id et l'app_key : vérifiez-les dans la configuration.",
    quota: ({ minutes }) =>
      `TMB répond « trop de requêtes » : aucune requête pendant ${minutes} min. Lisez moins souvent ou suivez moins d'arrêts.`,
    serviceDown: ({ error }) => `TMB est injoignable (${error}). Réessayez dans un moment.`,
    searchNeedText: "Saisissez un nom d'arrêt ou de station, ou son code, par exemple Catalunya.",
    searchNone: ({ query }) =>
      `Aucun arrêt de bus ni station de métro ne correspond à « ${query} ».`,
    searchFound: ({ count, shown }) =>
      count > shown ? `${count} trouvé(s), les ${shown} premiers :` : `${count} trouvé(s) :`,
    searchHint: 'Pour en suivre un, copiez son code (entre crochets) dans « Ajouter un arrêt ».',
    addNeedMode: 'Choisissez arrêt de bus ou station de métro.',
    addUnknown: ({ query }) => `TMB ne connaît aucun arrêt ni station « ${query} ».`,
    addAmbiguous: 'Plusieurs correspondent : utilisez le code de celui que vous voulez.',
    addUnknownLines: ({ lines, available }) =>
      `Ligne(s) qui ne desservent pas cette station : ${lines}. Lignes : ${available}.`,
    noteLines: ({ lines, available }) =>
      `À noter : aucun ${lines} annoncé pour l'instant (lignes annoncées : ${available}).`,
    noteDirection: ({ direction, available }) =>
      `À noter : rien vers « ${direction} » pour l'instant (destinations : ${available}).`,
    added: ({ name }) => `${name} ajouté.
Ouvrez l'onglet Découverte pour créer son appareil.`,
    alreadyWatched: ({ name }) => `${name} est déjà suivi avec ces filtres.`,
    tooMany: ({ max }) => `Vous suivez déjà ${max} arrêts, le maximum.`,
    removed: ({ name }) =>
      `${name} n'est plus suivi. Supprimez son appareil dans Gladys si vous le souhaitez.`,
    removeUnknown: ({ query }) => `Aucun arrêt suivi ne correspond à « ${query} ».`,
    removeAmbiguous:
      'Plusieurs arrêts suivis correspondent : utilisez le nom complet donné par « Voir ce qui est suivi ».',
    statusNone: 'Aucun arrêt suivi : utilisez « Chercher un arrêt » puis « Ajouter un arrêt ».',
    statusHeader: ({ count }) => `Arrêts suivis : ${count}`,
    statusCreated: 'appareil créé',
    statusNotCreated: 'appareil pas encore créé (onglet Découverte)',
    statusRefreshed: ({ age }) => `Dernière lecture chez TMB : il y a ${age} min.`,
    statusNeverRefreshed: 'Pas encore lu chez TMB (seuls les appareils créés sont lus).',
    statusPaused: ({ time }) => `Rien d'annoncé bientôt : prochaine lecture à ${time}.`,
    statusError: ({ error }) => `Dernière erreur : ${error}`,
    statusUsage: ({ count }) => `Requêtes envoyées à TMB aujourd'hui : ${count}.`,
    now: 'maintenant',
    in: ({ minutes }) => `dans ${minutes} min`,
    inTwo: ({ first, second }) => `dans ${first} et ${second} min`,
    nowThen: ({ second }) => `maintenant, puis dans ${second} min`,
    sentence: ({ line, destination, stop, when }) =>
      `${line} vers ${destination} à ${stop} : ${when}`,
    noArrival: 'Aucun passage annoncé',
    nothingAt: ({ stop }) => `${stop} : aucun passage annoncé.`,
    pickStop: 'Choisissez un arrêt dans les réglages du widget.',
    loading: 'Lecture des passages en cours…',
    gone: "Cet arrêt n'est plus suivi.",
    legend: "Minutes d'attente · heure prévue (temps réel TMB).",
    unavailable: 'Passages pas encore disponibles, réessayez dans une minute.',
  },
  de: {
    credentialsMissing: 'Gib deine TMB-app_id und deinen app_key in der Konfiguration ein.',
    credentialsRefused: 'TMB lehnt app_id und app_key ab: prüfe sie in der Konfiguration.',
    quota: ({ minutes }) =>
      `TMB meldet „zu viele Anfragen“: ${minutes} Min. keine Anfrage. Lies seltener oder verfolge weniger Haltestellen.`,
    serviceDown: ({ error }) =>
      `TMB ist nicht erreichbar (${error}). Versuch es gleich noch einmal.`,
    searchNeedText:
      'Gib den Namen einer Haltestelle oder Station ein oder ihren Code, z. B. Catalunya.',
    searchNone: ({ query }) => `Keine Bushaltestelle und keine U-Bahn-Station passt zu „${query}“.`,
    searchFound: ({ count, shown }) =>
      count > shown ? `${count} gefunden, die ersten ${shown}:` : `${count} gefunden:`,
    searchHint:
      'Um eine zu verfolgen, kopiere ihren Code (in Klammern) in „Haltestelle hinzufügen“.',
    addNeedMode: 'Wähle Bushaltestelle oder U-Bahn-Station.',
    addUnknown: ({ query }) => `TMB kennt keine solche Haltestelle oder Station: „${query}“.`,
    addAmbiguous: 'Mehrere passen: nimm den Code der gewünschten.',
    addUnknownLines: ({ lines, available }) =>
      `Linie(n), die diese Station nicht bedienen: ${lines}. Linien: ${available}.`,
    noteLines: ({ lines, available }) =>
      `Hinweis: gerade kein ${lines} angekündigt (angekündigte Linien: ${available}).`,
    noteDirection: ({ direction, available }) =>
      `Hinweis: gerade nichts Richtung „${direction}“ (Ziele: ${available}).`,
    added: ({ name }) => `${name} hinzugefügt.
Öffne den Tab „Entdecken“, um das Gerät anzulegen.`,
    alreadyWatched: ({ name }) => `${name} wird mit diesen Filtern schon verfolgt.`,
    tooMany: ({ max }) => `Du verfolgst schon ${max} Haltestellen, das Maximum.`,
    removed: ({ name }) =>
      `${name} wird nicht mehr verfolgt. Lösche das Gerät in Gladys, wenn du willst.`,
    removeUnknown: ({ query }) => `Keine verfolgte Haltestelle passt zu „${query}“.`,
    removeAmbiguous:
      'Mehrere verfolgte Haltestellen passen: nimm den vollen Namen aus „Verfolgte anzeigen“.',
    statusNone:
      'Noch keine Haltestelle verfolgt: nutze „Haltestelle suchen“ und dann „Haltestelle hinzufügen“.',
    statusHeader: ({ count }) => `Verfolgte Haltestellen: ${count}`,
    statusCreated: 'Gerät angelegt',
    statusNotCreated: 'Gerät noch nicht angelegt (Tab „Entdecken“)',
    statusRefreshed: ({ age }) => `Zuletzt bei TMB gelesen: vor ${age} Min.`,
    statusNeverRefreshed: 'Noch nicht bei TMB gelesen (nur angelegte Geräte werden gelesen).',
    statusPaused: ({ time }) => `Bald nichts angekündigt: nächstes Lesen um ${time}.`,
    statusError: ({ error }) => `Letzter Fehler: ${error}`,
    statusUsage: ({ count }) => `Anfragen an TMB heute: ${count}.`,
    now: 'jetzt',
    in: ({ minutes }) => `in ${minutes} Min.`,
    inTwo: ({ first, second }) => `in ${first} und ${second} Min.`,
    nowThen: ({ second }) => `jetzt, dann in ${second} Min.`,
    sentence: ({ line, destination, stop, when }) =>
      `${line} nach ${destination} ab ${stop}: ${when}`,
    noArrival: 'Keine Ankunft angekündigt',
    nothingAt: ({ stop }) => `${stop}: keine Ankunft angekündigt.`,
    pickStop: 'Wähle eine Haltestelle in den Widget-Einstellungen.',
    loading: 'Ankünfte werden gelesen…',
    gone: 'Diese Haltestelle wird nicht mehr verfolgt.',
    legend: 'Minuten Wartezeit · erwartete Uhrzeit (TMB-Echtzeit).',
    unavailable: 'Ankünfte noch nicht verfügbar, versuch es in einer Minute.',
  },
  es: {
    credentialsMissing: 'Introduzca su app_id y su app_key de TMB en la configuración.',
    credentialsRefused: 'TMB rechaza el app_id y el app_key: compruébelos en la configuración.',
    quota: ({ minutes }) =>
      `TMB responde «demasiadas peticiones»: ninguna petición durante ${minutes} min. Lea con menos frecuencia o siga menos paradas.`,
    serviceDown: ({ error }) =>
      `No se puede contactar con TMB (${error}). Vuelva a intentarlo en un momento.`,
    searchNeedText: 'Escriba el nombre de una parada o estación, o su código, p. ej. Catalunya.',
    searchNone: ({ query }) =>
      `Ninguna parada de autobús ni estación de metro coincide con «${query}».`,
    searchFound: ({ count, shown }) =>
      count > shown ? `${count} encontradas, las ${shown} primeras:` : `${count} encontradas:`,
    searchHint: 'Para seguir una, copie su código (entre corchetes) en «Añadir una parada».',
    addNeedMode: 'Elija parada de autobús o estación de metro.',
    addUnknown: ({ query }) => `TMB no conoce ninguna parada ni estación «${query}».`,
    addAmbiguous: 'Varias coinciden: use el código de la que desea.',
    addUnknownLines: ({ lines, available }) =>
      `Línea(s) que no pasan por esta estación: ${lines}. Líneas: ${available}.`,
    noteLines: ({ lines, available }) =>
      `Nota: ningún ${lines} anunciado por ahora (líneas anunciadas: ${available}).`,
    noteDirection: ({ direction, available }) =>
      `Nota: nada hacia «${direction}» por ahora (destinos: ${available}).`,
    added: ({ name }) => `${name} añadida.
Abra la pestaña Descubrir para crear su dispositivo.`,
    alreadyWatched: ({ name }) => `${name} ya se sigue con estos filtros.`,
    tooMany: ({ max }) => `Ya sigue ${max} paradas, el máximo.`,
    removed: ({ name }) => `${name} ya no se sigue. Elimine su dispositivo en Gladys si lo desea.`,
    removeUnknown: ({ query }) => `Ninguna parada seguida coincide con «${query}».`,
    removeAmbiguous:
      'Varias paradas seguidas coinciden: use el nombre completo que da «Ver lo que se sigue».',
    statusNone: 'Ninguna parada seguida: use «Buscar una parada» y luego «Añadir una parada».',
    statusHeader: ({ count }) => `Paradas seguidas: ${count}`,
    statusCreated: 'dispositivo creado',
    statusNotCreated: 'dispositivo aún no creado (pestaña Descubrir)',
    statusRefreshed: ({ age }) => `Última lectura en TMB: hace ${age} min.`,
    statusNeverRefreshed: 'Aún no leído en TMB (solo se leen los dispositivos creados).',
    statusPaused: ({ time }) => `Nada anunciado pronto: próxima lectura a las ${time}.`,
    statusError: ({ error }) => `Último error: ${error}`,
    statusUsage: ({ count }) => `Peticiones a TMB hoy: ${count}.`,
    now: 'ahora',
    in: ({ minutes }) => `en ${minutes} min`,
    inTwo: ({ first, second }) => `en ${first} y ${second} min`,
    nowThen: ({ second }) => `ahora, luego en ${second} min`,
    sentence: ({ line, destination, stop, when }) =>
      `${line} hacia ${destination} en ${stop}: ${when}`,
    noArrival: 'Ninguna llegada anunciada',
    nothingAt: ({ stop }) => `${stop}: ninguna llegada anunciada.`,
    pickStop: 'Elija una parada en los ajustes del widget.',
    loading: 'Leyendo las llegadas…',
    gone: 'Esta parada ya no se sigue.',
    legend: 'Minutos de espera · hora prevista (tiempo real de TMB).',
    unavailable: 'Llegadas aún no disponibles, vuelva a intentarlo en un minuto.',
  },
};

/** A text of `table` in `language` (English when missing), rendered with `params`. */
export function say(table, language, key, params = {}) {
  const entry = table[language]?.[key] ?? table.en[key];
  return typeof entry === 'function' ? entry(params) : entry;
}

/** Every language of a text: a multi-language action message. */
export function sayAll(table, key, params = {}) {
  return Object.fromEntries(
    Object.keys(table).map((lang) => [lang, say(table, lang, key, params)]),
  );
}
