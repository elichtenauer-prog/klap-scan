# Klap Scan

La photo d'une page devient un document Word.

**Ouvrir l'appli : https://elichtenauer-prog.github.io/klap-scan/**

## Ce qu'elle fait

- Photo ou import de photos et PDF, plusieurs pages par document
- Cadrage et redressement automatiques, rendu net, signature au doigt
- Lecture du texte sur l'appareil (français, allemand, anglais, italien, espagnol, portugais), mots douteux surlignés
- Export Word, PDF cherchable, Excel pour les tableaux, texte et photos
- Titre, type, date, échéance et IBAN repérés automatiquement

Les photos et les textes restent sur l'appareil. Le moteur de lecture est téléchargé à la première utilisation, puis l'appli marche aussi sans connexion.

## L'installer sur le téléphone

- iPhone : ouvrir le lien dans Safari, bouton Partager, puis « Sur l'écran d'accueil »
- Android : ouvrir le lien dans Chrome, menu, puis « Installer l'application »

## Bon à savoir

- Prévue pour le texte imprimé. L'écriture manuscrite n'est pas lue de façon fiable.
- Traduction intégrée dans Chrome sur ordinateur, ailleurs l'appli ouvre Google Traduction.
- Toujours comparer les montants et les IBAN avec la photo avant de payer.

## Technique

HTML, CSS et JavaScript sans étape de construction. Bibliothèques chargées depuis jsDelivr : Tesseract.js, docx, jsPDF, PDF.js, JSZip.

Réalisé par [Klap Studio](https://www.klap-studio.ch).
