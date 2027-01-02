# Scountrini — guida rapida per i capi

## La prima volta

Prima di iniziare, comunica a chi gestisce la cartella **l'email che usi per accedere** (va bene qualsiasi indirizzo, anche Gmail): la cartella su OneDrive va condivisa proprio con quella.

### Android e computer
1. Apri il **link di invito** e tocca **Accedi** con la tua email: la cartella si collega da sola.
2. Su Android, installa l'app con il pulsante **Installa** (oppure dal menu ⋮ → *Aggiungi a schermata Home* → *Installa*; su Firefox: ⋮ → *Installa*).

### iPhone
Su iPhone installa l'app **prima** di accedere, altrimenti Safari non condivide i dati con l'app installata:

1. Apri il **link di invito** in Safari e tocca **Copia il link della cartella**.
2. Tocca *Condividi* (su iOS 26 è nel menu ⋯) → **Aggiungi alla schermata Home**.
3. Apri Scountrini dall'icona sulla Home, tocca **Incolla** per inserire il link copiato → **Accedi** con la tua email.

Al primo accesso scrivi il tuo **nome**, scegli la tua **branca** e tocca **Inizia**.  
*(Su Firefox, quando te lo chiede, tocca **Abilita** per evitare che il browser cancelli gli scontrini salvati in locale.)*

In *Impostazioni → Il tuo dispositivo* trovi un controllo rapido che verifica se è tutto a posto (accesso, permessi sulla cartella, installazione).

---

## Archiviare uno scontrino

1. Tocca **Scatta foto** o **Galleria** (su Android anche **File**; su Firefox per Android c'è un solo pulsante **Aggiungi foto** che poi fa scegliere; da computer puoi anche usare **Incolla** / `Ctrl+V` o trascinare l'immagine). Meglio fotografare su un fondo scuro e con buona luce.
2. Controlla gli angoli gialli e spostali se serve → **Avanti**.
3. Controlla l'anteprima migliorata. Di solito va già bene così; se serve regola **Intensità** (**Auto** torna al livello consigliato) → **Conferma**.
4. **Scontrino lungo?** Aggiungi altre foto con **Scatta** sovrapponendo un po' ogni pezzo: l'app le unisce in un'unica immagine.
5. Verifica **importo**, **esercente**, **data** e **branca**. La stellina `✦` indica i campi letti dallo scontrino. In **Altri dettagli** trovi ora, anno associativo e chi registra.
6. Tocca **Registra**.

Senza rete non c'è problema: lo scontrino resta salvato sul telefono e parte appena torna la connessione (basta riaprire l'app).

---

## Il Registro

Nella scheda **Registro** vedi lo stato di ogni scontrino:

- **✓ Registrato:** è su OneDrive, puoi eliminare la foto dalla galleria.
- **In coda:** verrà caricato appena possibile.
- **Errore:** indica il motivo; tocca **Riprova**.
- **Da controllare:** su OneDrive esiste già un file con stessa data, ora ed esercente ma immagine diversa. Tocca **Controlla** per confrontarli affiancati e scegliere se è lo stesso (non viene caricato), se correggere i dati o se salvarlo come copia. Il file già presente non viene mai sovrascritto.

---

## Il file Excel delle spese

Ogni scontrino registrato aggiunge una riga a un file Excel per l'anno associativo in corso (es. `2026-2027 → Spese 2026-2027.xlsx`). Serve a controllare le spese archiviate e non sostituisce il rendiconto ufficiale del gruppo.

Puoi aprirlo toccando **Spese** accanto a una voce nel **Registro**, da *Impostazioni → Apri le spese*, oppure direttamente su OneDrive.

- **Un foglio per branca**, con data, esercente, descrizione, importo e link diretto allo scontrino.
- **Per cercare uno scontrino:** filtra per data, esercente o descrizione e tocca **Apri** nella colonna **Scontrino**.
- **Per correggere un importo:** modificalo direttamente nella colonna **Importo** (la modifica vale solo sul file Excel).

> **Cosa non modificare su Excel e OneDrive**
> - Puoi aggiungere note o colonne **a lato** della tabella, ma lascia libera la riga subito sotto per i prossimi scontrini.
> - Non rinominare i fogli o le intestazioni, non attivare la riga dei totali di Excel e non toccare le due colonne nascoste (servono a evitare doppioni).
> - Nella cartella dell'anno c'è anche `Scountrini-spese.json`: permette a tutti i capi di aggiornare lo stesso file anche se viene rinominato. Non spostarlo e non modificarlo.

Se uno scontrino è già su OneDrive ma manca nel file Excel, tocca **Riprova** nel Registro invece di ricaricarlo.

---

## Domande rapide e problemi comuni

- **Devo scegliere la branca ogni volta?** No, resta memorizzata finché non la cambi.
- **Sto archiviando uno scontrino dell'anno scorso.** L'anno associativo (1° ottobre – 30 settembre) viene calcolato dalla data dello scontrino, ma puoi cambiarlo in **Altri dettagli**.
- **Compare "Accedi di nuovo".** Tocca **Accedi**: gli scontrini in coda non si perdono.
- **Compare "Non hai accesso".** La cartella non è condivisa con l'account con cui hai fatto l'accesso. Tocca **Richiedi accesso su OneDrive** (controllando di essere collegato su OneDrive con lo stesso indirizzo) così il proprietario può approvarti, oppure tocca **Cambia account** se la cartella era condivisa con un'altra tua email.
- **Ho sbagliato il nome o la cartella di uno scontrino già caricato.** Correggilo direttamente su OneDrive: l'app serve solo a fotografare e archiviare.
- **Altri dubbi?** In *Impostazioni → Aiuto* trovi consigli su foto, scontrini lunghi e soluzioni ai problemi più frequenti.