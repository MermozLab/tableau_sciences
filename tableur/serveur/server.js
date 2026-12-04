'use strict';
/*
 * Relais WebSocket pour le tableur collaboratif de Mermoz Lab.
 *  - ne fait que relayer les modifications entre les navigateurs d'une même « salle » ;
 *  - ne stocke rien sur disque : une salle disparaît de la mémoire quand le dernier participant part ;
 *  - n'accepte que les salles nommées « mermozlab-<code> » et, si demandé, que certaines origines.
 *
 * Variables d'environnement :
 *   PORT             port d'écoute                         (défaut 1234)
 *   HOST             adresse d'écoute                      (défaut 0.0.0.0)
 *   ALLOWED_ORIGINS  origines autorisées, séparées par des virgules
 *                    ex. https://mermozlab.codeberg.page   (défaut : toutes)
 *   MAX_ROOMS        nombre maximal de salles simultanées  (défaut 200)
 */
const http = require('http');
const WebSocket = require('ws');
const { setupWSConnection, docs } = require('y-websocket/bin/utils');

const PORT = parseInt(process.env.PORT || '1234', 10);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_ROOMS = parseInt(process.env.MAX_ROOMS || '200', 10);
const ORIGINES = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const SALLE = /^\/mermozlab-[A-Za-z0-9_-]{4,40}$/;

const serveur = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Relais du tableur Mermoz Lab : en service (' + docs.size + ' salle(s) active(s))\n');
});

const wss = new WebSocket.Server({ noServer: true, maxPayload: 16 * 1024 * 1024 });
wss.on('connection', (conn, req) => setupWSConnection(conn, req));

function refuser(socket, code, texte) {
  socket.write('HTTP/1.1 ' + code + ' ' + texte + '\r\nConnection: close\r\n\r\n');
  socket.destroy();
}

serveur.on('upgrade', (req, socket, head) => {
  const chemin = (req.url || '').split('?')[0];
  if (!SALLE.test(chemin)) { return refuser(socket, 400, 'Bad Request'); }
  if (ORIGINES.length && ORIGINES.indexOf(req.headers.origin || '') < 0) { return refuser(socket, 403, 'Forbidden'); }
  if (docs.size >= MAX_ROOMS && !docs.has(chemin.slice(1))) { return refuser(socket, 503, 'Service Unavailable'); }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

serveur.listen(PORT, HOST, () => {
  console.log('Relais Mermoz Lab sur ' + HOST + ':' + PORT +
    (ORIGINES.length ? ' (origines : ' + ORIGINES.join(', ') + ')' : ' (toutes origines)'));
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { wss.close(); serveur.close(() => process.exit(0)); setTimeout(() => process.exit(0), 1500); });
}
