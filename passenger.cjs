'use strict';

// Point d'entrée CommonJS compatible avec Phusion Passenger (o2switch / cPanel)
// ainsi qu'avec un lancement direct : `node passenger.cjs`
import('./backend/dist/app.js')
  .then(({ startServer }) => startServer())
  .catch((err) => {
    console.error('Erreur fatale au démarrage de Beyond Radio :', err);
    process.exit(1);
  });
