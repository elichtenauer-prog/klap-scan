# Klap Scan

La photo d'une page devient un document Word.

**Ouvrir l'appli : https://elichtenauer-prog.github.io/klap-scan/**

## Ce qu'elle fait

- Mode Livre : l'appli voit toute seule la page se tourner, scanne, fait un petit son, et on passe à la suivante. Une page ou les deux pages du livre ouvert, jusqu'à 600 pages par document
- Photo ou import de photos et PDF, plusieurs pages par document
- Cadrage et redressement automatiques, rendu net, signature au doigt
- Lecture du texte sur l'appareil (français, allemand, anglais, italien, espagnol, portugais, et allemand gothique imprimé), mots douteux surlignés
- Mise en page d'origine gardée dans le Word : place du texte, colonnes, tableaux, tampons, photos et signatures. Se coupe dans les Réglages
- Export Word, PDF cherchable, Excel pour les tableaux, texte et photos
- Titre, type, date, échéance et IBAN repérés automatiquement

Les photos et les textes restent sur l'appareil. Le moteur de lecture est livré avec l'appli (dossier `lib`) et marche aussi sans connexion après la première ouverture.

## L'installer sur le téléphone

- iPhone : ouvrir le lien dans Safari, bouton Partager, puis « Sur l'écran d'accueil »
- Android : ouvrir le lien dans Chrome, menu, puis « Installer l'application »

## Scanner un livre

1. Bouton « Livre », puis cadrer le livre ouvert. Téléphone à l'horizontale : les deux pages d'un coup. À la verticale : une page.
2. Attendre le son et le cadre vert, tourner la page, et ainsi de suite.
3. « Refaire » reprend la dernière page, « Terminé » lance la lecture du texte.

Le mieux : téléphone posé sur un support, bonne lumière, livre bien à plat.

## Bon à savoir

- Prévue pour le texte imprimé. L'écriture manuscrite n'est pas lue de façon fiable.
- Traduction : par ChatGPT si on connecte sa propre clé API OpenAI (payante à l'usage, le texte est alors envoyé à OpenAI), sinon par le navigateur dans Chrome sur ordinateur, sinon l'appli ouvre Google Traduction. À relire avant toute publication.
- Toujours comparer les montants et les IBAN avec la photo avant de payer.

## Technique

HTML, CSS et JavaScript sans étape de construction. Bibliothèques incluses dans `lib` : Tesseract.js et ses données de langue (Apache 2.0), docx (MIT), jsPDF (MIT), PDF.js (Apache 2.0), JSZip (MIT).

Réalisé par [Klap Studio](https://www.klap-studio.ch).
