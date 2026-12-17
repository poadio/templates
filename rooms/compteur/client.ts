// Dans l'application : rejoindre le salon, afficher la valeur et qui est là, augmenter le compteur.
// In the application: join the room, show the value and who is there, increase the counter.
import { createClient } from '@poadio/client-js';

const poad = createClient(POAD_URL, ANON_KEY);
const salon = poad.rooms.join('compteur', 'accueil');

// L'état du salon arrive tout seul : complet à l'entrée, puis à chaque changement
// The room state arrives by itself: in full on entry, then on every change
salon.on<{ valeur: number }>('state', (etat) => afficherValeur(etat.valeur));
salon.on('presence', { event: 'sync' }, () => afficherPresents(Object.keys(salon.presenceState()).length));
salon.on('error', (e) => afficherErreur(e.message));

boutonPlus.addEventListener('click', () => salon.send({ type: 'plus' }));
boutonZero.addEventListener('click', () => salon.send({ type: 'zero' }));
