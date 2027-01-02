# Scountrini — guida rapida per i capi

## La prima volta

Prima di tutto comunica a chi gestisce la cartella **la tua email** (va bene qualsiasi indirizzo, anche Gmail): la cartella va condivisa proprio con quella.

**Android e computer** — apri il **link di invito** e tocca **Accedi** con la tua email: la cartella si collega da sola. Su Android poi installa l'app con il pulsante **Installa**, oppure dal menu ⋮ → _Aggiungi a schermata Home_ → _Installa_ (su Firefox: ⋮ → _Installa_).

**iPhone** — installa l'app _prima_ di accedere:

1. Apri il **link di invito** in Safari e tocca **Copia il link della cartella**.
2. Tocca _Condividi_ (su iOS 26 è nel menu ⋯) → **Aggiungi alla schermata Home**.
3. Apri Scountrini dall'icona nella Home, **incolla** il link copiato al passo 1 → **Accedi** con la tua email.

Infine scrivi il tuo **nome** e scegli la tua **branca** → **Inizia**.

In _Impostazioni → Il tuo dispositivo_ trovi un controllo che ti dice se manca qualcosa (accesso, permesso sulla cartella, installazione…).

## Archiviare uno scontrino

1. **Scatta foto**, oppure **Galleria** (su Android anche **File**). Dal computer puoi anche incollare una foto con **Incolla** (o Ctrl+V) o trascinarla nella pagina. Meglio su un fondo scuro e con buona luce.
2. Controlla gli angoli gialli: se serve trascinali sui bordi dello scontrino → **Avanti**.
3. Guarda l'anteprima migliorata. Di solito va già bene così; se serve, sposta **Intensità** (**Auto** la riporta al livello giusto) → **Conferma**.
4. Scontrino lungo? Aggiungi altre foto con **Scatta**, facendo in modo che le parti si sovrappongano un po': l'app le unisce in un'unica immagine.
5. Controlla **importo**, **esercente**, **data** e **branca**. Una stellina ✦ accanto al nome del campo indica che il valore è stato letto dallo scontrino. In **Altri dettagli** trovi l'ora, l'anno associativo e chi registra.
6. **Registra**. Fatto!

Se non c'è campo nessun problema: lo scontrino resta sul telefono e viene caricato appena torna la rete (basta riaprire l'app).

## Registro

Nella scheda **Registro** vedi ogni scontrino:

- ✓ **Registrato**: è su OneDrive, puoi cancellare la foto dalla galleria.
- **In coda**: verrà caricato appena possibile.
- **Errore**: c'è scritto il motivo; tocca **Riprova**.
- **Da controllare**: su OneDrive c'è già uno scontrino con la stessa data, ora ed esercente ma un'immagine diversa. Tocca **Controlla**: vedi le due immagini e scegli se è lo stesso (non viene caricato), se correggere i dati o se caricarlo come copia. Il file già presente non viene mai sostituito.

## Cose utili

- La **branca** resta quella scelta finché non la cambi.
- Su **Firefox**, alla prima apertura tocca **Abilita**: così gli scontrini salvati sul telefono non vengono cancellati. Se l'hai saltato, lo trovi in _Impostazioni → Il tuo dispositivo_.
- Su **Firefox per Android** c'è un solo pulsante, **Aggiungi foto**: Firefox poi chiede se usare la fotocamera o i file. Con **Chrome** hai pulsanti separati e puoi scegliere da Google Foto.
- L'**anno associativo** (dal 1° ottobre al 30 settembre) si calcola dalla data dello scontrino; se archivi in ritardo puoi cambiarlo in _Altri dettagli_.
- Se compare **"Accedi di nuovo"**, tocca **Accedi**: gli scontrini in coda non si perdono.
- **"Non hai accesso"**: la cartella non è condivisa con l'account con cui hai fatto l'accesso. Tocca **Richiedi accesso su OneDrive**: si apre la cartella su OneDrive, dove tocchi _Richiedi accesso_ e il proprietario della cartella riceve la richiesta da approvare. Su OneDrive devi risultare con lo stesso indirizzo. Se la cartella è stata condivisa con un altro tuo account, tocca **Cambia account**.
- Altri consigli (foto, scontrini lunghi, problemi) sono in _Impostazioni → Aiuto_.
- Errori nei nomi o nelle cartelle si correggono direttamente su OneDrive: l'app serve solo a fotografare e archiviare.

## Spese

Ogni scontrino registrato aggiunge una riga a un file Excel, uno per anno associativo. Serve a controllare le spese salvate: non è il rendiconto ufficiale del gruppo.

Per aprirlo tocca **Spese** accanto a una spesa nel **Registro**, oppure **Apri le spese** nelle _Impostazioni_. Lo trovi anche su OneDrive, ad esempio **2026-2027 → Spese 2026-2027.xlsx**. Chi può modificare l’archivio può modificare anche il file.

- **Ogni branca ha il suo foglio**, con una riga per spesa: data, esercente, descrizione, importo e il link allo scontrino.
- **Per trovare uno scontrino**, filtra per data, esercente o descrizione e scegli **Apri** nella colonna **Scontrino**.
- **Per correggere una spesa**, modifica la cifra nella colonna **Importo**. La correzione riguarda solo il file Excel.

Puoi aggiungere colonne e scrivere note a lato della tabella. Lascia libera la riga subito sotto per il prossimo scontrino. Mantieni i nomi dei fogli e delle colonne e lascia disattivata la riga dei totali. Le due colonne nascoste servono a evitare doppioni.

Nella cartella dell’anno trovi anche **Scountrini-spese.json**. Serve a tutti i capi per aggiornare lo stesso file Excel, anche se cambia nome. Lascia entrambi i file nella cartella dell’anno e non modificare il file JSON.

Se lo scontrino è in archivio ma la spesa manca nel file Excel, usa **Riprova** nel Registro. Non caricare di nuovo lo scontrino.
