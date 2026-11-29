/* Zapis na urządzeniu: stan (działania, słoik, ustawienia) w localStorage,
 * każda odpowiedź osobno w IndexedDB (dziennik do Excela). Nic nie wychodzi z urządzenia. */
(function () {
  'use strict';
  const KLUCZ = 'tabliczka:stan';
  const KLUCZ_ZAPAS = 'tabliczka:odpowiedzi'; // gdy przeglądarka nie da IndexedDB
  const NAZWA_DB = 'tabliczka';
  // Kopia sprzed „Wyczyść wszystko” (jedna, ostatnia): stan w localStorage, odpowiedzi w osobnej bazie.
  const KLUCZ_KOPII = 'tabliczka:kopia-przed-wyczyszczeniem';
  // Zapis w punktach sprzed Robuxów (29.11.2026), jeden, na wszelki wypadek.
  const KLUCZ_PRZED_ROBUXAMI = 'tabliczka:stan:przed-robuxami';
  const NAZWA_KOPII = 'tabliczka-kopia';

  function domyslne() {
    return {
      wersja: 2, // 2: Robuxy (od 29.11.2026), 1: punkty w słoiku (Silnik.naRobuxy)
      dzialania: {},
      sloik: { punkty: 0, historia: [] },
      sesje: [],
      zestaw: [], // najwyżej 3 słabe mnożenia ćwiczone powtórkami (S.zestawSlabych)
      pomoce: { rodziny: {}, czeka: [] }, // podpowiedzi: wyłączone i która pomaga na dłużej (S.pomocPoOdpowiedzi)
      zestawRunda: 0,
      kartki: [], // wydrukowane kartki: { ts, ids, n, dobrze } (dobrze wpisuje rodzic), najwyżej 20
      slupek: { poziom: 1, gladkich: 0, zadan: 0 },
      ustawienia: {
        // Imię wpisują rodzice w aplikacji; strona jest publiczna, więc domyślnie bez imienia.
        // Robuxy (29.11.2026): 13 za sesję, 3 sesje dziennie, premie po 13, hasło do wypłat od 800. cwicz: co ćwiczy „Ćwicz”.
        imie: '', punktyZaSesje: 13, sesjiDziennie: 3, pin: '', sloik2: true, haslo: 'Bardzo Cię Kochamy!', cwicz: 'samo',
        premiaPewne: 13, premiaDni: 13, przyDoroslym: false, punktZaPomylke: true, pomylekBezKary: 2,
        budzetZl: 200, cena100Zl: 5, // budżet na Robuxy na miesiąc i cena 100 Robuxów, w zł (29.11.2026)
        moduly: { reszta: 'auto', slupek: 'auto', klasowka: 'tak' }, zadanSlupka: 3,
      },
    };
  }

  function wczytajStan() {
    try {
      const surowy = localStorage.getItem(KLUCZ);
      let s = JSON.parse(surowy || 'null');
      if (s && s.wersja === 1) {
        // Słoik od 28.11.2026: 3 sesje dziennie zamiast dawnych 2; raz, i tylko dawna wartość domyślna.
        const u0 = s.ustawienia = s.ustawienia || {};
        if (!u0.sloik2) { if (u0.sesjiDziennie === 2) u0.sesjiDziennie = 3; u0.sloik2 = true; }
        // Robuxy od 29.11.2026: punkty × 4/3 w górę, więc nic nie przepada. Zapis sprzed zmiany zostaje obok.
        try { localStorage.setItem(KLUCZ_PRZED_ROBUXAMI, surowy); } catch (e) { /* brak miejsca */ }
        s = globalThis.Silnik.naRobuxy(s);
        zapiszStan(s);
      }
      if (s && s.wersja === 2) {
        const d = domyslne();
        const u = { ...d.ustawienia, ...(s.ustawienia || {}) };
        u.moduly = { ...d.ustawienia.moduly, ...((s.ustawienia && s.ustawienia.moduly) || {}) };
        return { ...d, ...s, sloik: { ...d.sloik, ...(s.sloik || {}) }, slupek: { ...d.slupek, ...(s.slupek || {}) }, ustawienia: u };
      }
    } catch (e) { /* uszkodzony zapis: zaczynamy od nowa, stary zostaje pod kluczem kopii */
      try { localStorage.setItem(KLUCZ + ':uszkodzony', localStorage.getItem(KLUCZ) || ''); } catch (e2) { /* brak miejsca */ }
    }
    return domyslne();
  }

  function zapiszStan(s) {
    try { localStorage.setItem(KLUCZ, JSON.stringify(s)); return true; } catch (e) { return false; }
  }

  function otworz(nazwa) {
    if (!('indexedDB' in globalThis)) return Promise.reject(new Error('brak IndexedDB'));
    return new Promise((ok, zle) => {
      const r = indexedDB.open(nazwa, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('odpowiedzi', { autoIncrement: true }); };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => zle(r.error);
      r.onblocked = () => zle(new Error('baza zablokowana'));
    });
  }

  let polaczenie = null;
  function db() {
    if (!polaczenie) polaczenie = otworz(NAZWA_DB).catch(e => { polaczenie = null; throw e; });
    return polaczenie;
  }

  const wszystkie = d => new Promise((ok, zle) => {
    const r = d.transaction('odpowiedzi').objectStore('odpowiedzi').getAll();
    r.onsuccess = () => ok(r.result || []);
    r.onerror = () => zle(r.error);
  });
  /** Zamienia zawartość bazy na podaną listę, w jednej transakcji. */
  const zastap = (d, lista) => new Promise((ok, zle) => {
    const t = d.transaction('odpowiedzi', 'readwrite'), s = t.objectStore('odpowiedzi');
    s.clear(); for (const o of lista) s.add(o);
    t.oncomplete = () => ok(); t.onerror = () => zle(t.error);
  });

  function zapas() { try { return JSON.parse(localStorage.getItem(KLUCZ_ZAPAS) || '[]'); } catch (e) { return []; } }

  async function dodajOdpowiedz(o) {
    try {
      const d = await db();
      await new Promise((ok, zle) => {
        const t = d.transaction('odpowiedzi', 'readwrite');
        t.objectStore('odpowiedzi').add(o);
        t.oncomplete = () => ok();
        t.onerror = () => zle(t.error);
      });
    } catch (e) {
      const l = zapas(); l.push(o);
      try { localStorage.setItem(KLUCZ_ZAPAS, JSON.stringify(l)); } catch (e2) { /* brak miejsca */ }
    }
  }

  /** Odpowiedzi z innego urządzenia (wspólne postępy, 29.11.2026): dokłada te, których tu nie ma (klucz Silnik.kluczOdpowiedzi).
   *  Zwraca, ile doszło. Woła ją jedna wymiana naraz (Wspolne.synchronizuj), więc nic się nie dubluje. */
  async function dodajOdpowiedzi(lista) {
    const K = globalThis.Silnik.kluczOdpowiedzi;
    if (!lista || !lista.length) return 0;
    const jest = new Set((await odpowiedzi()).map(K));
    const nowe = lista.filter(o => !jest.has(K(o)));
    if (!nowe.length) return 0;
    try {
      const d = await db();
      await new Promise((ok, zle) => {
        const t = d.transaction('odpowiedzi', 'readwrite'), s = t.objectStore('odpowiedzi');
        for (const o of nowe) s.add(o);
        t.oncomplete = () => ok(); t.onerror = () => zle(t.error);
      });
    } catch (e) {
      try { localStorage.setItem(KLUCZ_ZAPAS, JSON.stringify(zapas().concat(nowe))); } catch (e2) { /* brak miejsca */ }
    }
    return nowe.length;
  }

  async function odpowiedzi() {
    let lista = [];
    try { lista = await wszystkie(await db()); } catch (e) { /* tylko zapas */ }
    return lista.concat(zapas()).sort((a, b) => a.ts - b.ts);
  }

  /** „Wyczyść wszystko” da się cofnąć: najpierw kopia, potem kasowanie. Bez kopii nic nie kasuje (false). */
  async function wyczysc() {
    let wBazie = false, lista = [];
    try { lista = await wszystkie(await db()); } catch (e) { /* nie ma bazy */ }
    if (lista.length) {
      try { const k = await otworz(NAZWA_KOPII); await zastap(k, lista); k.close(); wBazie = true; } catch (e) { return false; }
    }
    const kopia = { ts: Date.now(), stan: localStorage.getItem(KLUCZ), zapas: localStorage.getItem(KLUCZ_ZAPAS), wBazie };
    try { localStorage.setItem(KLUCZ_KOPII, JSON.stringify(kopia)); } catch (e) { return false; }
    localStorage.removeItem(KLUCZ);
    localStorage.removeItem(KLUCZ_ZAPAS);
    try { await zastap(await db(), []); } catch (e) { /* nie było bazy */ }
    return true;
  }

  function kopia() { try { return JSON.parse(localStorage.getItem(KLUCZ_KOPII) || 'null'); } catch (e) { return null; } }

  /** Przywraca stan sprzed wyczyszczenia. Odpowiedzi z kopii wracają, a te dodane od tamtej pory zostają. */
  async function cofnijWyczyszczenie() {
    const k = kopia();
    if (!k) return false;
    if (k.wBazie) {
      const kd = await otworz(NAZWA_KOPII), d = await db();
      const stare = await wszystkie(kd), nowe = await wszystkie(d);
      await zastap(d, stare.concat(nowe).sort((a, b) => a.ts - b.ts));
      await zastap(kd, []); kd.close();
    }
    if (k.stan) localStorage.setItem(KLUCZ, k.stan); else localStorage.removeItem(KLUCZ);
    if (k.zapas) localStorage.setItem(KLUCZ_ZAPAS, k.zapas);
    localStorage.removeItem(KLUCZ_KOPII);
    return true;
  }

  /** Prośba o trwałe miejsce: telefon nie skasuje danych przy braku miejsca. */
  async function utrwal() {
    try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* nie wspiera */ }
    return false;
  }

  globalThis.Baza = { domyslne, wczytajStan, zapiszStan, dodajOdpowiedz, dodajOdpowiedzi, odpowiedzi, wyczysc, kopia, cofnijWyczyszczenie, utrwal };
})();
