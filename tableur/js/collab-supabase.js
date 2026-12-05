// tableur/collab-supabase.js
// Collaboration du tableur via Supabase Realtime (remplace le relais Node serveur/).
// Tous les utilisateurs rejoignent la salle « MermozLab ».
//
// Usage :
//   import * as Y from 'yjs';
//   import { createClient } from '@supabase/supabase-js';
//   import { joinMermozLab } from './collab-supabase.js';
//
//   const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
//   const ydoc = new Y.Doc();            // le même ydoc que celui déjà lié au tableur
//   const collab = joinMermozLab({
//     Y, ydoc, supabase,
//     user: { id: crypto.randomUUID(), name: 'Mme/M. Pruvost', color: '#2563eb' },
//     onPresence: (users) => majListeConnectes(users),
//     onChat: (msg) => ajouterMessage(msg),
//     onStatus: (s) => majStatut(s),     // 'connecte' | 'deconnecte' | 'erreur'
//   });
//   collab.sendChat('Bonjour');
//   collab.leave();

const ORIGIN = 'supabase-mermozlab';

const toB64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  }
  return btoa(s);
};
const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export function joinMermozLab({
  Y,
  ydoc,
  supabase,
  room = 'MermozLab',
  user,
  onPresence = () => {},
  onChat = () => {},
  onStatus = () => {},
}) {
  const channel = supabase.channel(room, {
    config: {
      broadcast: { self: false },
      presence: { key: user.id },
    },
  });

  const send = (event, payload) =>
    channel.send({ type: 'broadcast', event, payload });

  // 1) Modifications locales -> diffusées aux autres
  const onLocalUpdate = (update, origin) => {
    if (origin === ORIGIN) return;
    send('yjs-update', { u: toB64(update) });
  };
  ydoc.on('update', onLocalUpdate);

  // 2) Modifications distantes -> appliquées au document
  channel.on('broadcast', { event: 'yjs-update' }, ({ payload }) => {
    Y.applyUpdate(ydoc, fromB64(payload.u), ORIGIN);
  });

  // 3) Synchronisation à l'arrivée : on demande ce qui nous manque
  channel.on('broadcast', { event: 'yjs-sync-request' }, ({ payload }) => {
    const diff = Y.encodeStateAsUpdate(ydoc, fromB64(payload.sv));
    send('yjs-sync-reply', { u: toB64(diff), to: payload.from });
  });
  channel.on('broadcast', { event: 'yjs-sync-reply' }, ({ payload }) => {
    if (payload.to !== user.id) return;
    Y.applyUpdate(ydoc, fromB64(payload.u), ORIGIN);
  });

  // 4) Chat de la salle
  channel.on('broadcast', { event: 'chat' }, ({ payload }) => onChat(payload));

  // 5) Présence (qui est connecté)
  channel.on('presence', { event: 'sync' }, () => {
    const state = channel.presenceState();
    onPresence(Object.values(state).map((arr) => arr[0]));
  });

  channel.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') {
      onStatus('connecte');
      await channel.track({ id: user.id, name: user.name, color: user.color });
      send('yjs-sync-request', {
        sv: toB64(Y.encodeStateVector(ydoc)),
        from: user.id,
      });
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      onStatus('erreur');
    } else if (status === 'CLOSED') {
      onStatus('deconnecte');
    }
  });

  return {
    sendChat(text) {
      const msg = { id: user.id, name: user.name, text, t: Date.now() };
      send('chat', msg);
      onChat(msg); // affichage local (self: false)
    },
    // Sauvegarde / restauration optionnelle (voir table tableur_snapshots)
    async saveSnapshot() {
      const state = toB64(Y.encodeStateAsUpdate(ydoc));
      return supabase
        .from('tableur_snapshots')
        .upsert({ room, state, updated_at: new Date().toISOString() });
    },
    async loadSnapshot() {
      const { data } = await supabase
        .from('tableur_snapshots')
        .select('state')
        .eq('room', room)
        .maybeSingle();
      if (data?.state) Y.applyUpdate(ydoc, fromB64(data.state), ORIGIN);
    },
    leave() {
      ydoc.off('update', onLocalUpdate);
      supabase.removeChannel(channel);
    },
  };
}
