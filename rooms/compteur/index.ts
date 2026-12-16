// Compteur partagé : tous les joueurs d'un salon voient le même nombre et peuvent l'augmenter.
// Shared counter: every player of a room sees the same number and can increase it.
//
// - La valeur est gardée dans this.ctx.storage : elle survit à la fermeture du salon (30 s sans joueur) et revient
//   à sa réouverture. / The value is kept in this.ctx.storage: it survives the closing of the room.
// - La présence (qui est là) est donnée par poad, sans rien écrire ici. / Presence is handled by poad.
// - console.log part au puits de journaux : poad logs rooms room=compteur. / console.log goes to the log sink.
import { DurableObject } from 'cloudflare:workers';

export default class Compteur extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    // Toujours accepter ainsi : poad voit le joueur (présence, compteurs, max_players).
    // Always accept this way: poad sees the player (presence, counters, max_players).
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({ type: 'valeur', valeur: await this.valeur() }));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== 'string' || message.length > 200) return;
    let m: { type?: string };
    try {
      m = JSON.parse(message);
    } catch {
      return;
    }
    if (m.type === 'plus') await this.changer((await this.valeur()) + 1);
    if (m.type === 'zero') await this.changer(0);
  }

  async valeur(): Promise<number> {
    return (await this.ctx.storage.get<number>('valeur')) ?? 0;
  }

  async changer(valeur: number) {
    await this.ctx.storage.put('valeur', valeur);
    console.log(`compteur à ${valeur}`);
    const texte = JSON.stringify({ type: 'valeur', valeur });
    for (const s of this.ctx.getWebSockets()) s.send(texte);
  }
}
