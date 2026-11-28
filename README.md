# FATUM — Dashboard & Calendarizzazione 2026–2027

Dashboard statica per GitHub Pages dedicata alla gestione della calendarizzazione mensile, degli striscioni, delle formazioni, degli eventi e delle disponibilità del gruppo **FATUM**.

## Funzionalità
- **Accesso protetto da password**: schermata di blocco all'avvio; i dati di base sono archiviati in forma cifrata nel repository.
- **Vista Lista & Mesi / Categorie**: attività organizzate per mese (con tema mensile modificabile) o per categoria (*Striscioni*, *Manifesti*, *Formazione*, *Eventi & Iniziative*, *Comunicazione & Social*, *Organizzazione & Logistica*), con ricerca e filtri.
- **Vista Calendario interattiva**: griglia mensile con le date fissate e pannello laterale per le attività del mese ancora senza data; cliccando un giorno si aggiunge subito una nuova attività in quella data.
- **Galleria Striscioni & Frasi**: panoramica dedicata a tutte le citazioni e agli striscioni programmati.
- **Scheda 6 Dicembre & Disponibilità**: riepilogo modificabile delle risposte dei militanti.
- **Modifica completa e salvataggio**:
  - Salvataggio automatico locale (`localStorage`) su ogni modifica.
  - Esportazione / importazione in formato **JSON** ed esportazione in **Markdown (`.md`)**.
  - **Sincronizzazione opzionale su GitHub**: nelle impostazioni è possibile inserire un *Fine-grained Personal Access Token* (permesso `Contents: Read and write` sul repository) per salvare automaticamente il file cifrato `data.enc.json` nel repo e condividere gli aggiornamenti con tutto il gruppo.
