# Tutoriel de déploiement autonome sur o2switch (`radiobeyond.oxadear.fr`)

Beyond Radio est une application **100 % Node.js** : un seul processus géré par cPanel (**Setup Node.js App / Phusion Passenger**) sert le frontend Vue 3, l’API REST et le flux MP3 continu `/stream` (avec reconnexion automatique côté lecteur en cas de coupure proxy).

---

## Étape 1 — Créer le sous-domaine `radiobeyond.oxadear.fr` et activer HTTPS (cPanel)

1. Connectez-vous à votre **cPanel o2switch**.
2. Allez dans **Domaines** → **Domaines** → **Créer un nouveau domaine** :
   - **Domaine** : `radiobeyond.oxadear.fr`
   - Décochez **« Partager la racine du document »** (l’app Node.js prendra la main dessus).
   - *(Si la zone DNS de `oxadear.fr` est gérée en dehors d’o2switch, ajoutez un enregistrement DNS `A` pour `radiobeyond` pointant vers l’adresse IP partagée affichée dans la colonne droite de cPanel.)*
3. Allez dans **Sécurité** → **Let's Encrypt™ SSL** et cliquez sur **Émettre** pour `radiobeyond.oxadear.fr` afin d’activer HTTPS automatiquement.

---

## Étape 2 — Créer l’application Node.js dans cPanel (*Setup Node.js App*)

1. Dans cPanel, ouvrez **Logiciels** → **Setup Node.js App**.
2. Cliquez sur **Create Application** et remplissez :
   - **Node.js version** : `22.x` (ou `20.x` minimum)
   - **Application mode** : `Production`
   - **Application root** : `beyond_radio` *(correspond à `/home/<votre_user>/beyond_radio`)*
   - **Application URL** : sélectionnez **`radiobeyond.oxadear.fr`** (laissez le champ de chemin vide)
   - **Application startup file** : `passenger.cjs`
3. Cliquez sur **Create**.
4. Notez le chemin affiché dans l’encadré bleu en haut de la page (exemple : `/home/<votre_user>/nodevenv/beyond_radio/22/bin/activate`).

---

## Étape 3 — Créer `.env` et déposer vos MP3 (une seule fois sur o2switch)

Dans cPanel → **Gestionnaire de fichiers** (activez « Afficher les fichiers cachés » dans *Paramètres*), ouvrez `/home/<votre_user>/beyond_radio/` :

1. Créez le fichier **`.env`** :

```env
NODE_ENV=production
RADIO_NAME=Beyond Radio
MUSIC_DIR=./music
STREAM_PUBLIC_URL=/stream
ENABLE_LISTENER_AUTH=false
CORS_ORIGIN=https://radiobeyond.oxadear.fr

# OBLIGATOIRE : exactement 30 caractères
ADMIN_PASSWORD=RemplacezParVotreCleDe30Chars!
```

> Pour générer un mot de passe sécurisé de 30 caractères depuis votre PC :
> ```powershell
> node -e "console.log(require('crypto').randomBytes(24).toString('base64url').slice(0,30))"
> ```

2. Créez le dossier **`music/`** dans `/home/<votre_user>/beyond_radio/music/` et déposez-y vos fichiers **`.mp3`** (via le Gestionnaire de fichiers ou FileZilla/SFTP).  
*(Le déploiement GitHub Actions ne touche jamais à `.env` ni à `music/`.)*

---

## Étape 4 — Générer et autoriser la clé SSH pour GitHub Actions

Sur votre PC (PowerShell) :

```powershell
ssh-keygen -t ed25519 -C "github-deploy-radiobeyond" -f "$env:USERPROFILE\.ssh\o2switch_beyond" -N '""'
```

1. Affichez la **clé publique** :
   ```powershell
   Get-Content "$env:USERPROFILE\.ssh\o2switch_beyond.pub"
   ```
2. Dans cPanel → **Sécurité** → **Accès SSH** → **Gérer les clés SSH** :
   - Cliquez sur **Importer une clé**, donnez-lui un nom (ex. `github-radiobeyond`) et collez la clé publique.
   - Retournez sur la liste, cliquez sur **Gérer** à côté de la clé puis sur **Authorize** *(indispensable)*.
3. Affichez la **clé privée** (à copier dans GitHub à l’étape suivante) :
   ```powershell
   Get-Content "$env:USERPROFILE\.ssh\o2switch_beyond"
   ```

---

## Étape 5 — Ajouter les Secrets dans votre dépôt GitHub

Dans GitHub → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**, ajoutez :

| Secret | Obligatoire | Valeur |
| :--- | :---: | :--- |
| `O2SWITCH_SSH_HOST` | Oui | Nom d’hôte direct du serveur o2switch (ex. `xxxx.o2switch.net`, visible dans cPanel — évitez un domaine proxifié par Cloudflare) |
| `O2SWITCH_SSH_USER` | Oui | Votre identifiant cPanel o2switch |
| `O2SWITCH_SSH_KEY` | Oui | Contenu complet de `~/.ssh/o2switch_beyond` (`-----BEGIN OPENSSH PRIVATE KEY----- ...`) |
| `O2SWITCH_CPANEL_PASSWORD` | Oui | Mot de passe de votre compte cPanel o2switch (autorise temporairement l’IP du runner GitHub sur le pare-feu SSH puis la nettoie) |
| `O2SWITCH_DEPLOY_PATH` | Oui | `/home/<votre_user>/beyond_radio` |
| `O2SWITCH_APP_URL` | Recommandé | `https://radiobeyond.oxadear.fr` |
| `O2SWITCH_SSH_PORT` | Non | Uniquement si différent de `22` |
| `O2SWITCH_NODE_ACTIVATE` | Non | Chemin du `bin/activate` noté à l’étape 2 si l’auto-détection échoue |

---

## Étape 6 — Déclencher le déploiement autonome

Le workflow [deploy.yml](.github/workflows/deploy.yml) se lance automatiquement à chaque push sur la branche **`deploy`** :

```powershell
# Premier déploiement (crée la branche deploy et la pousse)
git checkout -b deploy
git push -u origin deploy

# Déploiements suivants depuis main
git checkout main
git push origin main:deploy
```

GitHub Actions va automatiquement :
1. Tester et compiler le backend et le frontend.
2. Envoyer uniquement les fichiers compilés sur o2switch via `rsync` SSH (en préservant `.env` et `music/`).
3. Installer les dépendances production dans `backend/` via l’environnement Node cPanel.
4. Redémarrer Passenger via `touch tmp/restart.txt`.
5. Vérifier que `https://radiobeyond.oxadear.fr/api/health` répond `200 OK`.

### Vérification finale
- **Lecteur public** : `https://radiobeyond.oxadear.fr/`
- **Backoffice** : `https://radiobeyond.oxadear.fr/admin` (avec votre `ADMIN_PASSWORD` de 30 caractères)
- **Santé de l’API** : `https://radiobeyond.oxadear.fr/api/health`

### En cas de souci
- **Timeout SSH dans GitHub Actions** : vérifiez dans cPanel que l’accès SSH n’est pas filtré sur une seule IP.
- **Page d’erreur 503 Passenger** : vérifiez les logs dans cPanel (*Setup Node.js App* ou `/home/<votre_user>/beyond_radio/stderr.log`) — la cause la plus fréquente est un `ADMIN_PASSWORD` qui ne fait pas exactement 30 caractères dans `.env`.
- **Ajouter de nouvelles musiques** : déposez vos `.mp3` dans `/home/<votre_user>/beyond_radio/music/`, puis cliquez sur **Recharger** dans `https://radiobeyond.oxadear.fr/admin`.
