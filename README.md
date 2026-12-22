# FATUM — Dashboard & Calendarizzazione 2026–2027

Dashboard statica per GitHub Pages dedicata alla gestione della calendarizzazione mensile, degli striscioni, delle formazioni, degli eventi e delle disponibilità del gruppo **FATUM**.

## Funzionalità
- **Gestione Utenti & Ruoli (Super User + Solo Lettura)**:
  - **Super User**: accesso completo per modificare attività, temi mensili, disponibilità, gestire gli utenti e pubblicare gli aggiornamenti su GitHub.
  - **Lettori (Solo lettura)**: credenziali dedicate (individuali o condivise) con cifratura a busta separata; possono consultare tutte le viste e i dettagli, senza poter modificare nulla né accedere alla gestione utenti o ai token GitHub.
  - **Privacy nel repository pubblico**: nessun nome utente, nome reale o dato operativo viene salvato in chiaro nel file cifrato `data.enc.json` / `seed.js`.
  - **Revoca sicura**: disabilitando o eliminando un lettore, la chiave di cifratura dei dati (DEK) viene ruotata automaticamente.
  - **Compatibilità retroattiva**: al primo accesso con la vecchia password unica si entra come Super User e si può attivare il sistema multi-utente v2 dal pulsante **Gestione Utenti** (scudo in alto a destra) senza perdere alcun dato.
- **Vista Lista & Mesi / Categorie**: attività organizzate per mese (con tema mensile modificabile) o per categoria (*Striscioni*, *Manifesti*, *Formazione*, *Eventi & Iniziative*, *Comunicazione & Social*, *Organizzazione & Logistica*), con ricerca e filtri.
- **Vista Calendario interattiva**: griglia mensile con le date fissate e pannello laterale per le attività del mese ancora senza data; per il Super User cliccando un giorno si aggiunge subito una nuova attività, mentre per i lettori si apre la scheda dettagli in sola lettura.
- **Galleria Striscioni & Frasi**: panoramica dedicata a tutte le citazioni e agli striscioni programmati.
- **Scheda 6 Dicembre & Disponibilità**: riepilogo modificabile dal Super User e consultabile dai lettori.
- **Modifica completa e salvataggio (Super User)**:
  - Salvataggio automatico locale (`localStorage`) su ogni modifica.
  - Esportazione / importazione in formato **JSON**, esportazione in **Markdown (`.md`)**, e download diretto di `data.enc.json` / `seed.js` (v2).
  - **Sincronizzazione su GitHub**: il solo Super User inserisce il proprio *Fine-grained Personal Access Token* (permesso `Contents: Read and write` sul repository) per pubblicare `data.enc.json` nel repo e distribuire automaticamente dati e accessi a tutti i lettori.
