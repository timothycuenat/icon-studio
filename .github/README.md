<div align="center">

<img src="../app/docs/logo.svg" width="72" alt="">

# Icon Studio

**Des icônes de boutons pour Bitfocus Companion et Stream Deck, en Light et en Dark.**

Hors ligne · Sans compte · PNG 288 px prêts à l'emploi

<img src="../app/docs/editeur.jpg" width="800" alt="L'éditeur d'Icon Studio">

</div>

## ✨ Ce qu'il fait

| | |
|---|---|
| 🌗 **Light / Dark** | La version aux couleurs opposées se crée en un clic, ou automatiquement |
| 🎨 **Édition** | Couleurs, fond, taille, rotation, miroir, marge, magnétisme, épaisseur du trait |
| ✏️ **Dessin** | Éditeur SVG intégré |
| 📥 **Import** | SVG, PNG, JPEG, WebP, glisser-déposer ou coller |
| 💾 **Export** | Automatique dans `output/`, un dossier par icône ; PNG ou SVG à la demande |
| 🎛️ **Aperçu** | Planche filtrable et simulation d'un Stream Deck Mini |
| ↩️ **Confort** | Annuler / rétablir, réglages mémorisés |

## 🔎 Plus de 16 000 icônes intégrées

<div align="center">
<img src="../app/docs/catalogue.jpg" width="800" alt="Le catalogue d'icônes">
</div>

| Collection | Licence |
|---|---|
| [Lucide](https://lucide.dev) | ISC |
| [Tabler Icons](https://tabler.io/icons) | MIT |
| [Material Design Icons](https://pictogrammers.com) | Apache 2.0 |
| [Phosphor](https://phosphoricons.com) | MIT |

Textes complets : [licences des composants tiers](../app/THIRD-PARTY-LICENSES.md).

## 🚀 Démarrer

**Rien à installer, pas de droits administrateur.** Téléchargez `Icon-Studio-x.y.z.zip` depuis la [dernière version](https://github.com/timothycuenat/icon-studio/releases/latest), puis décompressez.

| Système | À faire |
|---|---|
| **Windows** | Double-clic sur `DEMARRER Icon Studio WINDOWS.bat` |
| **macOS** | Double-clic sur `DEMARRER Icon Studio MAC.command` |

Au premier lancement sur Mac, macOS bloque les fichiers téléchargés : autorisez-le dans **Réglages Système → Confidentialité et sécurité**. S'il n'est pas exécutable : `chmod +x "DEMARRER Icon Studio MAC.command"` dans le Terminal.

**Dans Companion :** importez le PNG voulu de `output/` comme image du bouton.

## ⌨️ Raccourcis

| Touche | Action |
|---|---|
| `L` | Ouvrir le catalogue d'icônes |
| `H` / `V` | Miroir horizontal / vertical |
| `Ctrl` + `D` | Créer la version opposée |
| `Ctrl` + `Z` / `Ctrl` + `Y` | Annuler / rétablir |
| `Ctrl` + `V` | Coller une image ou un SVG |
| `Ctrl` + `S` | Enregistrer |
| `Suppr` | Supprimer la déclinaison |

## 📁 Organisation

```
DEMARRER Icon Studio WINDOWS.bat     lanceur Windows
DEMARRER Icon Studio MAC.command     lanceur macOS
output/                              vos PNG
app/                                 l'application
app/banque/                          votre bibliothèque (reste sur votre machine)
```

## 🤝 Contribuer

Projet open source sous licence [MIT](../app/LICENSE) : modifiez-le librement. Avec [Node.js](https://nodejs.org), dans `app/` : `npm install`, puis `npm run dev` pour développer et `npm run build` pour reconstruire `app/dist` (versionné, à recompiler avant chaque commit).
