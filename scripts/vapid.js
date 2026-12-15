// Génère une paire de clés VAPID (notifications push) à copier dans le fichier .env.
// Usage : npm run vapid
//
// Sans ces variables, le serveur génère lui-même une paire au premier démarrage et la
// conserve en base (table app_secrets). Les fixer dans .env permet de garder les mêmes
// clés si la base est recréée : sinon, chaque téléphone devrait réactiver les notifications.
import { generateVapidKeys } from '../server/lib/webpush.js';

const { publicKey, privateKey } = generateVapidKeys();
console.log(`# Clés VAPID générées le ${new Date().toLocaleString('fr-FR')} — gardez la clé privée secrète.`);
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log('# Facultatif : adresse de contact transmise aux services de notification (mailto: ou https:)');
console.log('# VAPID_SUBJECT=mailto:informatique@votre-ehpad.fr');
