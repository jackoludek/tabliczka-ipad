/* Wspólne postępy Mai na kilku urządzeniach, bez kont (Jacek przez „Matma Mai”, 28.11.2026): telefon Mai, telefon Jacka,
 * iPhone Kasi (strona z linkiem ?k=…), iPad i program na Windows. Kopia stanu idzie jako plik gzip na tajny kanał ntfy.sh,
 * a każde urządzenie łączy ją ze swoim stanem (Silnik.scalStany). ntfy.sh trzyma plik 3 godziny, więc komputer Jacka
 * (narzedzia\wspolne-postepy.cjs, Harmonogram co 10 minut) trzyma wspólny stan i za dnia wysyła go co kilka godzin.
 * Pulę 250 wiadomości na dobę dzieli domowy adres IP z Kasiomobile: kopia idzie tylko wtedy, gdy na kanale nie ma tego
 * stanu, najwyżej 20 razy na dobę i nie częściej niż co 90 s, a po 429 przerwa 15 minut. Odpowiedzi (IndexedDB) zostają
 * na urządzeniu. W trakcie ćwiczenia nic się nie zmienia: cudze kopie czekają na powrót na start. */
(function () {
  'use strict';
  const S = globalThis.Silnik;
  const K_KANAL = 'tabliczka:kanal', K_URZ = 'tabliczka:urzadzenie', K_INFO = 'tabliczka:wspolne';
  const STRONA = 'https://jackoludek.github.io/tabliczka/';
  const WZOR = /^[a-z0-9][a-z0-9_-]{15,63}$/;
  const testowy = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const SERWER = (testowy && new URLSearchParams(location.search).get('ntfy')) || 'https://ntfy.sh';
  // Odstęp między wysyłkami: zmiany z tej minuty idą razem jedną kopią (test skraca go parametrem odstep).
  const ODSTEP_MS = Number((testowy && new URLSearchParams(location.search).get('odstep')) || 60 * 1000);
  const NA_DOBE = 20, PAUZA_429_MS = 15 * 60 * 1000, PAUZA_BLEDU_MS = 2 * 60 * 1000, DOBA = 86400000;
  let ponowienie = null;
  /** Zmiana nie czeka na następne otwarcie aplikacji: po odstępie albo przerwie próbujemy jeszcze raz. */
  function ponow(ms) { clearTimeout(ponowienie); ponowienie = setTimeout(() => { ponowienie = null; synchronizuj(); }, ms); }

  const czytaj = (k, dom) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v === null ? dom : v; } catch (e) { return dom; } };
  const pisz = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* brak miejsca */ } };

  /** Kanał z linku (…?k=<kanał>) albo sama nazwa kanału. */
  function kanalZTekstu(t) {
    const s = String(t || '').trim(), m = /[?&#]k=([A-Za-z0-9_-]{16,64})/.exec(s);
    const k = (m ? m[1] : s).toLowerCase();
    return WZOR.test(k) ? k : '';
  }
  { const z = kanalZTekstu(location.search); if (z) pisz(K_KANAL, z); }
  /** Kanał z linku albo wklejony u rodziców, a w aplikacjach wpisany przy budowie (kanal.js). */
  function kanal() { const k = czytaj(K_KANAL, '') || globalThis.TABLICZKA_KANAL || ''; return WZOR.test(k) ? k : ''; }
  function ustawKanal(t) { const k = kanalZTekstu(t); if (k) pisz(K_KANAL, k); return k; }
  function link() { const k = kanal(); return k ? `${STRONA}?k=${k}` : ''; }

  function urzadzenie() {
    let u = czytaj(K_URZ, '');
    if (!/^[0-9a-f]{8}$/.test(u)) { u = Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join(''); pisz(K_URZ, u); }
    return u;
  }
  const info = () => ({ wyslane: [], scalone: [], ...czytaj(K_INFO, {}) });
  function zapiszInfo(i) {
    i.wyslane = (i.wyslane || []).filter(w => w.t > Date.now() - DOBA).slice(-40);
    i.scalone = (i.scalone || []).slice(-40);
    pisz(K_INFO, i);
  }

  async function spakuj(tekst) {
    if (typeof CompressionStream === 'function') {
      const s = new Blob([tekst]).stream().pipeThrough(new CompressionStream('gzip'));
      return { blob: new Blob([await new Response(s).arrayBuffer()]), nazwa: 'tabliczka.json.gz' };
    }
    return { blob: new Blob([tekst]), nazwa: 'tabliczka.json' };
  }
  async function rozpakuj(buf, nazwa) {
    if (!/\.gz$/.test(nazwa)) return new TextDecoder().decode(buf);
    const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(s).text();
  }

  /** Kopie stanu na kanale, których plik jeszcze żyje (ntfy.sh trzyma go 3 godziny), od najstarszej. */
  async function kopieNaKanale(k) {
    const r = await fetch(`${SERWER}/${k}/json?poll=1&since=12h`, { cache: 'no-store' });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    const teraz = Date.now(), lista = [];
    for (const l of (await r.text()).split('\n')) {
      let m = null; try { m = JSON.parse(l); } catch (e) { continue; }
      const p = String((m && m.message) || '').split(' '), a = m && m.attachment;
      if (m.event !== 'message' || p[0] !== 'tabliczka' || p[1] !== '1' || !a || !String(a.url || '').startsWith(`${SERWER}/file/`)) continue;
      if ((a.expires || 0) * 1000 < teraz + 60000) continue;
      lista.push({ u: p[2], h: p[3], t: (m.time || 0) * 1000, url: a.url, nazwa: a.name || '' });
    }
    return lista.sort((a, b) => a.t - b.t);
  }

  let app = null, trwa = null, odlozone = [];
  /** app: { stan(), zastap(stan), moznaTeraz(), poSynchronizacji() } z app.js. */
  function podlacz(o) { app = o; }

  /** Łączy pobrane kopie ze stanem, gdy wolno (start, słoik); w trakcie ćwiczenia czekają. */
  function zastosuj() {
    if (!app || !odlozone.length || !app.moznaTeraz()) return false;
    const przed = app.stan(), h0 = S.skrotStanu(przed), i = info();
    let m = przed;
    for (const o of odlozone) { m = S.scalStany(m, o.s); i.scalone = (i.scalone || []).concat([o.h]); }
    odlozone = []; i.razem = Date.now(); zapiszInfo(i);
    if (S.skrotStanu(m) === h0) return false;
    app.zastap(m);
    return true;
  }

  // Dziennik odpowiedzi z 60 dni jedzie razem z kopią stanu (pole dziennik, 29.11.2026: „Dzień po dniu” u rodzica na innym telefonie).
  const odCzystosci = s => ((s && s.czystosc) || {}).od || 0;
  async function mojDziennik() {
    let l = []; try { l = await globalThis.Baza.odpowiedzi(); } catch (e) { /* bez bazy */ }
    return S.dziennikDoWysylki(l, Date.now(), odCzystosci(app.stan()));
  }

  async function synchronizuj() {
    const k = kanal();
    if (!k || !app) return;
    if (trwa) return trwa;
    trwa = (async () => {
      let i = info();
      const teraz = Date.now();
      if ((i.pauzaDo || 0) > teraz) return;
      try {
        const kopie = await kopieNaKanale(k), ja = urzadzenie(), hLok = S.skrotWysylki(app.stan(), await mojDziennik());
        const najnowsze = new Map(), obce = [];
        let czystosc = app.stan().czystosc || { od: 0, kiedy: 0 };
        for (const c of kopie) if (c.u !== ja) najnowsze.set(c.u, c);
        for (const c of najnowsze.values()) {
          if (c.h === hLok || (i.scalone || []).includes(c.h) || odlozone.some(o => o.h === c.h)) continue;
          const r = await fetch(c.url, { cache: 'no-store' });
          if (!r.ok) continue;
          try {
            const s = JSON.parse(await rozpakuj(await r.arrayBuffer(), c.nazwa));
            if (Array.isArray(s.dziennik)) obce.push(...s.dziennik.map(S.czystaOdpowiedz).filter(Boolean));
            if (s.czystosc && (s.czystosc.kiedy || 0) > (czystosc.kiedy || 0)) czystosc = s.czystosc;
            odlozone.push({ h: c.h, s });
          } catch (e) { /* uszkodzona kopia: pomijamy */ }
        }
        // Odpowiedzi innych urządzeń wchodzą od razu: nie zmieniają stanu, więc mogą też w trakcie ćwiczenia.
        if (obce.length) await globalThis.Baza.dodajOdpowiedzi(S.dziennikDoWysylki(obce, Date.now(), czystosc.od || 0));
        zastosuj();
        i = info();
        if (odlozone.length) return; // ćwiczenie trwa: łączymy i wysyłamy po powrocie na start
        const stan = app.stan(), dziennik = await mojDziennik(), h = S.skrotWysylki(stan, dziennik);
        i.blad = 0; i.pauzaDo = 0;
        if (kopie.some(c => c.h === h)) { i.razem = Date.now(); zapiszInfo(i); return; }
        const wyslane = (i.wyslane || []).filter(w => w.t > teraz - DOBA);
        if (!S.maTresc(stan) || wyslane.length >= NA_DOBE) { zapiszInfo(i); return; }
        const odOstatniej = teraz - Math.max(0, ...wyslane.map(w => w.t));
        if (odOstatniej < ODSTEP_MS) { zapiszInfo(i); ponow(ODSTEP_MS - odOstatniej + 500); return; }
        const { blob, nazwa } = await spakuj(JSON.stringify({ ...S.doWysylki(stan), dziennik }));
        const opis = `tabliczka 1 ${ja} ${h} ${S.ostatniaAktywnosc(stan)}`;
        const w = await fetch(`${SERWER}/${k}?filename=${nazwa}&message=${encodeURIComponent(opis)}&firebase=no`, { method: 'POST', body: blob });
        if (!w.ok) throw Object.assign(new Error(`HTTP ${w.status}`), { status: w.status });
        i.wyslane = wyslane.concat([{ t: Date.now(), h }]); i.razem = Date.now();
        zapiszInfo(i);
      } catch (e) {
        i = info(); i.blad = Date.now();
        const pauza = e && e.status === 429 ? PAUZA_429_MS : PAUZA_BLEDU_MS;
        i.pauzaDo = Date.now() + pauza;
        zapiszInfo(i); ponow(pauza + 500);
      }
    })().finally(() => { trwa = null; if (app && app.poSynchronizacji) app.poSynchronizacji(); });
    return trwa;
  }

  function kiedy(ts) {
    const d = new Date(ts), g = d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    const dzien = x => new Date(x).toDateString();
    if (dzien(ts) === dzien(Date.now())) return `dziś o ${g}`;
    if (dzien(ts) === dzien(Date.now() - DOBA)) return `wczoraj o ${g}`;
    return `${d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })} o ${g}`;
  }
  /** Jedno zdanie dla rodziców; pusty napis, gdy urządzenie nie jest połączone. */
  function opisStanu() {
    if (!kanal()) return '';
    const i = info();
    if (i.blad && i.blad > (i.razem || 0)) return 'Wspólne postępy: teraz bez połączenia, spróbuję później.';
    if (!i.razem) return 'Wspólne postępy: czekam na pierwsze połączenie.';
    return `Wspólne postępy: ostatnio wymienione ${kiedy(i.razem)}.`;
  }

  globalThis.Wspolne = { kanal, ustawKanal, kanalZTekstu, link, podlacz, synchronizuj, zastosuj, opisStanu };
})();