# Monarque Studio

Monarque Studio est une application web locale et responsive pour organiser les projets, les événements, les notes, les tâches techniques et les ateliers de nœuds.

**Version affichée : build 011**

## Fonctionnalités

- Dashboard avec statistiques et raccourcis
- Gestion des projets avec statuts colorés
- Agenda personnel
- Agenda de développement
- Notes avec recherche et favoris
- Informations accessibles depuis le navigateur
- Atelier visuel de nœuds avec glisser-déposer
- Connexion et déplacement des nœuds
- Paramètres d'apparence
- Export et import JSON
- Synchronisation vers un fichier JSON sur ce PC
- Interface desktop et mobile
- PWA hors ligne pour Safari iPhone

## Technologies

- React 19
- TypeScript
- Vite
- Lucide React
- localStorage
- IndexedDB pour le fichier de synchronisation PC
- Service Worker
- Manifest PWA

## Prérequis

- Windows 10 ou Windows 11
- Node.js 20 ou plus récent
- npm
- Chrome ou Edge pour la synchronisation vers un fichier PC
- Safari pour installer la PWA sur iPhone

Vérifier Node.js et npm :

```powershell
node --version
npm --version
```

## Installation sur Windows

Ouvrir PowerShell dans le dossier du projet :

```powershell
cd C:\Users\Noham\Desktop\monarque-studio
npm install
```

Lancer le serveur de développement :

```powershell
npm run dev
```

Ouvrir ensuite l'adresse affichée par Vite, généralement :

```text
http://localhost:5173
```

Le serveur de développement est destiné aux tests. Il ne doit pas être utilisé comme hébergement permanent.

## Vérifier le projet

Compiler et vérifier TypeScript :

```powershell
npm run build
```

Vérifier le code avec ESLint :

```powershell
npm run lint
```

Prévisualiser le build de production :

```powershell
npm run preview
```

Le dossier `dist` contient les fichiers prêts à être hébergés.

## Build de production

Créer le build :

```powershell
npm run build
```

Le dossier généré est :

```text
dist
```

Ce dossier doit être envoyé sur un hébergement HTTPS statique.

## Déploiement HTTPS

Le Service Worker et l'installation PWA exigent HTTPS. Une adresse `http://localhost` est une exception valable uniquement pour les tests locaux.

Pour déployer gratuitement :

1. Exécuter `npm run build`.
2. Ouvrir `https://app.netlify.com/drop`.
3. Glisser le dossier `dist` dans la page.
4. Conserver l'adresse HTTPS donnée par Netlify.

La PWA doit être servie depuis la racine du domaine.

## Installer sur iPhone 12

1. Ouvrir Safari sur l'iPhone.
2. Entrer l'adresse HTTPS de Monarque Studio.
3. Attendre que la page soit entièrement chargée.
4. Appuyer sur le bouton Partager.
5. Choisir `Sur l'écran d'accueil`.
6. Vérifier le nom `Monarque`.
7. Appuyer sur `Ajouter`.

L'application apparaît ensuite sur l'écran d'accueil et s'ouvre en plein écran.

## Vérifier le mode hors ligne sur iPhone

1. Ouvrir une première fois l'application avec la connexion.
2. Attendre quelques secondes pour permettre au Service Worker de mettre les fichiers en cache.
3. Fermer l'application.
4. Activer le mode Avion.
5. Rouvrir Monarque depuis l'écran d'accueil.

Si la page ne s'ouvre pas hors ligne, supprimer l'icône, ouvrir le site dans Safari, attendre le chargement complet, puis ajouter de nouveau l'application à l'écran d'accueil.

## Synchroniser les données vers ce PC

Cette fonction est disponible dans `Paramètres > Synchronisation PC`.

1. Ouvrir Monarque Studio dans Chrome ou Edge sur Windows.
2. Cliquer sur `Choisir un fichier PC`.
3. Choisir ou créer un fichier JSON.
4. Autoriser l'écriture lorsque le navigateur le demande.
5. Activer `Synchronisation automatique` si nécessaire.
6. Utiliser `Synchroniser maintenant` pour écrire immédiatement une copie.

Le fichier contient :

- Les projets
- Les événements
- Les notes
- Les tâches techniques
- Les nœuds et leurs connexions
- Les paramètres
- Les notifications

Cette synchronisation écrit vers un fichier local choisi sur ce PC. Elle ne synchronise pas automatiquement avec un iPhone.

## Sauvegarder les données

Dans `Paramètres > Sauvegarde et restauration` :

1. Cliquer sur `Exporter JSON`.
2. Conserver le fichier téléchargé.

Pour restaurer :

1. Cliquer sur `Importer JSON`.
2. Choisir l'export Monarque Studio.
3. Recharger la page lorsque l'application le demande.

Les données sont stockées dans le navigateur de chaque appareil. Elles ne sont pas synchronisées automatiquement entre Windows et iPhone.

## Mettre à jour l'application

1. Télécharger la nouvelle version du projet.
2. Exécuter `npm install`.
3. Exécuter `npm run build`.
4. Déployer le nouveau dossier `dist`.
5. Ouvrir l'application avec la connexion.
6. Attendre que le nouveau Service Worker soit installé.
7. Fermer puis rouvrir l'application.

Les données locales restent dans le navigateur. Avant une mise à jour importante, exporter les données en JSON.

## Structure principale

```text
src/
  App.tsx
  App.css
  index.css
  main.tsx

public/
  favicon.svg
  icons.svg
  manifest.webmanifest
  sw.js

dist/
  Build de production
```

## Limitations

- Safari iPhone ne propose pas l'API de fichier PC utilisée par Chrome/Edge sur Windows.
- Les informations matérielles avancées ne sont pas accessibles depuis une PWA web seule.
- Les données restent locales à chaque navigateur.
- La synchronisation entre deux appareils exige un serveur ou un service distant.
- Les notifications Safari peuvent être limitées par la plateforme.

## Dépannage

### Écran blanc sur iPhone

- Recharger la page depuis Safari.
- Vérifier que l'adresse utilise HTTPS.
- Supprimer l'ancienne icône.
- Ajouter de nouveau l'application à l'écran d'accueil.
- Attendre quelques secondes avant de tester le mode hors ligne.

### Le mode hors ligne ne fonctionne pas

- Ouvrir l'application une première fois avec Internet.
- Attendre que le Service Worker soit installé.
- Fermer puis rouvrir l'application.
- Vérifier que l'application utilise bien le domaine HTTPS déployé.

### Le fichier PC ne peut pas être choisi

- Utiliser Chrome ou Edge sur Windows.
- Autoriser l'accès au fichier lorsque le navigateur le demande.
- Vérifier que le fichier JSON n'a pas été déplacé ou supprimé.

## Build

Cette documentation correspond à :

```text
MONARQUE STUDIO · build 011
```