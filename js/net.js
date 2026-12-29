// İki brauzer arasında birbaşa (WebRTC) bağlantı. Tanışlıq üçün PeerJS-in ictimai serveri istifadə olunur.
const PREFIX = 'masin-futbolu-';
const CONNECT_MS = 20000;
const SILENCE_MS = 7000;

const ERRORS = {
  'peer-unavailable': 'Bu oyun tapılmadı. Dostunun səhifəsi açıq olmalıdır; ondan yeni link istə.',
  'browser-incompatible': 'Bu brauzer birbaşa bağlantını dəstəkləmir. Chrome, Edge, Firefox və ya Safari ilə aç.',
  timeout: 'Dostuna birbaşa qoşulmaq alınmadı. Şəbəkə bunu bloklaya bilər: başqa internetlə (məsələn, telefonun interneti) yoxla.',
  full: 'Bu oyunda artıq iki oyunçu var.',
  default: 'Bağlantı serverinə çatmaq olmadı. İnterneti yoxla və yenidən cəhd et.',
};
export const errorText = (type) => ERRORS[type] || ERRORS.default;

export function randomCode(prefix) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return prefix + [...bytes].map((b) => abc[b % abc.length]).join('');
}

function link(conn, h) {
  let last = performance.now(), done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearInterval(watch);
    try { conn.close(); } catch { /* artıq bağlıdır */ }
    h.onClose();
  };
  const watch = setInterval(() => { if (performance.now() - last > SILENCE_MS) finish(); }, 1000);
  conn.on('data', (m) => {
    last = performance.now();
    if (!done && m && typeof m === 'object') h.onMessage(m);
  });
  conn.on('close', finish);
  conn.on('error', finish);
  return {
    send(m) { if (!done && conn.open) conn.send(m); },
    // Şəbəkə ləngiyirsə, köhnə vəziyyətləri növbəyə yığmırıq.
    sendLive(m) { if (!done && conn.open && (conn.dataChannel?.bufferedAmount ?? 0) < 16000) conn.send(m); },
    close: finish,
  };
}

// h: { onReady, onJoin(link, hello), onMessage, onClose, onError(type) }
export function host(code, h) {
  const peer = new window.Peer(PREFIX + code);
  let active = null, dead = false;
  peer.on('open', () => h.onReady());
  peer.on('connection', (conn) => {
    conn.on('open', () => {
      if (active) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 800); return; }
      let joined = false;
      const me = link(conn, {
        onMessage(m) {
          if (joined) h.onMessage(m);
          else if (m.t === 'hello') { joined = true; h.onJoin(me, m); }
        },
        onClose() { if (active === me) active = null; if (joined) h.onClose(); },
      });
      active = me;
    });
  });
  peer.on('disconnected', () => { if (!dead) setTimeout(() => { if (!dead && !peer.destroyed) peer.reconnect(); }, 1500); });
  peer.on('error', (e) => { if (e.type !== 'peer-unavailable' && !active) h.onError(e.type); });
  return { destroy() { dead = true; peer.destroy(); } };
}

// h: { onOpen(link), onMessage, onClose, onError(type) }
export function join(code, h) {
  const peer = new window.Peer();
  let opened = false, failed = false;
  const fail = (type) => {
    if (opened || failed) return;
    failed = true;
    clearTimeout(timer);
    peer.destroy();
    h.onError(type);
  };
  const timer = setTimeout(() => fail('timeout'), CONNECT_MS);
  peer.on('error', (e) => fail(e.type === 'webrtc' ? 'timeout' : e.type));
  peer.on('open', () => {
    const conn = peer.connect(PREFIX + code, { reliable: false, serialization: 'json' });
    conn.on('open', () => {
      if (failed) return;
      opened = true;
      clearTimeout(timer);
      h.onOpen(link(conn, h));
    });
  });
  return { destroy() { failed = true; clearTimeout(timer); peer.destroy(); } };
}
