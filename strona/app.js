/* Ekrany aplikacji. Logika nauki jest w silnik.js, zapis w baza.js. */
(function () {
  'use strict';
  const S = globalThis.Silnik, B = globalThis.Baza, P = globalThis.Przestawiane;
  const $ = id => document.getElementById(id);
  const EKRANY = ['start', 'sesja', 'slupek', 'przerwa', 'koniec', 'sloik', 'pin', 'rodzice', 'dni', 'postepy'];
  const DOBRZE = ['Dobrze!', 'Tak!', 'Świetnie!', 'Zgadza się!', 'Super!'];

  let stan = B.wczytajStan();
  // Wspólne postępy: zmiana ustawień dostaje czas (ustawieniaKiedy), żeby na innych urządzeniach wygrała nowsza.
  function kluczUst(s) { return S.kanoniczny(S.doWysylki({ ustawienia: s.ustawienia }).ustawienia); }
  let ostatnieUst = kluczUst(stan);
  let sesja = null, stanPrzed = null;
  let wpisane = '', tryb = 'pytanie', startPytania = 0, numerPytania = 0, uzytoPodpowiedzi = false, czekaDalej = null;
  // Dzielenie z resztą: dwie części odpowiedzi, iloraz ('i') i reszta ('r').
  let wpisaneR = '', czesc = 'i';
  const kolejnosci = {};

  // --- Ogólne ---------------------------------------------------------------------------------

  function ogloś(tekst) { const o = $('ogloszenia'); o.textContent = ''; setTimeout(() => { o.textContent = tekst; }, 30); }

  let przeladujNaStarcie = false; // nowa wersja przyszła w trakcie ćwiczenia: przeładowanie przy powrocie na start
  function pokaz(nazwa) {
    if (nazwa === 'start' && przeladujNaStarcie) { przeladujNaStarcie = false; location.reload(); return; }
    for (const e of EKRANY) $(e).hidden = e !== nazwa;
    document.body.dataset.ekran = nazwa;
    if (nazwa === 'start' && globalThis.Wspolne) setTimeout(() => Wspolne.synchronizuj(), 0);
    const cel = $(nazwa).querySelector('h1, .dzialanie, .slupek-pytanie');
    if (cel) setTimeout(() => cel.focus({ preventScroll: true }), 0);
    window.scrollTo(0, 0);
  }

  /** Kiedy, krótko i wszędzie tak samo (tabela odpowiedzi, historia słoika): dziś sama godzina, wcześniej dzień i miesiąc. */
  function kiedyKrotko(ts) {
    const d = new Date(ts), g = d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? g : `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')} ${g}`;
  }
  const zmianaPkt = x => `${x.zmiana > 0 ? '+' : '−'}${Math.abs(x.zmiana)}`;

  function zapisz() {
    const u = kluczUst(stan);
    if (u !== ostatnieUst) { stan.ustawieniaKiedy = Date.now(); ostatnieUst = u; }
    if (!B.zapiszStan(stan)) ogloś('Brakuje miejsca na zapis. Zwolnij trochę miejsca w urządzeniu.');
  }

  /** Kopia z innego urządzenia połączona ze stanem (Silnik.scalStany). Ten sam obiekt stanu, więc Ctrl+Z dalej działa. */
  function zastapStan(m) {
    for (const k of Object.keys(stan)) if (!(k in m)) delete stan[k];
    Object.assign(stan, m);
    ostatnieUst = kluczUst(stan); zapisz();
    const e = document.body.dataset.ekran;
    if (e === 'start') odswiezStart(); else if (e === 'sloik') odswiezSloik();
  }
  /** „Wyczyść wszystko” przechodzi na inne urządzenia, a jego cofnięcie oddaje im dane (pole czystosc). */
  function nowyStan(s, wyczyszczony) {
    stan = s; ostatnieUst = kluczUst(stan);
    const t = Date.now();
    stan.czystosc = wyczyszczony ? { od: t, kiedy: t } : { od: (stan.czystosc && stan.czystosc.od) || 0, kiedy: t };
    if (wyczyszczony) stan.ustawieniaKiedy = t;
    zapisz();
  }

  // Bez okienek z pytaniami (reguła Jacka z 12.10.2026): program robi, o co poproszono, a wymianę
  // i kasowanie da się cofnąć. Komunikat stoi przy rzeczy, której dotyczy, błąd jest czerwony, i znika sam.
  const czasyKomunikatow = {};
  function powiedz(id, tekst, blad = false) {
    const el = $(id); clearTimeout(czasyKomunikatow[id]);
    el.textContent = tekst; el.classList.toggle('blad', !!(tekst && blad));
    if (tekst) czasyKomunikatow[id] = setTimeout(() => { if (el.textContent === tekst) { el.textContent = ''; el.classList.remove('blad'); } }, 6000);
  }

  /** Napis przycisku Wzornika stoi w <span class="t">, bo tylko tam jest na środku wersalików. */
  function napis(id, tekst) { const b = $(id), t = b.querySelector('.t'); (t || b).textContent = tekst; }

  // Cofnij i ponów (Ctrl+Z, Ctrl+Y, reguła Jacka z 16.10.2026): każda zmiana rodzica i każde przestawienie to krok.
  // Krok z innego stanu (po „Wyczyść wszystko” albo jego cofnięciu) odpada sam, a Ctrl+Z bierze następny.
  const historia = { wstecz: [], naprzod: [] };
  function krok(opis, cofnij, ponow, zawsze = false) {
    historia.wstecz.push({ opis, cofnij, ponow, s: stan, zawsze });
    if (historia.wstecz.length > 50) historia.wstecz.shift();
    historia.naprzod = [];
  }
  async function przejdz(skad, dokad, co, slowo) {
    while (skad.length) {
      const k = skad.pop();
      if (!k.zawsze && k.s !== stan) continue;
      if (await k[co]()) { k.s = stan; dokad.push(k); odswiezPoKroku(); ogloś(`${slowo}: ${k.opis}.`); return true; }
    }
    return false;
  }
  const cofnijKrok = () => przejdz(historia.wstecz, historia.naprzod, 'cofnij', 'Cofnięte');
  const ponowKrok = () => przejdz(historia.naprzod, historia.wstecz, 'ponow', 'Ponowione');
  /** Na telefonie nie ma Ctrl+Z, więc po zmianie bez własnego przycisku „Cofnij” przez 6 s stoi „Cofnij” Wzornika. */
  function cofnijNaChwile() { if (globalThis.JezykWygladu && JezykWygladu.cofnij) JezykWygladu.cofnij(() => { cofnijKrok(); }); }
  function odswiezPoKroku() {
    const e = document.body.dataset.ekran;
    if (e === 'rodzice') { panelSloika(); panelModulow(); polaUstawien(); panelUstawien(); }
    else if (e === 'start') odswiezStart();
    else if (e === 'sloik') odswiezSloik();
  }
  /** Krok cofania dla przestawienia: kolejność przed i po, z powrotem ułożona przez Przestawiane. */
  function przestawienie(nazwa) {
    return (przed, po) => {
      const uloz = l => () => { kolejnosci[nazwa].ustaw(l); panelUstawien(); return true; };
      krok('przestawienie', uloz(przed), uloz(po));
      cofnijNaChwile();
    };
  }

  /** Po pomyłce liczy się tylko „Dalej”: cyfry są przygaszone i nieczynne, żeby było widać, co teraz. */
  function tylkoDalej(ekran, tak) {
    const e = $(ekran);
    e.classList.toggle('czeka-dalej', tak);
    for (const b of e.querySelectorAll('.klawiatura button:not(.klawisz-ok)')) b.setAttribute('aria-disabled', String(tak));
  }

  // Robuxy (29.11.2026) zamiast punktów. Słowo po liczbie, poprzedzone twardą spacją, żeby liczba nie została sama na końcu linii.
  function liczbaRobuxow(n) {
    const r10 = n % 10, r100 = n % 100;
    if (n === 1) return 'Robux';
    if (r10 >= 2 && r10 <= 4 && (r100 < 12 || r100 > 14)) return 'Robuxy';
    return 'Robuxów';
  }
  const cyfry = n => Number(n).toLocaleString('pl-PL');
  const ileR = n => `${cyfry(n)}\u00a0${liczbaRobuxow(n)}`;
  // Opis w dawnych wpisach („wymiana na: 800 Robuxów”): liczba nie może zostać sama na końcu linii.
  const bezPrzerwy = t => String(t).replace(/(\d) (?=\S)/g, '$1\u00a0');
  /** Kara na „Brawo”: jedno spokojne zdanie. */
  function zdanieKary(k) {
    if (!k) return '';
    if (k === 1) return ' Jedna pomyłka kosztowała jednego Robuxa.';
    return ` ${k} ${k % 10 >= 2 && k % 10 <= 4 && (k % 100 < 12 || k % 100 > 14) ? 'pomyłki kosztowały' : 'pomyłek kosztowało'} po Robuxie.`;
  }
  // Budżet na miesiąc (29.11.2026): gdy się skończy, licznik stoi do pierwszego dnia następnego miesiąca. Ćwiczenie działa dalej.
  const BUDZET_KONIEC = t => `Robuxy na ten miesiąc zebrane, nowe od ${new Date(S.nowyMiesiac(t)).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })}.`;
  const budzetTeraz = (t = Date.now()) => S.budzet(stan.sloik.historia, t, stan.ustawienia);
  /** Robuxy z sesji, premii albo czegoś zdobytego, przycięte do tego, co zostało w budżecie miesiąca. */
  function wBudzecie(pkt, teraz) {
    if (!(pkt.punkty > 0)) return pkt;
    const lim = budzetTeraz(teraz).robuxow;
    if (pkt.punkty <= lim) return pkt;
    return lim > 0 ? { ...pkt, punkty: lim, budzet: true } : { ...pkt, punkty: 0, powod: 'budzet', budzet: true };
  }
  /** Kwota w zł po polsku: „200 zł”, „186,50 zł”. */
  const zlote = x => `${Number.isInteger(x) ? x.toLocaleString('pl-PL') : x.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0zł`;
  /** Zdanie o Robuxach na końcu sesji i słupka. */
  function zdanieRobuxow(pkt) {
    if (pkt.punkty > 0) return `+${ileR(pkt.punkty)}. Masz już ${ileR(stan.sloik.punkty)}.${zdanieKary(pkt.kara)}${pkt.budzet ? ` ${BUDZET_KONIEC(Date.now())}` : ''}`;
    if (pkt.powod === 'budzet') return BUDZET_KONIEC(Date.now());
    return pkt.powod === 'limit' ? 'Robuxy na dziś już są zebrane. To ćwiczenie i tak się liczy.' : 'Sesja była krótka, więc tym razem bez Robuxów.';
  }
  // „Ćwicz” według wyboru rodziców (ustawienie cwicz): nazwa na kafelku.
  const NAZWA_CWICZ = { mnozenie: 'mnożenie', dzielenie: 'dzielenie', polowa: 'połowa', klasowka: 'przed klasówką' };
  const WYBORY_CWICZ = ['samo', 'mnozenie', 'dzielenie', 'polowa', 'klasowka'];

  function dzialan(n) {
    const r10 = n % 10, r100 = n % 100;
    if (n === 1) return 'działanie';
    if (r10 >= 2 && r10 <= 4 && (r100 < 12 || r100 > 14)) return 'działania';
    return 'działań';
  }

  // --- Start ----------------------------------------------------------------------------------

  /** Procenty z początku dnia (S.migawka): pierwsze otwarcie dnia zapisuje stan sprzed ćwiczeń, do „Dziś +4%”. */
  function migawkaDnia(teraz) { const m = S.migawka(stan, teraz); if (m) { stan.postepy = m; zapisz(); } }
  function odswiezStart() {
    const teraz = Date.now(), u = stan.ustawienia;
    migawkaDnia(teraz);
    $('postepy-opis').textContent = S.procenty(stan).filter(d => d.id === 'mnozenie' || d.id === 'dzielenie').map(d => `${d.nazwa} ${d.proc}%`).join(' · ');
    const l = S.liczby(stan.dzialania, teraz);
    $('start-data').textContent = new Date(teraz).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
    $('start-tytul').textContent = u.imie ? `Cześć, ${u.imie}!` : 'Cześć!';
    let wstep;
    if (l.widziane === 0) wstep = 'Najpierw krótki sprawdzian tego, co już umiesz. Bez pośpiechu, zegara nie ma.';
    else if (l.niewidziane > 0) wstep = `Sprawdzone już ${l.widziane} ze 100 działań.${l.pewne + l.mistrz ? ` Pewnych masz ${l.pewne + l.mistrz}.` : ''}`;
    else if (l.doPowtorki > 0) wstep = `Na dziś czeka ${l.doPowtorki}\u00a0${dzialan(l.doPowtorki)} do powtórki. Pewnych masz ${l.pewne + l.mistrz} ze 100.`;
    else wstep = `Na dziś wszystko powtórzone. Pewnych masz ${l.pewne + l.mistrz} ze 100.`;
    $('start-wstep').textContent = wstep;
    const dzis = S.sesjeZPunktamiDzis(stan.sloik, teraz);
    $('cwicz-tytul').textContent = NAZWA_CWICZ[u.cwicz] ? `Ćwicz: ${NAZWA_CWICZ[u.cwicz]}` : 'Ćwicz';
    $('cwicz-opis').textContent = budzetTeraz(teraz).robuxow <= 0 ? BUDZET_KONIEC(teraz).replace(', nowe', ' · nowe').replace(/\.$/, '')
      : dzis < u.sesjiDziennie
        ? `${u.sesjiDziennie > 1 ? `5–${5 * u.sesjiDziennie}` : '5'} minut · ${ileR(u.punktyZaSesje)} za każde 5 minut`
        : 'Robuxy na dziś zebrane · dalej bez Robuxów';
    // Kafelek Robuxy: licznik i ile brakuje do następnego stopnia wypłaty; pasek do tego stopnia.
    const n = stan.sloik.punkty, nast = S.PROGI_WYPLAT.find(p => p > n);
    $('sloik-opis').textContent = nast ? `${ileR(n)} · do ${cyfry(nast)} brakuje ${cyfry(nast - n)}` : `${ileR(n)} · najwyższa wypłata czeka`;
    rysujSkale($('sloik-skala'), n, false);
    $('przycisk-klasowka').hidden = u.moduly.klasowka === 'nie';
    // Dział III od 4.12.2026 („Matma Mai”); dział II zostaje w Ustawieniach jako „Klasówka: połowa”.
    $('klasowka-opis').textContent = u.moduly.klasowka === 'ii' ? 'Połowa do 40, podwojenie i × 3, 4, 6' : 'Kąty i skala: 180 minus, połowa, razy 3';

    const m = S.odblokowane(stan.dzialania, u);
    $('przycisk-reszta').hidden = !m.reszta;
    $('przycisk-slupek').hidden = !m.slupek;
    if (m.reszta) {
      const lr = S.liczby(stan.dzialania, teraz, 'reszta');
      // Jak na powitaniu: liczba pewnych dopiero wtedy, gdy jest się czym pochwalić.
      const pewneR = lr.pewne + lr.mistrz;
      $('reszta-opis').textContent = lr.widziane === 0 ? 'Nowe! Na przykład 47 : 5 = 9 r. 2' : pewneR > 0 ? `Pewnych ${pewneR} z ${lr.wszystkich}` : 'Na przykład 47 : 5 = 9 r. 2';
    }
    if (m.slupek) $('slupek-opis').textContent = `Poziom ${stan.slupek.poziom}: ${S.POZIOMY_SLUPKA[stan.slupek.poziom]}`;
    // Przy siedmiu kafelkach (oba moduły otwarte) start robi się zwarty, żeby zmieścić się bez przewijania (styl.css, data-ile).
    $('kafle').dataset.ile = String(Array.from($('kafle').children).filter(e => !e.hidden).length);
  }

  // --- Sesja ----------------------------------------------------------------------------------

  function zacznijSesje(rodzaj = 'tabliczka') {
    odswiezProg();
    migawkaDnia(Date.now());
    stanPrzed = JSON.parse(JSON.stringify(stan.dzialania));
    // Zestaw słabych (najwyżej 3) trzymamy w stanie, żeby był ten sam z sesji na sesję, aż działanie będzie pewne.
    let ust = S.USTAWIENIA;
    if (rodzaj === 'tabliczka') { stan.zestaw = S.zestawSlabych(stan.dzialania, stan.zestaw); stan.zestawRunda = (stan.zestawRunda || 0) + 1; ust = { ...S.USTAWIENIA, zestaw: stan.zestaw, runda: stan.zestawRunda }; }
    sesja = S.nowaSesja(stan.dzialania, Date.now(), ust, Math.random, rodzaj);
    if (rodzaj === 'tabliczka' && S.odblokowane(stan.dzialania, stan.ustawienia).reszta) S.dolozReszte(sesja, stan.dzialania, Date.now(), 2);
    pokaz('sesja');
    nastepne();
  }

  const czytaj = t => t.replace('×', 'razy').replace(':', 'podzielić przez').replace('−', 'minus');

  function biezaceDzialanie() { const w = S.biezace(sesja); return w ? { w, d: S.dzialanie(w.id) } : null; }

  function nastepne() {
    clearTimeout(czekaDalej);
    const b = biezaceDzialanie();
    if (!b) { zakonczSesje(); return; }
    wpisane = ''; wpisaneR = ''; czesc = 'i'; tryb = 'pytanie'; uzytoPodpowiedzi = false;
    tylkoDalej('sesja', false);
    const zReszta = b.d.typ === 'r';
    $('karta').classList.remove('dobrze', 'pokaz');
    $('karta').classList.toggle('z-reszta', zReszta);
    $('r-znak').hidden = !zReszta; $('wpisana-reszta').hidden = !zReszta;
    const t = S.tresc(b.d, b.w.odwroc, b.w.reszta);
    $('dzialanie').textContent = `${t} =`;
    $('dzialanie').setAttribute('aria-label', czytaj(t) + (zReszta ? ', ile to jest i ile zostaje?' : ', ile to jest?'));
    $('informacja').textContent = '';
    $('sposob').textContent = '';
    clearTimeout(czekaPodp); podp = null; pokazKlocki(null); napis('podpowiedz', 'Pomóż mi'); $('nie-lubie').hidden = true;
    napis('klawisz-ok', zReszta ? 'Wpisz resztę' : 'Sprawdź');
    $('podpowiedz').disabled = false;
    swieci = !zReszta && S.znanyKlopot(stan.dzialania, b.d, Date.now());
    swiecPomoc(swieci, true);
    pokazWpisane();
    const proc = Math.round(100 * sesja.i / Math.max(1, sesja.kolejka.length));
    $('postep-pasek').style.width = proc + '%';
    $('postep').setAttribute('aria-valuenow', String(proc));
    // Czas liczony od pokazania pytania. Gdy klatka się narysuje, start przesuwa się na nią,
    // ale tylko jeśli to wciąż to samo pytanie i nic jeszcze nie wpisano.
    startPytania = performance.now(); startProby = startPytania; ostrzez = false;
    const nr = ++numerPytania;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (nr === numerPytania && tryb === 'pytanie' && !wpisane) { startPytania = performance.now(); if (!podp) startProby = startPytania; }
    }));
  }

  // Klocki do sposobu (S.klocki): trudne działanie ze znanych, bez kropek do liczenia (Maja, 28.11.2026: „przecież nie będę ich
  // liczyła”). Etap 0: „= ?” w klockach, etap 1: wyniki klocków i równanie „= ?”, etap 2: wszystko z wynikiem. Pasek przy dzieleniu
  // to równe puste części z podpisem całości. Tekst tylko przez textContent.
  function pokazKlocki(k, etap, zapas) {
    const el = $('klocki'); el.textContent = '';
    if (!k) { el.hidden = true; return; }
    const widac = etap >= 1 || k.kroki.length === 1;
    if (k.podpis) { const p = document.createElement('p'); p.className = 'klocki-podpis'; p.textContent = k.podpis; el.appendChild(p); }
    const rzad = document.createElement('div'); rzad.className = 'klocki-rzad';
    for (const c of k.czesci) {
      const b = document.createElement('div'); b.className = c.minus ? 'klocek klocek-minus' : c.pusty ? 'klocek klocek-pusty' : 'klocek'; b.style.flexGrow = String(c.waga);
      const t = document.createElement('span'); t.className = 'klocek-tekst'; t.textContent = (c.minus ? '− ' : '') + c.tekst; b.appendChild(t);
      if (!c.pusty && c.tekst !== String(c.wynik)) { const w = document.createElement('span'); w.className = 'klocek-wynik'; w.textContent = `= ${widac ? c.wynik : '?'}`; b.appendChild(w); }
      rzad.appendChild(b);
    }
    el.appendChild(rzad);
    if (widac) { const p = document.createElement('p'); p.className = 'klocki-rownanie'; p.textContent = `${k.rownanie} = ${etap >= 2 ? k.wynik : '?'}`; el.appendChild(p); }
    el.hidden = false;
    // Na bardzo niskim ekranie klocki by się nie zmieściły: wtedy ich nie ma, a sposób stoi słowami.
    requestAnimationFrame(() => {
      if (el.hidden || document.documentElement.scrollHeight <= innerHeight + 1) return;
      el.hidden = true; if (zapas) $('sposob').textContent = zapas;
    });
  }

  // Podpowiedzi po błędzie (28.11.2026, raport Gemini Deep Research, część 5): po błędzie albo „Nie wiem” podpowiedź 1 i Maja sama
  // wpisuje wynik. Po kolejnym błędzie, 8 s bez ruchu albo „Inny sposób” podpowiedź 2, potem 3, a dopiero potem wynik. „Nie lubię
  // tej” wyłącza ten sposób dla rodziny. Która podpowiedź idzie pierwsza, decyduje pamięć po 1 i 3 dniach (S.pomocPoOdpowiedzi).
  // Pierwsza odpowiedź liczy się w nauce jak dotąd; dojście do wyniku z podpowiedzią już nie (żeby nie było awansu bez pamięci).
  // b: działanie podpowiedzi (po zapisie pierwszej odpowiedzi sesja pokazuje już następne, więc nie bierzemy bieżącego).
  let podp = null;      // { b, lista, poziom, krok, zapisane, w }: zapisane = pierwsza odpowiedź już jest w nauce, w = jej wynik z S.odpowiedz
  let czekaPodp = null; // 8 s bez ruchu: następna podpowiedź
  // Zgadywanie (28.11.2026, Jacek: „żeby jednak się koncentrowała, a nie tylko mieliła, aż trafi”): zła odpowiedź szybsza niż próg
  // z jej własnych czasów (S.progZgadywania). Po drugim w sesji spokojne zdanie na karcie. Punkty zabierają same pomyłki
  // (S.punktyZaSesje), a „Nie wiem” nic nie kosztuje. startProby: od pokazania pytania albo kolejnej podpowiedzi.
  const UWAGA_ZGADYWANIE = 'Pomyśl chwilę, zanim wpiszesz. Możesz też stuknąć Nie wiem.';
  let startProby = 0, ostrzez = false, progZgad = 1500;
  function odswiezProg() { B.odpowiedzi().then(l => { progZgad = S.progZgadywania(l).ms; }).catch(() => { /* zostaje poprzedni */ }); }
  function liczZgadywanie() {
    if (!sesja) return;
    sesja.zgadywania = (sesja.zgadywania || 0) + 1;
    if (sesja.zgadywania >= 2) { ostrzez = true; $('informacja').textContent = UWAGA_ZGADYWANIE; }
  }
  const info = t => { $('informacja').textContent = ostrzez ? UWAGA_ZGADYWANIE : t; };
  function czekajNaPodpowiedz() {
    clearTimeout(czekaPodp);
    czekaPodp = setTimeout(() => { if (!podp || tryb !== 'pytanie') return; if (wpisane) czekajNaPodpowiedz(); else nastepnaPodpowiedz(); }, 8000);
  }
  // Zielona „Pomóż mi” (29.11.2026): przy znanym kłopocie (S.znanyKlopot) świeci od razu, zanim Maja odpowie, z jednym tętnieniem.
  // Pomoc wzięta z podświetlenia nie zabiera Robuxów (bezKary w odpowiedzi sesji). swieci trzyma stan do następnego pytania.
  let swieci = false;
  function swiecPomoc(tak, tetno) {
    const p = $('podpowiedz');
    p.classList.toggle('pomoc-swieci', tak); p.classList.remove('pomoc-tetni');
    if (tak) { p.setAttribute('aria-label', 'Pomóż mi. To działanie często sprawia kłopot'); if (tetno) { void p.offsetWidth; p.classList.add('pomoc-tetni'); } }
    else p.removeAttribute('aria-label');
  }
  const NAZWA_POMOCY = { slowa: 'słowami', obraz: 'klocki', trzeci: 'inny sposób' };
  /** Kolejna próba w podpowiedzi (od 29.11.2026 w dzienniku dla „Dzień po dniu”): nie liczy się do nauki ani do Robuxów. */
  function zapiszProbe(odp, ok, nieWiem) {
    if (!podp || !podp.zapisane || !sesja) return;
    const b = podp.b, h = podp.lista[Math.min(podp.poziom, podp.lista.length - 1)];
    podp.proba = (podp.proba || 1) + 1;
    B.dodajOdpowiedz({ ts: Date.now(), sesja: sesja.id, faza: sesja.faza, id: b.d.id, tresc: S.tresc(b.d, b.w.odwroc, b.w.reszta), poprawna: S.wynik(b.d),
      odpowiedz: nieWiem ? '' : String(odp), ok: !!ok, nieWiem: !!nieWiem, ms: Math.max(0, Math.round(performance.now() - startProby)), powtorka: !!b.w.powtorka,
      podpowiedz: true, uwagi: `próba ${podp.proba}, podpowiedź: ${NAZWA_POMOCY[h.id] || h.id}`, proba: podp.proba, pomoc: h.id });
  }
  function pokazPodpowiedz() {
    const h = podp.lista[podp.poziom], kr = h.kroki[podp.krok];
    $('sposob').textContent = [h.tekst, kr.pytanie].filter(Boolean).join(' ');
    pokazKlocki(h.klocki, 0, $('sposob').textContent);
    napis('podpowiedz', 'Inny sposób'); swiecPomoc(false);
    $('podpowiedz').disabled = podp.poziom >= podp.lista.length - 1;
    $('nie-lubie').hidden = false;
    ogloś($('sposob').textContent);
    startProby = performance.now();
    czekajNaPodpowiedz();
  }
  function wejdzWPodpowiedzi(b, lista, od, w, nieWiem) {
    podp = { b, lista, poziom: od, krok: 0, zapisane: true, w, proba: 1 };
    tryb = 'pytanie'; wpisane = ''; pokazWpisane();
    info(nieWiem ? 'Spróbujmy razem.' : 'Jeszcze nie. Spróbuj tak:');
    pokazPodpowiedz();
  }
  function nastepnaPodpowiedz() {
    clearTimeout(czekaPodp);
    if (!podp) return;
    podp.poziom += 1; podp.krok = 0; wpisane = ''; pokazWpisane();
    if (podp.poziom < podp.lista.length) { pokazPodpowiedz(); return; }
    if (!podp.zapisane) { sprawdz(true); return; }
    const w = podp.w, b = podp.b; pokazWynik(b, false, w);
  }
  function odpowiedzWPodpowiedzi() {
    const b = podp.b, W = S.wynik(b.d), v = Number(wpisane);
    const h = podp.lista[podp.poziom], kr = h.kroki[podp.krok], ostatni = podp.krok >= h.kroki.length - 1;
    if (v === W) { zapiszProbe(v, true); sukcesPodpowiedzi(); return; }
    if (!ostatni && v === kr.odp) {
      podp.krok += 1;
      const co = /^Ile to (.*)\?$/.exec(kr.pytanie);
      $('sposob').textContent = `${co ? `Dobrze! ${co[1]} = ${kr.odp}.` : `Dobrze, ${kr.odp}.`} ${h.kroki[podp.krok].pytanie}`;
      wpisane = ''; pokazWpisane();
      pokazKlocki(h.klocki, 1, $('sposob').textContent);
      ogloś($('sposob').textContent); startProby = performance.now(); czekajNaPodpowiedz();
      return;
    }
    if (!ostatni || podp.zapisane) { zapiszProbe(v, false); const szybko = performance.now() - startProby < progZgad; nastepnaPodpowiedz(); if (szybko) liczZgadywanie(); } else sprawdz(false);
  }
  function sukcesPodpowiedzi() {
    clearTimeout(czekaPodp);
    const b = podp.b, h = podp.lista[podp.poziom];
    stan.pomoce = S.pomocPomogla(stan.pomoce, b.d, h.id, Date.now());
    if (!podp.zapisane) { zapisz(); sprawdz(false); return; } // „Pomóż mi”: odpowiedź się liczy, bez awansu
    zapisz();
    const w = podp.w; podp = null;
    tryb = 'dobrze';
    $('karta').classList.add('dobrze'); $('nie-lubie').hidden = true; napis('podpowiedz', 'Pomóż mi'); $('podpowiedz').disabled = true;
    $('informacja').textContent = 'Dobrze! Sama doszłaś do wyniku.';
    if (h.klocki) pokazKlocki(h.klocki, 2); else $('sposob').textContent = `${S.tresc(b.d, b.w.odwroc)} = ${S.wynik(b.d)}`;
    ogloś(`Dobrze. ${S.tresc(b.d, b.w.odwroc)} to ${S.wynik(b.d)}.`);
    czekaDalej = setTimeout(() => po(w), 1200);
  }
  function zReszta() { const b = podp ? podp.b : sesja && biezaceDzialanie(); return !!(b && b.d.typ === 'r'); }

  function pokazWpisane() {
    $('wpisana').textContent = wpisane || '\u00a0';
    $('wpisana-reszta').textContent = wpisaneR || '\u00a0';
    const r = zReszta() && tryb === 'pytanie';
    $('wpisana').classList.toggle('aktywna-czesc', r && czesc === 'i');
    $('wpisana-reszta').classList.toggle('aktywna-czesc', r && czesc === 'r');
    if (zReszta() && tryb === 'pytanie') napis('klawisz-ok', czesc === 'i' ? 'Wpisz resztę' : 'Sprawdź');
  }

  function dopisz(v, k) { return v.length < 3 ? (v === '0' ? '' : v) + k : v; }

  function klawisz(k) {
    if (tryb === 'pokazano') { if (k === 'ok') dalej(); return; }
    if (tryb !== 'pytanie') return;
    const r = zReszta();
    if (/^[0-9]$/.test(k)) {
      if (r && czesc === 'r') wpisaneR = dopisz(wpisaneR, k); else wpisane = dopisz(wpisane, k);
      pokazWpisane(); if (podp) czekajNaPodpowiedz();
    } else if (k === 'usun') {
      if (r && czesc === 'r') { if (wpisaneR) wpisaneR = wpisaneR.slice(0, -1); else czesc = 'i'; }
      else wpisane = wpisane.slice(0, -1);
      pokazWpisane(); if (podp) czekajNaPodpowiedz();
    } else if (k === 'ok') {
      if (r && czesc === 'i') { if (wpisane) { czesc = 'r'; pokazWpisane(); } }
      else if (r) { if (wpisane && wpisaneR) sprawdz(false); }
      else if (wpisane) { if (podp) odpowiedzWPodpowiedzi(); else sprawdz(false); }
    } else if (k === 'nie-wiem') { if (podp && podp.zapisane) { zapiszProbe('', false, true); nastepnaPodpowiedz(); } else sprawdz(true); }
  }
  async function sprawdz(nieWiem) {
    const b = biezaceDzialanie(); if (!b) return;
    // „Pomóż mi” przed odpowiedzią: która podpowiedź była (do „Dzień po dniu”).
    const pomocId = podp && !podp.zapisane && podp.lista.length ? podp.lista[Math.min(podp.poziom, podp.lista.length - 1)].id : '';
    const ms = Math.max(0, Math.round(performance.now() - startPytania));
    const r = b.d.typ === 'r';
    const poprawna = S.wynik(b.d), poprawnaR = r ? b.w.reszta : null;
    const okI = !nieWiem && Number(wpisane) === poprawna;
    const okR = !r || (!nieWiem && Number(wpisaneR) === poprawnaR);
    const ok = okI && okR;
    const msProby = Math.round(performance.now() - startProby);
    const szybko = !ok && !nieWiem && (r ? msProby / 1.5 : msProby) < progZgad;
    if (szybko) liczZgadywanie();
    const teraz = Date.now();
    // Z podpowiedzią dobrze, ale bez awansu: to jeszcze nie jest wynik z pamięci.
    // Przy reszcie są dwie liczby do wpisania, więc próg czasu jest o połowę dłuższy.
    const msDoOceny = uzytoPodpowiedzi ? Math.max(ms, S.USTAWIENIA.szybkoMs * 2 + 1) : (r ? Math.round(ms / 1.5) : ms);
    const faza = sesja.faza, sesjaId = sesja.id, tresc = S.tresc(b.d, b.w.odwroc, b.w.reszta), powtorka = !!b.w.powtorka;
    const w = S.odpowiedz(sesja, stan.dzialania, { ok, ms: msDoOceny, nieWiem, teraz });
    if (uzytoPodpowiedzi && swieci) { const o = sesja.odpowiedzi[sesja.odpowiedzi.length - 1]; if (o) o.bezKary = true; }
    stan.dzialania = w.stan;
    // Pamięć po podpowiedzi: dobra pierwsza odpowiedź bez pomocy po 1 i 3 dniach to punkt dla podpowiedzi (S.pomocPoOdpowiedzi).
    if (!uzytoPodpowiedzi) stan.pomoce = S.pomocPoOdpowiedzi(stan.pomoce, b.d.id, ok, teraz);
    zapisz();
    let uwagi = '';
    if (r && !nieWiem && !ok) uwagi = okI ? 'iloraz dobrze, reszta inna' : okR ? 'reszta dobrze, iloraz inny' : 'iloraz i reszta inne';
    if (r && !nieWiem && Number(wpisaneR) >= b.d.a) uwagi += (uwagi ? '; ' : '') + 'reszta nie mniejsza od dzielnika';
    if (szybko) uwagi += (uwagi ? '; ' : '') + 'na szybko';
    B.dodajOdpowiedz({
      ts: teraz, sesja: sesjaId, faza, id: b.d.id, tresc,
      poprawna: r ? `${poprawna} r. ${poprawnaR}` : poprawna,
      odpowiedz: nieWiem ? '' : (r ? `${wpisane} r. ${wpisaneR}` : wpisane),
      ok, nieWiem, ms, powtorka, podpowiedz: uzytoPodpowiedzi, uwagi, proba: 1,
      ...(pomocId ? { pomoc: pomocId } : {}), ...(swieci ? { podswietlona: true } : {}),
    });

    $('podpowiedz').disabled = true; swiecPomoc(false);
    if (ok) {
      clearTimeout(czekaPodp); podp = null; $('nie-lubie').hidden = true; napis('podpowiedz', 'Pomóż mi');
      tryb = 'dobrze';
      $('karta').classList.add('dobrze');
      $('informacja').textContent = DOBRZE[Math.floor(Math.random() * DOBRZE.length)];
      czekaDalej = setTimeout(() => po(w), 700);
    } else {
      // Po błędzie podpowiedź, a nie wynik (raport, część 5). Bez podpowiedzi zostaje: reszta, sygnał ucieczki i koniec podpowiedzi.
      const zPomocy = podp; podp = null;
      const lista = r || w.sygnal === 'ucieczka' ? [] : zPomocy ? zPomocy.lista : S.kolejnoscPomocy(stan.pomoce, b.d, b.w.odwroc);
      const od = zPomocy ? zPomocy.poziom + 1 : 0;
      if (od < lista.length) wejdzWPodpowiedzi(b, lista, od, w, nieWiem);
      else pokazWynik(b, nieWiem, w);
    }
  }

  /** Dobry wynik na karcie, sposób klockami i „Dalej”: po ostatniej podpowiedzi albo gdy podpowiedzi nie ma. */
  function pokazWynik(b, nieWiem, w) {
    clearTimeout(czekaPodp); podp = null;
    const r = b.d.typ === 'r', poprawna = S.wynik(b.d), poprawnaR = r ? b.w.reszta : null, tresc = S.tresc(b.d, b.w.odwroc, b.w.reszta);
    $('nie-lubie').hidden = true; napis('podpowiedz', 'Pomóż mi'); $('podpowiedz').disabled = true;
      tryb = 'pokazano';
      $('karta').classList.add('pokaz');
      wpisane = String(poprawna); if (r) wpisaneR = String(poprawnaR);
      pokazWpisane();
      info(nieWiem ? 'Nic się nie stało. Tyle to jest.' : 'Tyle to jest. Wróci za chwilę.');
      $('sposob').textContent = r
        ? `${b.d.a} × ${poprawna} = ${b.d.a * poprawna}, a do ${b.d.a * poprawna + poprawnaR} zostaje ${poprawnaR}.`
        : S.sposob(b.d, b.w.odwroc);
      if (!r) {
        // Klocki ze znanych działań z wynikiem; przy dzieleniu klocki mnożenia, które je sprawdza, i zdanie „bo”.
        const k = S.klocki(b.d, b.w.odwroc), zapas = $('sposob').textContent;
        if (b.d.typ === 'd') $('sposob').textContent = `${b.d.p} : ${b.d.a} = ${b.d.b}, bo ${b.d.a} × ${b.d.b} = ${b.d.p}`;
        else if (b.d.typ === 'q' || b.d.typ === 'c') {
          const n = b.d.typ === 'q' ? b.d.a : 180, przez = b.d.typ === 'q' ? b.d.b : b.d.a + 1;
          $('sposob').textContent = `${n} : ${przez} = ${poprawna}, bo ${przez} × ${poprawna} = ${n}`;
        }
        else if (k) $('sposob').textContent = '';
        pokazKlocki(k, 2, zapas);
      }      napis('klawisz-ok', 'Dalej');
      tylkoDalej('sesja', true);
      sesja._poOdpowiedzi = w;
      ogloś(`${czytaj(tresc)} to ${poprawna}${r ? `, reszty ${poprawnaR}` : ''}.`);
  }

  function dalej() { if (tryb === 'pokazano' && sesja && sesja._poOdpowiedzi) { const w = sesja._poOdpowiedzi; sesja._poOdpowiedzi = null; po(w); } }

  function po(w) {
    if (!sesja) return;
    if (w.sygnal === 'ucieczka' && !w.koniec) { tryb = 'przerwa'; przerwaZ = 'sesja'; pokaz('przerwa'); return; }
    if (w.koniec) { zakonczSesje(); return; }
    nastepne();
  }

  let ostatniRodzaj = 'tabliczka'; // „Jeszcze 5 minut” na ekranie „Brawo” zaczyna ten sam rodzaj ćwiczenia
  function zakonczSesje() {
    clearTimeout(czekaDalej); clearTimeout(czekaPodp); podp = null;
    if (!sesja) { pokaz('start'); return; }
    const s = sesja; sesja = null; tryb = 'koniec'; ostatniRodzaj = s.rodzaj;
    if (!s.odpowiedzi.length) { odswiezStart(); pokaz('start'); return; }
    const teraz = Date.now(), u = stan.ustawienia;
    const pod = S.podsumowanie(s, stanPrzed, stan.dzialania);
    const pkt = wBudzecie(S.punktyZaSesje(stan.sloik, s, teraz, u), teraz);
    if (pkt.punkty > 0) {
      stan.sloik.punkty += pkt.punkty;
      stan.sloik.historia.push({ ts: teraz, zmiana: pkt.punkty, powod: 'sesja' });
    }
    stan.sesje.push({ id: s.id, rodzaj: s.rodzaj, start: s.start, koniec: teraz, faza: s.faza, pytan: pod.pytan, dobrze: pod.dobrze, punkty: pkt.punkty });
    if (stan.sesje.length > 500) stan.sesje = stan.sesje.slice(-500);
    const zdPremii = dodajPremie(teraz);
    zapisz();
    if (globalThis.Wspolne) Wspolne.synchronizuj();
    $('koniec-tytul').textContent = pod.dobrze > 0 ? 'Brawo!' : 'Koniec na dziś';
    const z = $('koniec-zdania'); z.textContent = '';
    for (const t of pod.zdania.concat(zdPremii)) { const p = document.createElement('p'); p.textContent = t; z.appendChild(p); }
    const kartka = S.doKartki(s), lista = $('koniec-kartka-lista');
    lista.textContent = '';
    for (const t of kartka) { const li = document.createElement('li'); li.textContent = t; lista.appendChild(li); }
    $('koniec-kartka').hidden = !kartka.length;
    $('koniec-punkty').textContent = zdanieRobuxow(pkt);
    pokaz('koniec');
  }

  // --- Słupek -------------------------------------------------------------------------------------

  let sl = null;          // sesja słupka: { id, start, zadan, nr, odpowiedzi, ostatnie, ostatniaPrzerwa, poziomNaStart }
  let zad = null;         // bieżące zadanie: { zadanie, uklad, cur, pomylki, zle, podpowiedz, start }
  let wpisaneS = '', trybS = 'pytanie', startKroku = 0, czekaS = null, przerwaZ = 'sesja';

  function zacznijSlupek() {
    const teraz = Date.now();
    migawkaDnia(teraz);
    sl = { id: `s${teraz}`, rodzaj: 'slupek', start: teraz, zadan: Math.max(1, Math.min(6, stan.ustawienia.zadanSlupka || 3)), nr: 0, odpowiedzi: [], ostatnie: [], ostatniaPrzerwa: -10, poziomNaStart: stan.slupek.poziom };
    pokaz('slupek');
    noweZadanie();
  }

  function noweZadanie(poziom) {
    const { dzielna, dzielnik } = S.zadanieSlupek(poziom || stan.slupek.poziom);
    const zadanie = S.slupek(dzielna, dzielnik);
    zad = { zadanie, uklad: S.ukladSlupka(zadanie), cur: 0, pomylki: [], zle: new Set(), podpowiedz: false, start: Date.now() };
    nastepnyKrok();
  }

  function nastepnyKrok() {
    clearTimeout(czekaS);
    wpisaneS = ''; trybS = zad.cur >= zad.zadanie.kroki.length ? 'gotowe' : 'pytanie';
    tylkoDalej('slupek', trybS === 'gotowe');
    $('slupek-karta').classList.remove('dobrze', 'pokaz');
    $('slupek-podpowiedz').disabled = trybS !== 'pytanie';
    napis('slupek-ok', 'Sprawdź');
    $('slupek-info').textContent = '';
    const proc = Math.round(100 * (sl.nr + zad.cur / Math.max(1, zad.zadanie.kroki.length)) / sl.zadan);
    $('slupek-postep-pasek').style.width = proc + '%';
    $('slupek-postep').setAttribute('aria-valuenow', String(proc));
    if (trybS === 'gotowe') { zadanieGotowe(); return; }
    rysujSlupek(); pokazPytanieS();
    startKroku = performance.now();
  }

  /** Kratka słupka: wszystko do bieżącego kroku, bieżące miejsce zaznaczone, nic dalej. */
  function rysujSlupek() {
    const u = zad.uklad, cur = zad.cur, gotowe = cur >= zad.zadanie.kroki.length;
    // Kratka tak duża, jak się da (najwyżej 40 px), ale cała w karcie; poniżej 22 px raczej przewijamy.
    const ramka = t0 => t0.closest('.slupek-ramka');
    const t = $('slupek-tabela'); t.textContent = '';
    const r0 = ramka(t);
    if (r0 && r0.clientHeight > 0) {
      const k = Math.max(22, Math.min(40, Math.floor((r0.clientHeight - 8) / u.wierszy), Math.floor((r0.clientWidth - 8) / u.kolumn)));
      r0.style.setProperty('--k', `${k}px`);
    }
    const kom = [];
    for (let r = 0; r < u.wierszy; r++) { const tr = t.insertRow(); kom.push([]); for (let c = 0; c < u.kolumn; c++) kom[r].push(tr.insertCell()); }
    for (const k of u.komorki) {
      const td = kom[k.r][k.c];
      if (k.krok < cur || (gotowe && k.krok <= cur) || (k.rola === 'znak' && k.krok === cur && !gotowe)) {
        td.textContent = k.txt;
        td.classList.add(`rola-${k.rola}`);
        if (zad.zle.has(k.krok)) td.classList.add('poprawione');
      }
      if (k.rola === 'dzielna' && zad.zadanie.kroki.some((s, i) => i < cur && s.typ === 'sciagnij' && 1 + s.kol === k.c)) td.classList.add('uzyta');
    }
    for (const k of u.kreski) if (k.krok <= cur || gotowe) kom[k.r][k.c].classList.add('kreska');
    if (!gotowe) {
      for (const p of u.uwagi[cur]) kom[p.r][p.c].classList.add('uwaga');
      const cel = u.cele[cur];
      kom[cel.r][cel.c].classList.add('cel');
      if (trybS !== 'pytanie') {
        // Po odpowiedzi: wpisana liczba w swoim miejscu (dobra albo pokazana).
        for (const k of u.komorki) if (k.krok === cur) { const td = kom[k.r][k.c]; td.textContent = k.txt; td.classList.add(`rola-${k.rola}`, trybS === 'pokazano' ? 'poprawione' : 'swieze'); }
      }
      // Przewijamy tylko kratkę (nie stronę), żeby bieżące miejsce było widać pod przypiętymi wierszami.
      const tdCel = kom[cel.r][cel.c];
      setTimeout(() => {
        if (!r0) return;
        const a = r0.getBoundingClientRect(), b = tdCel.getBoundingClientRect();
        const gora = a.top + 2 * tdCel.offsetHeight;
        if (b.bottom > a.bottom) r0.scrollTop += b.bottom - a.bottom + 4;
        else if (b.top < gora && cel.r > 1) r0.scrollTop -= gora - b.top + 4;
      }, 0);
    }
  }

  function pokazPytanieS() {
    const k = zad.zadanie.kroki[zad.cur];
    const { pytanie } = S.pytanieKroku(k, zad.zadanie.dzielnik);
    const p = $('slupek-pytanie'); p.textContent = '';
    const t = document.createElement('span'); t.textContent = pytanie + ' '; p.appendChild(t);
    const o = document.createElement('span'); o.className = 'slupek-odp'; o.textContent = wpisaneS || '\u00a0'; p.appendChild(o);
  }

  function klawiszSlupek(k) {
    if (!zad) return;
    if (trybS === 'pokazano') { if (k === 'ok') { zad.cur += 1; nastepnyKrok(); } return; }
    if (trybS === 'gotowe') { if (k === 'ok') poZadaniu(); return; }
    if (trybS !== 'pytanie') return;
    if (/^[0-9]$/.test(k)) { if (wpisaneS.length < 3) { wpisaneS = (wpisaneS === '0' ? '' : wpisaneS) + k; pokazPytanieS(); } }
    else if (k === 'usun') { wpisaneS = wpisaneS.slice(0, -1); pokazPytanieS(); }
    else if (k === 'ok') { if (wpisaneS) sprawdzKrok(false); }
    else if (k === 'nie-wiem') sprawdzKrok(true);
  }

  function sprawdzKrok(nieWiem) {
    const k = zad.zadanie.kroki[zad.cur], d = zad.zadanie.dzielnik;
    const ms = Math.round(performance.now() - startKroku);
    const wpisana = wpisaneS;
    const ok = !nieWiem && Number(wpisana) === k.odp;
    sl.ostatnie.push({ ok, ms, nieWiem });
    $('slupek-podpowiedz').disabled = true;
    if (ok) {
      trybS = 'dobrze';
      $('slupek-karta').classList.add('dobrze');
      rysujSlupek();
      czekaS = setTimeout(() => { zad.cur += 1; nastepnyKrok(); }, 450);
      return;
    }
    zad.pomylki.push(nieWiem ? 'nie wiem' : S.rodzajPomylki(k, d, wpisana));
    zad.zle.add(zad.cur);
    trybS = 'pokazano';
    $('slupek-karta').classList.add('pokaz');
    rysujSlupek();
    wpisaneS = String(k.odp); pokazPytanieS();
    $('slupek-info').textContent = (nieWiem ? 'Nic się nie stało. ' : '') + S.wyjasnienieKroku(k, d, nieWiem ? '' : wpisana);
    napis('slupek-ok', 'Dalej');
    tylkoDalej('slupek', true);
    // Dwie szybkie pomyłki pod rząd: chwila oddechu (nie częściej niż co 3 kroki).
    const dwie = sl.ostatnie.slice(-2);
    if (dwie.length === 2 && dwie.every(o => !o.ok && !o.nieWiem && o.ms < S.USTAWIENIA.ucieczkaMs) && sl.ostatnie.length - sl.ostatniaPrzerwa >= 3) {
      sl.ostatniaPrzerwa = sl.ostatnie.length;
      przerwaZ = 'slupek'; trybS = 'przerwa';
      setTimeout(() => pokaz('przerwa'), 900);
    }
  }

  function zadanieGotowe() {
    const z = zad.zadanie, teraz = Date.now();
    rysujSlupek();
    const wynik = `${z.iloraz}${z.reszta ? ` r. ${z.reszta}` : ''}`;
    $('slupek-pytanie').textContent = `${z.dzielna} : ${z.dzielnik} = ${wynik}`;
    $('slupek-info').textContent = `Sprawdzenie: ${z.iloraz} × ${z.dzielnik}${z.reszta ? ` + ${z.reszta}` : ''} = ${z.dzielna}. ${zad.pomylki.length ? 'Zrobione!' : 'Bez jednej pomyłki!'}`;
    $('slupek-karta').classList.add('dobrze');
    napis('slupek-ok', 'Dalej'); // stałe słowa procesu: Sprawdź i Dalej, a na ekranie końca Gotowe
    const poziom = stan.slupek.poziom;
    stan.slupek = S.poZadaniuSlupek(stan.slupek, zad.pomylki.length);
    const hist = (stan.slupek.historia || []).concat([{ ts: teraz, tresc: `${z.dzielna} : ${z.dzielnik}`, poziom, pomylki: zad.pomylki }]);
    stan.slupek.historia = hist.slice(-20);
    zapisz();
    const o = { ts: teraz, sesja: sl.id, faza: `poziom ${poziom}`, id: `s:${z.dzielna}:${z.dzielnik}`, tresc: `${z.dzielna} : ${z.dzielnik}`,
      poprawna: wynik, odpowiedz: wynik, ok: zad.pomylki.length === 0, nieWiem: false, ms: teraz - zad.start, powtorka: false, podpowiedz: zad.podpowiedz,
      uwagi: zad.pomylki.length ? `pomyłki: ${zad.pomylki.join(', ')}` : '' };
    sl.odpowiedzi.push(o);
    B.dodajOdpowiedz(o);
    sl.nr += 1;
    ogloś(`${z.dzielna} podzielić przez ${z.dzielnik} to ${z.iloraz}${z.reszta ? `, reszty ${z.reszta}` : ''}.`);
  }

  function poZadaniu() { if (sl.nr >= sl.zadan) koniecSlupka(); else noweZadanie(); }

  function koniecSlupka() {
    clearTimeout(czekaS);
    if (!sl) { pokaz('start'); return; }
    const s = sl; sl = null; zad = null; trybS = 'koniec'; ostatniRodzaj = 'slupek';
    if (!s.odpowiedzi.length) { odswiezStart(); pokaz('start'); return; }
    const teraz = Date.now(), u = stan.ustawienia;
    const pkt = wBudzecie(S.punktyZaSesje(stan.sloik, { i: s.nr, kolejka: new Array(s.zadan), odpowiedzi: s.odpowiedzi }, teraz, u), teraz);
    if (pkt.punkty > 0) { stan.sloik.punkty += pkt.punkty; stan.sloik.historia.push({ ts: teraz, zmiana: pkt.punkty, powod: 'sesja' }); }
    const bez = s.odpowiedzi.filter(o => o.ok).length;
    stan.sesje.push({ id: s.id, rodzaj: 'slupek', start: s.start, koniec: teraz, faza: 'slupek', pytan: s.odpowiedzi.length, dobrze: bez, punkty: pkt.punkty });
    const zdPremii = dodajPremie(teraz);
    zapisz();
    if (globalThis.Wspolne) Wspolne.synchronizuj();
    $('koniec-tytul').textContent = 'Brawo!';
    const zd = [`Zadań w słupku: ${s.odpowiedzi.length}.`];
    if (bez > 0) zd.push(bez === s.odpowiedzi.length ? 'Wszystkie bez jednej pomyłki.' : `Bez jednej pomyłki: ${bez}.`);
    if (stan.slupek.poziom > s.poziomNaStart) zd.push(`Następnym razem nowy poziom: ${S.POZIOMY_SLUPKA[stan.slupek.poziom]}.`);
    const z = $('koniec-zdania'); z.textContent = '';
    for (const t of zd.concat(zdPremii)) { const p = document.createElement('p'); p.textContent = t; z.appendChild(p); }
    $('koniec-punkty').textContent = zdanieRobuxow(pkt);
    pokaz('koniec');
  }

  // --- Słoik -------------------------------------------------------------------------------------

  /** Premie za postęp (S.premie): punkty i wpis w historii słoika, a dla ekranu „Brawo” zdania z liczbą punktów. */
  function dodajPremie(teraz) {
    const w = S.premie(stan, teraz, stan.ustawienia);
    stan.sloik.progPewnych = w.prog; stan.sloik.seriaDzien = w.seriaDzien;
    const zdania = [];
    for (const p of w.lista) {
      const n = Math.min(p.punkty, budzetTeraz(teraz).robuxow); // premia też mieści się w budżecie miesiąca
      if (n <= 0) continue;
      stan.sloik.punkty += n; stan.sloik.historia.push({ ts: teraz, zmiana: n, powod: 'premia', opis: p.opis });
      zdania.push(`Premia +${ileR(n)}: ${p.zdanie}`);
    }
    return zdania;
  }

  // Robuxy (29.11.2026, Jacek przez „Matma Mai”: „słoik jest zbyt skomplikowany – robimy po prostu same Robuxy”). Maja sama
  // wybiera stopień (40 … 3150), gdy licznik go osiągnął, i wypłaca. Wypłata zeruje licznik, reszta przepada. Od 800 trzeba hasła
  // od rodziców (S.hasloRowne). Wypłatę cofa Ctrl+Z, a na telefonie „Cofnij” przez 6 s. Wybór stopnia to nie okienko: pod stopniami
  // stoi blok z tym, co wypłata zrobi z licznikiem, i jeden przycisk „Wypłać”.
  /** Skala całej drogi od 0 do 3150 z kreską przy każdym przystanku; z liczbami na ekranie Robuxów, bez nich na kafelku. */
  function rysujSkale(el, n, zLiczbami) {
    if (!el.firstChild) {
      const tor = document.createElement('span'); tor.className = 'skala-tor';
      const pas = document.createElement('span'); pas.className = 'skala-pasek'; tor.appendChild(pas); el.appendChild(tor);
      S.PROGI_WYPLAT.forEach((p, i) => {
        const x = `${(100 * S.miejscePrzystanku(i)).toFixed(4)}%`;
        const k = document.createElement('span'); k.className = 'skala-kreska'; k.style.left = x; k.dataset.prog = String(p); el.appendChild(k);
        if (zLiczbami) { const o = document.createElement('span'); o.className = 'skala-opis'; o.style.left = x; o.dataset.prog = String(p); o.textContent = cyfry(p); el.appendChild(o); }
      });
    }
    const ost = S.miejscePrzystanku(S.PROGI_WYPLAT.length - 1);
    el.querySelector('.skala-pasek').style.width = `${(100 * Math.min(1, S.naSkali(n) / ost)).toFixed(2)}%`;
    for (const e of el.querySelectorAll('[data-prog]')) e.classList.toggle('osiagniety', Number(e.dataset.prog) <= n);
    if (zLiczbami) el.setAttribute('aria-label', `${ileR(n)} na drodze do ${cyfry(S.PROGI_WYPLAT[S.PROGI_WYPLAT.length - 1])}. Przystanki: ${S.PROGI_WYPLAT.map(cyfry).join(', ')}.`);
  }
  let wybranyProg = 0;
  function pokazSloik(zeStartu) {
    if (zeStartu === true) { wybranyProg = 0; $('wyplata-info').textContent = ''; $('wyplata-haslo').value = ''; powiedz('wyplata-blad', ''); }
    odswiezSloik();
    pokaz('sloik');
  }
  function odswiezSloik() {
    const u = stan.ustawienia, n = stan.sloik.punkty;
    if (wybranyProg > n) wybranyProg = 0;
    $('sloik-punkty').textContent = cyfry(n);
    $('sloik-jednostka').textContent = `\u00a0${liczbaRobuxow(n)}`;
    const moge = S.PROGI_WYPLAT.filter(p => p <= n), nast = S.PROGI_WYPLAT.find(p => p > n), naj = moge[moge.length - 1];
    $('sloik-cel').textContent = !moge.length ? `Do pierwszej wypłaty (${nast}) brakuje ${cyfry(nast - n)}.`
      : `Możesz wypłacić ${cyfry(naj)}.${nast ? ` Do ${cyfry(nast)} brakuje ${cyfry(nast - n)}.` : ''}`;
    rysujSkale($('skala'), n, true);
    for (const b of $('progi').children) {
      const p = Number(b.dataset.prog);
      b.disabled = p > n; b.setAttribute('aria-pressed', String(p === wybranyProg));
    }
    const p = wybranyProg;
    $('wyplata').hidden = !p;
    if (p) {
      $('wyplata-opis').textContent = `Wypłata ${cyfry(p)}. Licznik wróci do zera${n > p ? `, przepadnie ${cyfry(n - p)}` : ''}.`;
      $('wyplata-haslo-wiersz').hidden = p < S.HASLO_OD;
      napis('wyplac', `Wypłać ${cyfry(p)}`);
    }
    $('sloik-zasady').textContent = (budzetTeraz().robuxow <= 0 ? `${BUDZET_KONIEC(Date.now())} ` : `${ileR(u.punktyZaSesje)} za każde 5 minut, najwyżej ${u.sesjiDziennie} razy dziennie. `)
      + `Wypłata zeruje licznik, więc opłaca się poczekać. Od ${S.HASLO_OD} trzeba hasła od rodziców.`;
    // Trzy ostatnie wpisy: tu dziecko widzi bonus od rodziców („Za co (dziecko to zobaczy)”) i swoje wypłaty.
    const ostatnio = stan.sloik.historia.slice(-3).reverse(), ul = $('sloik-ostatnio'); ul.textContent = '';
    for (const x of ostatnio) {
      const li = document.createElement('li');
      li.textContent = x.powod === 'wyplata' ? `Wypłata ${ileR(x.robuxy)} · ${kiedyKrotko(x.ts)}`
        : `${zmianaPkt(x)} ${x.powod === 'bonus' ? (x.opis || 'bonus od rodziców') : opisWpisu(x)} · ${kiedyKrotko(x.ts)}`;
      ul.appendChild(li);
    }
    $('sloik-ostatnio-tytul').hidden = ul.hidden = !ostatnio.length;
  }
  function opisWpisu(x) {
    if (x.powod === 'sesja') return 'za sesję';
    if (x.powod === 'premia') return `premia: ${x.opis}`;
    if (x.powod === 'bonus') return `bonus${x.opis ? `: ${x.opis}` : ''}`;
    if (x.powod === 'wyplata') return `wypłata ${ileR(x.robuxy)}`;
    return bezPrzerwy(x.opis || 'wymiana na nagrodę');
  }
  const zdanieWyplaty = p => `Wypłacone: ${ileR(p)}. Powiedz rodzicom.`;
  function wyplac() {
    const p = wybranyProg;
    if (!p || stan.sloik.punkty < p) return;
    if (p >= S.HASLO_OD && !S.hasloRowne($('wyplata-haslo').value, stan.ustawienia.haslo)) {
      powiedz('wyplata-blad', 'To nie to hasło. Zapytaj rodziców.', true);
      $('wyplata-haslo').value = ''; $('wyplata-haslo').focus();
      return;
    }
    // Wpis zdejmuje cały licznik; ponowienie (Ctrl+Y) to nowy wpis z nowym czasem i z tym, co jest wtedy na liczniku.
    // Kwota w zł po cenie z dnia wypłaty (statystyki rodziców).
    const wpis = () => ({ ts: Date.now(), zmiana: -stan.sloik.punkty, powod: 'wyplata', robuxy: p, opis: `wypłata ${p}`, zl: Math.round(p * budzetTeraz().cena100Zl) / 100 });
    let w = wpis();
    dodajWpis(w);
    krok('wypłata', () => { const ok = usunWpis(w); if (ok) $('wyplata-info').textContent = 'Wypłata cofnięta.'; return ok; },
      () => { if (stan.sloik.punkty < p) return false; w = wpis(); const ok = dodajWpis(w); if (ok) $('wyplata-info').textContent = zdanieWyplaty(p); return ok; });
    cofnijNaChwile();
    wybranyProg = 0; $('wyplata-haslo').value = ''; powiedz('wyplata-blad', '');
    $('wyplata-info').textContent = zdanieWyplaty(p);
    odswiezSloik();
    if (globalThis.Wspolne) Wspolne.synchronizuj();
  }

  // --- Rodzice -------------------------------------------------------------------------------------

  let pinTryb = 'wpisz';
  function pokazPin() {
    pinTryb = stan.ustawienia.pin ? 'wpisz' : 'ustaw';
    $('pin-tytul').textContent = 'Dla rodziców';
    $('pin-opis').textContent = pinTryb === 'ustaw' ? 'Ustaw PIN dla rodziców, od 4 do 8 cyfr. Dziecko go nie zna.' : 'Tu są postępy i ustawienia.';
    $('pin-pole').value = ''; $('pin-blad').textContent = '';
    pokaz('pin');
    setTimeout(() => $('pin-pole').focus(), 50);
  }

  // Ćwiczenie przy dorosłym (Jacek, 28.11.2026, przez „Matma Mai”): na urządzeniach Mai ćwiczenie otwiera PIN rodzica,
  // na 30 minut albo do zamknięcia aplikacji, bo czas trzymamy tylko w pamięci. Ustawienie urządzenia, nie dziecka.
  const OTWARTE_MS = 30 * 60000;
  let otwarteDo = 0, poPinie = null;
  function przyDoroslym(start) {
    const u = stan.ustawienia;
    if (!u.przyDoroslym || !u.pin || Date.now() < otwarteDo) { start(); return; }
    pinTryb = 'cwiczenie'; poPinie = start;
    $('pin-tytul').textContent = 'Ćwiczymy razem';
    $('pin-opis').textContent = 'Tabliczkę robimy z głowy, przy mamie albo tacie. Poproś ich o PIN.';
    $('pin-pole').value = ''; $('pin-blad').textContent = '';
    pokaz('pin');
    setTimeout(() => $('pin-pole').focus(), 50);
  }
  function pinOk(ev) {
    ev.preventDefault();
    const v = $('pin-pole').value.trim();
    if (pinTryb === 'cwiczenie') {
      if (v !== stan.ustawienia.pin) { powiedz('pin-blad', 'To nie ten PIN. Poproś mamę albo tatę.', true); $('pin-pole').value = ''; return; }
      otwarteDo = Date.now() + OTWARTE_MS;
      const start = poPinie; poPinie = null; if (start) start();
      return;
    }
    if (!/^[0-9]{4,8}$/.test(v)) { powiedz('pin-blad', 'Wpisz od 4 do 8 cyfr.', true); return; }
    if (pinTryb === 'ustaw') { stan.ustawienia.pin = v; zapisz(); }
    else if (v !== stan.ustawienia.pin) { powiedz('pin-blad', 'To nie ten PIN. Wpisz go jeszcze raz.', true); $('pin-pole').value = ''; return; }
    pokazRodzicow();
  }

  // Jedne słowa i jeden kolor na stan działania: podsumowanie, legenda, siatki i dymki mówią to samo.
  // Kolory jak światła: czerwony nie umie, żółty uczy się, zielony pewne; fiolet to mistrz (reguła o tabelach).
  // Znak mówi to samo bez koloru (zasada 11): kółko puste, w połowie, pełne, gwiazdka (CSS: .znak-…).
  const STANY = {
    niewidziane: { slowo: 'jeszcze nie było', kolor: 'var(--pole)' },
    nowe: { slowo: 'jeszcze nie umie', kolor: 'var(--skala-1)' },
    wolne: { slowo: 'uczy się', kolor: 'var(--skala-3)' },
    pewne: { slowo: 'pewne', kolor: 'var(--skala-4)' },
    mistrz: { slowo: 'mistrz', kolor: 'var(--lider)' },
  };
  const KLASA = r => { const s = S.status(r); return s === 'niewidziane' ? '' : `st-${s}`; };
  /** „mistrz 3, pewne 9, uczy się 20, jeszcze nie było 68”: od najlepszego, zera pominięte. */
  const stanySlowami = l => ['mistrz', 'pewne', 'wolne', 'nowe', 'niewidziane'].filter(k => l[k] > 0).map(k => `${STANY[k].slowo} ${l[k]}`).join(', ');
  /** Znak stanu rysowany w CSS (kółko puste, w połowie, pełne, gwiazdka): wszędzie wygląda tak samo, niezależnie od kroju. */
  function znak(st) { const e = document.createElement('span'); e.className = `znak znak-${st}`; e.setAttribute('aria-hidden', 'true'); return e; }
  /** Czas w kratce bez jednostki (jest w legendzie): poniżej 10 s z jedną cyfrą po przecinku, wyżej w całych sekundach. */
  const czasKratki = ms => (ms < 9950 ? (ms / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) : String(Math.round(ms / 1000)));
  /** Druga linia kratki: znak stanu i średni czas dobrej odpowiedzi; stan i czas słowami dla czytnika ekranu. */
  function znakStanu(td, r, sr) {
    const st = S.status(r);
    if (st === 'niewidziane') return;
    const sm = document.createElement('small'), jest = sr !== null && sr !== undefined;
    sm.appendChild(znak(st));
    if (jest) { const t = document.createElement('span'); t.setAttribute('aria-hidden', 'true'); t.textContent = `\u00a0${czasKratki(sr)}`; sm.appendChild(t); }
    const c = document.createElement('span'); c.className = 'tylko-czytnik'; c.textContent = `, ${STANY[st].slowo}${jest ? `, średnio ${czas(sr)}` : ''}`; sm.appendChild(c);
    td.appendChild(sm);
  }
  function czas(ms) { return ms === null ? '' : `${(ms / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s`; }

  function siatka(tabela, typ) {
    tabela.textContent = '';
    const glowa = tabela.createTHead().insertRow();
    const rog = document.createElement('th'); rog.textContent = typ === 'm' ? '×' : ':'; rog.scope = 'col'; glowa.appendChild(rog);
    for (let b = S.MIN; b <= S.MAX; b++) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = typ === 'm' ? String(b) : `= ${b}`; glowa.appendChild(th); }
    const cialo = tabela.createTBody();
    for (let a = S.MIN; a <= S.MAX; a++) {
      const w = cialo.insertRow();
      const th = document.createElement('th'); th.scope = 'row'; th.textContent = typ === 'm' ? String(a) : `: ${a}`; w.appendChild(th);
      for (let b = S.MIN; b <= S.MAX; b++) {
        const id = typ === 'm' ? `m:${Math.min(a, b)}:${Math.max(a, b)}` : `d:${a * b}:${a}`;
        const r = stan.dzialania[id];
        const td = w.insertCell();
        td.className = KLASA(r);
        const sr = S.sredniCzas(r);
        td.textContent = typ === 'm' ? String(a * b) : `${a * b}:${a}`;
        znakStanu(td, r, sr);
        const opis = STANY[S.status(r)].slowo;
        // Dymek Wzornika (data-dymek, jezyk.js) zamiast natywnego title: na środku pod kratką, z klawiatury i dla czytnika ekranu.
        td.dataset.dymek = `${typ === 'm' ? `${a} × ${b}` : `${a * b} : ${a}`}: ${opis}${r && r.proby ? `, prób ${r.proby}, dobrze ${r.dobrze}` : ''}`;
      }
    }
  }

  /** Siatka dzielenia z resztą: kolumny to dzielnik, wiersze wynik bez reszty. Kratka to cała rodzina, na przykład
   *  : 5 i = 3 to 16 : 5 … 19 : 5. W kratce tylko kolor i znak stanu, bo 72 kratki muszą zmieścić się na telefonie;
   *  pełna nazwa jest w dymku i dla czytnika ekranu. */
  function siatkaReszt(tabela) {
    tabela.textContent = '';
    tabela.classList.add('siatka-waska');
    const glowa = tabela.createTHead().insertRow();
    const rog = document.createElement('th'); rog.scope = 'col'; glowa.appendChild(rog);
    for (let a = S.MIN; a <= S.MAX; a++) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = `: ${a}`; glowa.appendChild(th); }
    const cialo = tabela.createTBody();
    for (let b = 1; b <= S.MAX; b++) {
      const w = cialo.insertRow();
      const th = document.createElement('th'); th.scope = 'row'; th.textContent = `= ${b}`; w.appendChild(th);
      for (let a = S.MIN; a <= S.MAX; a++) {
        const id = `r:${a}:${b}`, r = stan.dzialania[id], td = w.insertCell(), st = S.status(r);
        td.className = KLASA(r);
        if (st !== 'niewidziane') td.appendChild(znak(st));
        const opis = `${S.nazwa(S.dzialanie(id))} · ${STANY[st].slowo}`;
        const c = document.createElement('span'); c.className = 'tylko-czytnik'; c.textContent = opis; td.appendChild(c);
        td.dataset.dymek = `${opis}${r && r.proby ? ` · prób ${r.proby}, dobrze ${r.dobrze}` : ''}`;
      }
    }
  }

  // Opis pod wyborem modułu tylko przy „Samo”: przy „Włączone” i „Wyłączone” wszystko mówi sam wybór.
  const OPIS_MODULU = (wybor, otwarty, pewnych, prog, wszystkich, czego) => (wybor !== 'auto' ? ''
    : otwarty ? 'Otworzyło się samo.' : `Otworzy się samo, gdy pewnych będzie ${prog} z ${wszystkich} ${czego}. Teraz pewnych: ${pewnych}.`);

  function panelModulow() {
    const u = stan.ustawienia, m = S.odblokowane(stan.dzialania, u);
    $('modul-reszta').value = u.moduly.reszta; $('modul-slupek').value = u.moduly.slupek; $('modul-klasowka').value = u.moduly.klasowka;
    $('u-dorosly').value = u.przyDoroslym && u.pin ? 'tak' : 'nie'; $('u-dorosly').disabled = !u.pin; $('dorosly-info').hidden = !!u.pin;
    $('modul-reszta-info').textContent = OPIS_MODULU(u.moduly.reszta, m.auto.reszta, m.pewneDzielenia, 48, 64, 'dzieleń z tabliczki');
    $('modul-slupek-info').textContent = OPIS_MODULU(u.moduly.slupek, m.auto.slupek, m.pewneReszty, 36, 72, 'działań z resztą');
    $('u-zadan').value = u.zadanSlupka;
    $('slupek-poziom').textContent = `Poziom ${stan.slupek.poziom} z ${S.NAJWYZSZY_POZIOM}: ${S.POZIOMY_SLUPKA[stan.slupek.poziom]}. Zrobionych zadań: ${stan.slupek.zadan || 0}.`;
    const ul = $('slupek-pomylki'); ul.textContent = '';
    const h = (stan.slupek.historia || []).slice(-5).reverse(); // pięć ostatnich: wszystkie są w tabeli dla Excela
    if (!h.length) { const li = document.createElement('li'); li.textContent = 'Jeszcze nie było zadań.'; ul.appendChild(li); }
    for (const x of h) {
      const li = document.createElement('li');
      li.textContent = `${x.tresc} (poziom ${x.poziom}): ${x.pomylki.length ? x.pomylki.join(', ') : 'bez pomyłki'}`;
      ul.appendChild(li);
    }
  }

  // Legenda: kratka w kolorze stanu ze znakiem w środku, taka sama jak w siatce, i słowo.
  function legenda(el, podpis) {
    el.textContent = '';
    for (const [st, { slowo, kolor }] of Object.entries(STANY)) {
      const s = document.createElement('span'), k = document.createElement('span');
      k.className = st === 'mistrz' ? 'kratka kratka-jasna' : 'kratka';
      k.style.setProperty('--k', st === 'niewidziane' || st === 'mistrz' ? kolor : `color-mix(in srgb, ${kolor} 42%, var(--karta))`);
      if (st !== 'niewidziane') k.appendChild(znak(st));
      s.append(k, slowo); el.appendChild(s);
    }
    if (podpis) { const sm = document.createElement('span'); sm.className = 'bez-koloru'; sm.textContent = podpis; el.appendChild(sm); }
  }

  const KOLUMNY = {
    kiedy: { tytul: 'Kiedy', wartosc: o => kiedyKrotko(o.ts) },
    dzialanie: { tytul: 'Działanie', wartosc: o => o.tresc },
    odpowiedz: { tytul: 'Odpowiedź', wartosc: o => (o.nieWiem ? 'nie wiem' : o.odpowiedz) },
    wynik: { tytul: 'Wynik', wartosc: o => (o.ok ? 'dobrze' : `inna, ${o.poprawna}`) },
    czas: { tytul: 'Czas', wartosc: o => czas(o.ms) },
  };
  let ostatnieOdpowiedzi = [], ostatnieWszystkie = [];
  // Statystyki wypłat miesiąc po miesiącu (29.11.2026); kolumny przestawia się jak w tabeli odpowiedzi.
  const nazwaMiesiaca = k => `${S.MIESIACE[(k % 100) - 1]} ${Math.floor(k / 100)}`;
  const KOLUMNY_MIES = {
    miesiac: { tytul: 'Miesiąc', wartosc: r => nazwaMiesiaca(r.miesiac) },
    zdobyte: { tytul: 'Zdobyte', wartosc: r => cyfry(r.zdobyte), liczba: true },
    wyplacone: { tytul: 'Wypłacone', wartosc: r => cyfry(r.wyplacone), liczba: true },
    zl: { tytul: 'zł', wartosc: r => zlote(r.zl), liczba: true },
  };
  let ostatnieMiesiace = [];
  function naglowekMiesiecy() {
    const tr = $('miesiace-naglowek');
    if (tr.children.length) return;
    for (const [id, k] of Object.entries(KOLUMNY_MIES)) { const th = document.createElement('th'); th.dataset.id = id; th.scope = 'col'; th.tabIndex = 0; th.textContent = k.tytul; if (k.liczba) th.className = 'liczba'; tr.appendChild(th); }
    kolejnosci.miesiace = P.wlacz(tr, { klucz: 'kolumny-miesiecy', poZmianie: () => { wierszeMiesiecy(); if (kolejnosci.miesiace) panelUstawien(); }, poPrzestawieniu: przestawienie('miesiace'), ogloszenie: ogloś });
  }
  function wierszeMiesiecy() {
    const kol = Array.from($('miesiace-naglowek').children).map(th => th.dataset.id);
    const tb = $('miesiace-cialo'); tb.textContent = '';
    for (const r of ostatnieMiesiace) {
      const tr = tb.insertRow();
      for (const id of kol) { const td = tr.insertCell(); td.textContent = KOLUMNY_MIES[id].wartosc(r); if (KOLUMNY_MIES[id].liczba) td.className = 'liczba'; }
    }
  }

  function naglowekTabeli() {
    const tr = $('tabela-naglowek');
    if (tr.children.length) return;
    for (const [id, k] of Object.entries(KOLUMNY)) { const th = document.createElement('th'); th.dataset.id = id; th.scope = 'col'; th.tabIndex = 0; th.textContent = k.tytul; tr.appendChild(th); }
    kolejnosci.kolumny = P.wlacz(tr, { klucz: 'kolumny-odpowiedzi', poZmianie: () => { wierszeTabeli(); if (kolejnosci.kolumny) panelUstawien(); }, poPrzestawieniu: przestawienie('kolumny'), ogloszenie: ogloś });
  }

  function wierszeTabeli() {
    const kol = Array.from($('tabela-naglowek').children).map(th => th.dataset.id);
    const tb = $('tabela-cialo'); tb.textContent = '';
    for (const o of ostatnieOdpowiedzi) {
      const tr = tb.insertRow();
      for (const id of kol) tr.insertCell().textContent = KOLUMNY[id].wartosc(o);
    }
  }

  function historiaSloika() {
    const ul = $('sloik-historia'); ul.textContent = '';
    const h = stan.sloik.historia.slice(-5).reverse(); // pięć ostatnich, tak samo nazwane jak „Ostatnio” u dziecka
    if (!h.length) { const li = document.createElement('li'); li.textContent = 'Jeszcze pusto.'; ul.appendChild(li); }
    for (const x of h) {
      const li = document.createElement('li');
      li.textContent = x.powod === 'wyplata' ? `${kiedyKrotko(x.ts)} · ${opisWpisu(x)}` : `${kiedyKrotko(x.ts)} · ${zmianaPkt(x)} ${opisWpisu(x)}`;
      ul.appendChild(li);
    }
    // Historia wypłat zostaje dla rodziców (29.11.2026): wszystkie, od najnowszej, z tym, ile przepadło.
    const wl = $('wyplaty-historia'); wl.textContent = '';
    const wyplaty = stan.sloik.historia.filter(x => x.powod === 'wyplata').reverse();
    if (!wyplaty.length) { const li = document.createElement('li'); li.textContent = 'Jeszcze nie było wypłat.'; wl.appendChild(li); }
    for (const x of wyplaty) {
      const li = document.createElement('li'), przepadlo = -x.zmiana - x.robuxy;
      li.textContent = `${kiedyKrotko(x.ts)} · ${ileR(x.robuxy)}${przepadlo > 0 ? `, przepadło ${cyfry(przepadlo)}` : ''}`;
      wl.appendChild(li);
    }
  }

  async function pokazRodzicow() {
    const teraz = Date.now(), l = S.liczby(stan.dzialania, teraz);
    const ost = stan.sesje[stan.sesje.length - 1];
    // Dwie linie: stan tabliczki tymi samymi słowami co legenda i kiedy była ostatnia sesja.
    // Z resztą i słupek mają swoje liczby w swoich zakładkach.
    $('rodzice-podsumowanie').textContent = `Tabliczka: ${stanySlowami(l)}.`;
    // Kiedy i ile było sesji, pokazuje od 29.11.2026 „Dzień po dniu” (zakładka Odpowiedzi); tu zostaje tylko brak sesji.
    $('rodzice-sesje').textContent = ost ? '' : 'Jeszcze nie było sesji.';
    const zestaw = S.zestawSlabych(stan.dzialania, stan.zestaw);
    $('rodzice-zestaw').textContent = zestaw.length ? `Teraz ćwiczy: ${zestaw.map(id => S.tresc(S.dzialanie(id))).join(', ')}.` : '';
    $('rodzice-zestaw').hidden = !zestaw.length;
    siatka($('siatka-mnozenie'), 'm'); siatka($('siatka-dzielenie'), 'd'); siatkaReszt($('siatka-reszta'));
    for (const id of ['mnozenie', 'dzielenie', 'reszta', 'slupek']) procentBlok($(`proc-${id}`), id, false);
    const podCzasem = 'Liczba pod wynikiem: średni czas w sekundach.'; // znak stanu tłumaczą kratki legendy
    legenda($('legenda-mnozenie'), podCzasem); legenda($('legenda-dzielenie'), podCzasem);
    legenda($('legenda-reszta'), 'Kratka : 5 i = 3 to od 16 : 5 do 19 : 5.');
    panelModulow();
    polaUstawien();
    for (const id of ['bonus-info', 'pin-info', 'eksport-info']) powiedz(id, '');
    panelKartki();
    panelSloika(); panelUstawien();
    naglowekTabeli();
    pokaz('rodzice');
    const wszystkie = await B.odpowiedzi();
    ostatnieWszystkie = wszystkie; panelZgadywania(S.progZgadywania(wszystkie));
    ostatnieOdpowiedzi = wszystkie.slice(-30).reverse(); // mniej więcej jeden dzień; wszystkie są w tabeli dla Excela
    wierszeTabeli();
  }

  // --- Procent na dziedzinę i Moje postępy (29.11.2026) ------------------------------------------------
  // Jacek przez „Matma Mai”: „Maja chce też widzieć postępy … szacunkowe ocenienie, ile całości w procentach do 100%”. Rodzice
  // widzą zmianę w obie strony, a przy spadku zdanie o wahaniach; Maja tylko wzrost („Dziś +4%”, „+8% w tym tygodniu”).
  const ZDANIE_PROC = 'Pewne działanie liczy się w całości, ćwiczone w połowie, nowe jeszcze nie.';
  const ZDANIE_PROC_SLUPEK = 'Każde gładkie zadanie to pół poziomu, a 2 gładkie na poziomie 5 to 100%.';
  const ZDANIE_WAHANIA = 'Jedna pomyłka cofa działanie o pudełko, więc wahania z dnia na dzień są normalne. Liczy się tydzień.';
  const zmianaProc = v => `${v > 0 ? '+' : '−'}${Math.abs(v)}%`;
  function procentBlok(el, id, dlaMai) {
    const z = S.zmianaProcentu(stan, id, Date.now());
    el.textContent = '';
    const g = document.createElement('div'); g.className = 'proc-gora';
    const n = document.createElement('span'); n.className = 'proc-liczba'; n.textContent = `${z.proc}%`;
    const p = document.createElement('span'); p.className = 'proc-pasek'; p.setAttribute('aria-hidden', 'true');
    const w = document.createElement('span'); w.style.width = `${z.proc}%`; p.appendChild(w);
    g.append(n, p);
    // Jak liczony: u rodziców dymek nad procentem i tekst dla czytnika (na telefonie Jacka zdanie na widoku przewijałoby zakładkę),
    // u Mai zdanie stoi w legendzie „Moich postępów”.
    const jak = id === 'slupek' ? ZDANIE_PROC_SLUPEK : ZDANIE_PROC;
    g.dataset.dymek = jak;
    const cz = document.createElement('span'); cz.className = 'tylko-czytnik'; cz.textContent = jak; g.appendChild(cz);
    // Zmiana stoi w tym samym wierszu co procent (na telefonie Jacka zakładki rodziców mieszczą się bez przewijania).
    // Jak liczony, mówi legenda; zdanie o wahaniach staje pod spodem tylko przy spadku, bo wtedy rodzi się pytanie.
    const widac = v => v !== null && (dlaMai ? v > 0 : v !== 0), zm = [];
    if (widac(z.dzis)) zm.push(`Dziś ${zmianaProc(z.dzis)}`);
    if (widac(z.tydzien)) zm.push(dlaMai ? `${zmianaProc(z.tydzien)} w tym tygodniu` : `W tym tygodniu ${zmianaProc(z.tydzien)}`);
    if (zm.length) { const c = document.createElement('span'); c.className = 'proc-zmiana'; c.textContent = zm.join(' · '); g.appendChild(c); }
    el.appendChild(g);
    if (!dlaMai && ((z.dzis !== null && z.dzis < 0) || (z.tydzien !== null && z.tydzien < 0))) {
      const o = document.createElement('p'); o.className = 'proc-opis'; o.textContent = ZDANIE_WAHANIA; el.appendChild(o);
    }
  }
  function pokazPostepy() {
    const box = $('moje-dziedziny'), byla = Array.from(box.children).map(e => e.dataset.id);
    const miejsce = id => { const i = byla.indexOf(id); return i < 0 ? 99 : i; };
    box.textContent = '';
    for (const d of S.procenty(stan).sort((a, b) => miejsce(a.id) - miejsce(b.id))) {
      const s = document.createElement('section'); s.className = 'moja-dziedzina'; s.dataset.id = d.id; s.tabIndex = 0;
      const h = document.createElement('h2'); h.textContent = d.nazwa; s.appendChild(h);
      const p = document.createElement('div'); p.className = 'proc'; procentBlok(p, d.id, true); s.appendChild(p);
      if (d.id === 'mnozenie' || d.id === 'dzielenie' || d.id === 'reszta') {
        const r = document.createElement('div'); r.className = 'siatka-ramka';
        const t = document.createElement('table'); t.className = 'siatka'; r.appendChild(t); s.appendChild(r);
        if (d.id === 'reszta') siatkaReszt(t); else siatka(t, d.id === 'mnozenie' ? 'm' : 'd');
      } else {
        const q = document.createElement('p'); q.className = 'drugi';
        if (d.id === 'slupek') q.textContent = `Poziom ${stan.slupek.poziom} z ${S.NAJWYZSZY_POZIOM}: ${S.POZIOMY_SLUPKA[stan.slupek.poziom]}.`;
        else { const l = S.liczby(stan.dzialania, Date.now(), 'polowa'); q.textContent = `Pewnych ${l.pewne + l.mistrz} z ${l.wszystkich} połówek.`; }
        s.appendChild(q);
      }
      box.appendChild(s);
    }
    if (!kolejnosci.dziedziny) kolejnosci.dziedziny = P.wlacz(box, { klucz: 'dziedziny-moje', ogloszenie: ogloś, poPrzestawieniu: przestawienie('dziedziny') });
    legenda($('legenda-moje'), ZDANIE_PROC);
    pokaz('postepy');
  }

  // --- Dzień po dniu (29.11.2026) ------------------------------------------------------------------
  // Jacek przez „Matma Mai”: „żeby można było wyświetlić z danego dnia, jak Mai szło – wszystkie zadania zobaczyć, jak odpowiadała”.
  // Piętro niżej niż zakładka Odpowiedzi: lista dni, a w dniu sesje z godziną i każde zadanie z próbami po kolei (S.dniDziennika).
  const NAZWA_RODZAJU = { tabliczka: 'Ćwicz', mnozenie: 'Mnożenie', dzielenie: 'Dzielenie', polowa: 'Połowa', klasowka: 'Klasówka: połowa', katy: 'Klasówka: kąty', reszta: 'Z resztą', slupek: 'Słupek' };
  const odm = (n, a, b, c) => `${n}\u00a0${n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
  const dataDnia = ts => new Date(ts).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  const godzina = ts => new Date(ts).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  let dniTeraz = null; // { dni, dzien }: dzien to RRRRMMDD otwartego dnia albo null, gdy widać listę
  async function pokazDni() {
    const od = (stan.czystosc && stan.czystosc.od) || 0;
    let l = []; try { l = await B.odpowiedzi(); } catch (e) { /* bez bazy */ }
    dniTeraz = { dni: S.dniDziennika(l.filter(o => o.ts >= od), stan.sesje), dzien: dniTeraz ? dniTeraz.dzien : null };
    rysujDni();
    if (document.body.dataset.ekran !== 'dni') pokaz('dni');
  }
  function rysujDni() {
    const d = dniTeraz.dzien ? dniTeraz.dni.find(x => x.dzien === dniTeraz.dzien) : null;
    if (!d) dniTeraz.dzien = null;
    const lista = $('dni-lista'), box = $('dzien-sesje');
    lista.textContent = ''; box.textContent = ''; lista.hidden = !!d; box.hidden = !d;
    if (!d) {
      $('dni-tytul').textContent = 'Dzień po dniu';
      $('dni-opis').textContent = dniTeraz.dni.length ? '' : 'Jeszcze nie było ćwiczeń.';
      for (const x of dniTeraz.dni) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'wz-przycisk dzien-wiersz'; b.dataset.dzien = String(x.dzien);
        const lewo = document.createElement('span'); lewo.className = 'dzien-lewo';
        const t = document.createElement('span'); t.className = 'dzien-data'; t.textContent = dataDnia(x.ts);
        const o = document.createElement('span'); o.className = 'dzien-opis'; o.textContent = `${odm(x.sesji, 'sesja', 'sesje', 'sesji')} · ${x.minut}\u00a0min · ${odm(x.zadan, 'zadanie', 'zadania', 'zadań')}`;
        lewo.append(t, o);
        const w = document.createElement('span'); w.className = 'dzien-wynik'; w.textContent = `${x.dobrze} z ${x.zadan} · ${x.proc}%`;
        b.append(lewo, w);
        b.setAttribute('aria-label', `${dataDnia(x.ts)}: ${o.textContent}, dobrze za pierwszym razem ${x.dobrze} z ${x.zadan}, ${x.proc}%`);
        lista.appendChild(b);
      }
      return;
    }
    $('dni-tytul').textContent = dataDnia(d.ts);
    $('dni-opis').textContent = `${odm(d.sesji, 'sesja', 'sesje', 'sesji')}, ${d.minut}\u00a0min, ${odm(d.zadan, 'zadanie', 'zadania', 'zadań')}. Dobrze za pierwszym razem ${d.dobrze} (${d.proc}%).`;
    for (const s of d.sesje) {
      const sec = document.createElement('section'); sec.className = 'sesja-dnia';
      const h = document.createElement('h2'); h.textContent = `${godzina(s.start)} · ${NAZWA_RODZAJU[s.rodzaj] || 'Ćwicz'} · ${s.minut}\u00a0min`;
      const ok1 = s.zadania.filter(z => z.proby[0].ok && !z.podpowiedz).length;
      const p = document.createElement('p'); p.className = 'drugi'; p.textContent = `${odm(s.zadania.length, 'zadanie', 'zadania', 'zadań')}, dobrze za pierwszym razem ${ok1}.`;
      const ol = document.createElement('ol'); ol.className = 'zadania-dnia';
      for (const z of s.zadania) ol.appendChild(wierszZadania(z));
      sec.append(h, p, ol); box.appendChild(sec);
    }
  }
  function wierszZadania(z) {
    const li = document.createElement('li'), w = document.createElement('div'); w.className = 'z-wiersz';
    const t = document.createElement('span'); t.className = 'z-tresc'; t.textContent = z.poprawna === undefined || z.poprawna === '' ? z.tresc : `${z.tresc} = ${z.poprawna}`;
    const pr = document.createElement('span'); pr.className = 'z-proby';
    z.proby.forEach((p, i) => {
      if (i) pr.append(', ');
      const e = document.createElement('span');
      if (p.nieWiem) { e.className = 'proba-nie'; e.textContent = 'nie wiem'; }
      else { e.className = p.ok ? 'proba-ok' : 'proba-zle'; e.textContent = `${p.odpowiedz}\u00a0${p.ok ? '✓' : '✗'}`; }
      pr.appendChild(e);
    });
    const c = document.createElement('span'); c.className = 'z-czas'; c.textContent = z.proby[0].ms === null ? '' : czas(z.proby[0].ms);
    w.append(t, pr, c); li.appendChild(w);
    const uw = [], pomoce = Array.from(new Set(z.proby.map(p => p.pomoc).filter(Boolean))).map(x => NAZWA_POMOCY[x] || x);
    if (pomoce.length) uw.push(`podpowiedź: ${pomoce.join(', ')}`); else if (z.podpowiedz) uw.push('z podpowiedzią');
    if (z.podswietlona) uw.push(`pomoc podświetlona, ${z.podpowiedz ? 'wzięta' : 'bez pomocy'}`);
    if (z.powtorka) uw.push('powtórka');
    uw.push(...String(z.uwagi || '').split('; ').filter(x => x && !/^próba /.test(x)));
    if (uw.length) { const u = document.createElement('div'); u.className = 'z-uwagi'; u.textContent = uw.join(' · '); li.appendChild(u); }
    return li;
  }
  /** „Wróć” i Escape: z dnia na listę dni, z listy do widoku rodziców (ta sama zakładka Odpowiedzi). */
  function wsteczDni() {
    if (dniTeraz && dniTeraz.dzien) { dniTeraz.dzien = null; rysujDni(); window.scrollTo(0, 0); $('dni-tytul').focus({ preventScroll: true }); return; }
    pokazRodzicow();
  }

  function wybierzZakladke(id) {
    for (const b of $('zakladki').children) b.setAttribute('aria-selected', String(b.dataset.id === id));
    for (const p of document.querySelectorAll('.panel')) p.hidden = p.id !== `panel-${id}`;
    if (id === 'dane') { panelUstawien(); panelWspolnych(); }
  }

  /** Wspólne postępy w zakładce Dane: jedno zdanie o stanie i link dla innego urządzenia. Na stronie bez linku z kanałem
   *  ich nie widać; w aplikacji bez kanału (iPad) jest pole na link z innego urządzenia. */
  function panelWspolnych() {
    const W = globalThis.Wspolne; if (!W) return;
    const k = W.kanal();
    $('wspolne').hidden = !k && !NATYWNA;
    $('wspolne-stan').textContent = k ? W.opisStanu() : 'Postępy są tylko na tym urządzeniu. Wklej link z innego, żeby były wspólne.';
    $('wspolne-polacz').hidden = !!k;
    $('wspolne-rzad').hidden = !k;
  }

  /** Robuxy w widoku rodziców: budżet miesiąca, licznik, statystyki, historia i wypłaty. Wypłaca Maja na swoim ekranie. */
  function panelSloika() {
    const b = budzetTeraz(), w = S.MIESIACE_W[(b.miesiac % 100) - 1];
    $('budzet-info').textContent = `Zostało w ${w}: ${zlote(Math.max(0, b.zostaloZl))} z ${zlote(b.budzetZl)}`;
    $('nagroda-info').textContent = `Na liczniku: ${ileR(stan.sloik.punkty)}.`;
    const st = S.statystykiWyplat(stan.sloik.historia, stan.ustawienia), ten = st.miesiace.find(r => r.miesiac === b.miesiac) || { wyplacone: 0, zl: 0 };
    $('wyplaty-razem').textContent = `Wypłacone razem: ${ileR(st.razem.wyplacone)}, ${zlote(st.razem.zl)}. W ${w}: ${ileR(ten.wyplacone)}, ${zlote(ten.zl)}.`;
    naglowekMiesiecy();
    ostatnieMiesiace = st.miesiace; wierszeMiesiecy();
    $('miesiace-ramka').hidden = !st.miesiace.length;
    historiaSloika();
  }

  function panelUstawien() {
    $('przywroc-kolejnosc').disabled = !Object.values(kolejnosci).some(k => k.zmieniona());
    $('zmien-pin').disabled = !/^[0-9]{4,8}$/.test($('nowy-pin').value.trim());
    $('cofnij-wyczyszczenie').disabled = !B.kopia();
  }

  /** Pola ustawień pokazują to, co naprawdę zapisane. */
  function polaUstawien() {
    const u = stan.ustawienia;
    $('u-imie').value = u.imie; $('u-punkty').value = u.punktyZaSesje; $('u-sesji').value = u.sesjiDziennie;
    $('u-premia-pewne').value = u.premiaPewne; $('u-premia-dni').value = u.premiaDni;
    $('u-haslo').value = u.haslo || S.HASLO_DOMYSLNE;
    $('u-budzet').value = u.budzetZl; $('u-cena').value = u.cena100Zl;
    $('u-cwicz').value = WYBORY_CWICZ.includes(u.cwicz) ? u.cwicz : 'samo';
  }
  const POLA_NAGRODY = ['imie', 'punktyZaSesje', 'sesjiDziennie', 'premiaPewne', 'premiaDni', 'haslo', 'budzetZl', 'cena100Zl'];
  const wybierz = (o, klucze) => Object.fromEntries(klucze.map(k => [k, o[k]]));
  /** Krok cofania dla zmiany ustawień: wartości przed i po. */
  function zmianaUstawien(opis, przed, po) {
    if (JSON.stringify(przed) === JSON.stringify(po)) return;
    const ustaw = o => () => { Object.assign(stan.ustawienia, JSON.parse(JSON.stringify(o))); zapisz(); return true; };
    krok(opis, ustaw(przed), ustaw(po));
  }

  // Ustawienia słoika zapisują się od razu po zmianie pola, tak jak moduły (bez przycisku „Zapisz”).
  function zapiszNagrode(ev) {
    if (ev) ev.preventDefault();
    const u = stan.ustawienia, przed = wybierz(u, POLA_NAGRODY);
    const liczba = (v, min, max, dom) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dom; };
    u.imie = $('u-imie').value.trim().slice(0, 20);
    u.punktyZaSesje = liczba($('u-punkty').value, 1, 100, u.punktyZaSesje);
    u.sesjiDziennie = liczba($('u-sesji').value, 1, 5, u.sesjiDziennie);
    u.premiaPewne = liczba($('u-premia-pewne').value, 0, 100, u.premiaPewne);
    u.haslo = $('u-haslo').value.trim().slice(0, 60) || u.haslo || S.HASLO_DOMYSLNE; // puste pole zostawia poprzednie hasło
    // Kwoty z przecinkiem albo kropką; puste pole zostawia poprzednią wartość (puste nie znaczy 0 zł).
    const kwota = (v, min, max, dom) => { const t = String(v).trim().replace(',', '.'); const n = Math.round(Number(t) * 100) / 100; return t && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dom; };
    u.budzetZl = kwota($('u-budzet').value, 0, 10000, u.budzetZl);
    u.cena100Zl = kwota($('u-cena').value, 0.5, 100, u.cena100Zl);
    u.premiaDni = liczba($('u-premia-dni').value, 0, 100, u.premiaDni);
    zapisz();
    // Pola pokazują to, co naprawdę zapisane (na przykład 5 zamiast wpisanych 50 sesji).
    // Sukces bez komunikatu: zapis działa od razu, a pola pokazują to, co zapisane.
    polaUstawien();
    zmianaUstawien(u.imie !== przed.imie ? 'zmiana imienia' : u.haslo !== przed.haslo ? 'zmiana hasła' : 'zmiana ustawień Robuxów', przed, wybierz(u, POLA_NAGRODY));
  }

  /** Wpis w historii Robuxów (bonus albo wypłata); zwraca false, gdy nie ma czego zmienić. */
  function dodajWpis(w) {
    if (stan.sloik.historia.includes(w)) return false;
    stan.sloik.historia.push(w); stan.sloik.punkty += w.zmiana;
    zapisz(); panelSloika(); return true;
  }
  function usunWpis(w) {
    // Po wymianie z innym urządzeniem wpis jest nowym obiektem, więc szukamy go też po treści (S.kluczWpisu).
    const h = stan.sloik.historia, k = S.kluczWpisu(w);
    let i = h.lastIndexOf(w);
    if (i < 0) for (let j = h.length - 1; j >= 0; j--) if (S.kluczWpisu(h[j]) === k) { i = j; break; }
    if (i < 0 || stan.sloik.punkty - w.zmiana < 0) return false;
    h.splice(i, 1); stan.sloik.punkty -= w.zmiana; pochowaj(w);
    zapisz(); panelSloika(); return true;
  }
  /** Wpis cofnięty tutaj znika też na innych urządzeniach (wspólne postępy). */
  function pochowaj(w) { stan.sloik.usuniete = (stan.sloik.usuniete || []).concat([S.kluczWpisu(w)]).slice(-300); }

  function dodajBonus() {
    const n = Math.round(Number($('u-bonus').value));
    if (!Number.isFinite(n) || n < 1 || n > 500) { powiedz('bonus-info', 'Wpisz od 1 do 500 Robuxów.', true); return; }
    const opis = $('u-bonus-opis').value.trim().slice(0, 40);
    const wpis = { ts: Date.now(), zmiana: n, powod: 'bonus', opis };
    dodajWpis(wpis);
    let w = wpis;
    krok('bonus', () => usunWpis(w), () => dodajWpis(w = { ...w, ts: Date.now() }));
    cofnijNaChwile();
    $('u-bonus').value = ''; $('u-bonus-opis').value = ''; powiedz('bonus-info', '');
  }

  async function plikCsv() {
    const tekst = S.csv(await B.odpowiedzi());
    return new File([tekst], 'tabliczka-odpowiedzi.csv', { type: 'text/csv;charset=utf-8' });
  }

  // W aplikacjach (Android, iPad, Windows) zapis i wysyłanie tabeli robi kod programu:
  // TabliczkaAndroid (Java, odpowiada od razu) albo TabliczkaNatywna (Swift i C#, odpowiadają obietnicą).
  const NATYWNA = globalThis.TabliczkaAndroid || globalThis.TabliczkaNatywna || null;

  async function pobierz() {
    if (NATYWNA) { natywnaOdpowiedz(await NATYWNA.zapisz('tabliczka-odpowiedzi.csv', S.csv(await B.odpowiedzi()))); return; }
    const plik = await plikCsv();
    const url = URL.createObjectURL(plik);
    const a = document.createElement('a'); a.href = url; a.download = plik.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // Aplikacja mówi, gdzie zapisała plik (to warto wiedzieć) albo że się nie udało (wtedy na czerwono).
  function natywnaOdpowiedz(tekst) { powiedz('eksport-info', String(tekst || ''), /^Nie udało/.test(String(tekst))); }

  async function udostepnij() {
    if (NATYWNA) { natywnaOdpowiedz(await NATYWNA.wyslij('tabliczka-odpowiedzi.csv', S.csv(await B.odpowiedzi()))); return; }
    try { await navigator.share({ files: [await plikCsv()], title: 'Tabliczka: odpowiedzi' }); }
    catch (e) { if (e && e.name !== 'AbortError') powiedz('eksport-info', 'Nie udało się wysłać. Użyj „Pobierz tabelę”.', true); }
  }

  // Kartka do wydruku (28.11.2026): strona 1 „Zakryj, napisz, sprawdź” z zestawu słabych, strona 2 „Teraz bez podglądu”
  // z odpowiedziami do góry nogami na dole. Na ekranie jej nie ma, na papierze jest tylko ona (@media print).
  // Android drukuje przez most (PrintManager), iPad przez UIPrintInteractionController, Windows (WebView2) i przeglądarka
  // przez window.print. Wynik z papieru rodzic wpisuje obok trafień z ekranu.
  function drukKartki(k) {
    const wz = $('druk-wzory'), zad = $('druk-zadania'); wz.textContent = ''; zad.textContent = '';
    for (const p of k.wzory) {
      const tr = document.createElement('tr'), a = document.createElement('td');
      a.className = 'wzor';
      const dz = document.createElement('div'); dz.className = 'dz'; dz.textContent = `${p.tresc} = ${p.wynik}`;
      const sp = document.createElement('div'); sp.className = 'sp'; sp.textContent = p.sposob;
      a.append(dz, sp); tr.appendChild(a);
      for (let i = 0; i < 2; i++) { const td = document.createElement('td'); td.className = 'pisz'; const kr = document.createElement('div'); kr.className = 'kreska'; td.appendChild(kr); tr.appendChild(td); }
      wz.appendChild(tr);
    }
    for (const p of k.zadania) {
      const d = document.createElement('div'); d.className = 'poz';
      d.append(`${p.tresc} = `); d.appendChild(document.createElement('b')); zad.appendChild(d);
    }
    $('druk-klucz').textContent = `Odpowiedzi dla rodzica: ${k.zadania.map((p, i) => `${i + 1}) ${p.wynik}`).join('  ')}`;
  }
  async function drukujKartke() {
    const teraz = Date.now();
    stan.zestaw = S.zestawSlabych(stan.dzialania, stan.zestaw);
    const k = S.kartka(stan.dzialania, stan.zestaw);
    drukKartki(k);
    stan.kartki = (stan.kartki || []).concat([{ ts: teraz, ids: k.zadania.map(p => p.id), n: k.zadania.length, dobrze: null }]).slice(-20);
    zapisz(); panelKartki();
    if (NATYWNA && typeof NATYWNA.drukuj === 'function') {
      const t = String((await NATYWNA.drukuj()) || '');
      if (t) powiedz('kartka-porownanie', t, /^Nie udało/.test(t));
      return;
    }
    window.print();
  }  function panelZgadywania(p) {
    const u = stan.ustawienia, s = (p.ms / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
    const bez = Number.isFinite(u.pomylekBezKary) ? u.pomylekBezKary : 2;
    $('zgadywanie-info').textContent = (u.punktZaPomylke === false ? 'Pomyłki nic nie kosztują. ' : `Od pomyłki nr ${bez + 1} w sesji każda kosztuje jednego Robuxa, ale sesja daje najmniej ${Math.ceil(u.punktyZaSesje / 2)}. „Nie wiem” nic nie kosztuje. `)
      + `Po drugim zgadywaniu, czyli złej odpowiedzi szybszej niż ${s} s, karta prosi, żeby pomyśleć chwilę${p.zDanych ? ` (to 10% najszybszych z ${p.dobrych} dobrych odpowiedzi).` : ` (od 20 dobrych odpowiedzi próg liczy się z jej czasów, teraz ${p.dobrych}).`}`;
    $('u-kara').value = u.punktZaPomylke === false ? 'nie' : 'tak'; $('u-bez-kary').value = String(bez); $('u-bez-kary').disabled = u.punktZaPomylke === false;
  }
  function panelKartki() {
    const k = (stan.kartki || []).slice(-1)[0];
    $('kartka-wynik').hidden = !k;
    if (!k) { $('kartka-porownanie').textContent = ''; return; }
    $('kartka-etykieta').textContent = `Dobrze na kartce z ${new Date(k.ts).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })}, z ${k.n}`;
    $('kartka-dobrze').max = String(k.n); $('kartka-dobrze').value = k.dobrze === null ? '' : String(k.dobrze);
    const e = S.trafieniaEkranu(stan.dzialania, k.ids);
    const ekran = e === null ? 'Na ekranie tych działań jeszcze nie było.' : `Na ekranie te same działania: ${Math.round(100 * e)}% dobrze.`;
    $('kartka-porownanie').textContent = k.dobrze === null ? `Po sprawdzeniu wpisz, ile było dobrze. ${ekran}` : `Na kartce ${k.dobrze} z ${k.n} (${Math.round(100 * k.dobrze / k.n)}%). ${ekran}`;
  }
  // Kasowanie bez pytania: dane idą najpierw do kopii, a „Cofnij wyczyszczenie” albo Ctrl+Z je przywraca.
  async function wyczysc() {
    if (!(await B.wyczysc())) { powiedz('dane-info', 'Nie udało się zrobić kopii, więc nic nie zostało skasowane.', true); return; }
    nowyStan(B.wczytajStan(), true);
    await pokazRodzicow(); wybierzZakladke('dane');
    const naNowo = async (ok, wyczyszczony) => { if (!ok) return false; nowyStan(B.wczytajStan(), wyczyszczony); await pokazRodzicow(); wybierzZakladke('dane'); return true; };
    krok('wyczyszczenie', async () => naNowo(await B.cofnijWyczyszczenie(), false), async () => naNowo(await B.wyczysc(), true), true);
  }

  async function cofnijWyczyszczenie() {
    if (!(await B.cofnijWyczyszczenie())) { powiedz('dane-info', 'Kopii już nie ma.', true); panelUstawien(); return; }
    nowyStan(B.wczytajStan(), false);
    await pokazRodzicow(); wybierzZakladke('dane');
  }

  // --- Zdarzenia -----------------------------------------------------------------------------------

  function podepnij() {
    $('przycisk-cwicz').addEventListener('click', () => przyDoroslym(() => zacznijSesje(S.rodzajCwicz(stan.ustawienia))));
    $('przycisk-reszta').addEventListener('click', () => przyDoroslym(() => zacznijSesje('reszta')));
    $('przycisk-klasowka').addEventListener('click', () => przyDoroslym(() => zacznijSesje(S.rodzajKlasowki(stan.ustawienia))));
    $('przycisk-slupek').addEventListener('click', () => przyDoroslym(zacznijSlupek));
    $('przycisk-sloik').addEventListener('click', () => pokazSloik(true));
    $('progi').addEventListener('click', ev => {
      const b = ev.target.closest('button[data-prog]'); if (!b || b.disabled) return;
      const p = Number(b.dataset.prog);
      wybranyProg = wybranyProg === p ? 0 : p;
      $('wyplata-info').textContent = ''; powiedz('wyplata-blad', '');
      odswiezSloik();
      if (wybranyProg >= S.HASLO_OD) setTimeout(() => $('wyplata-haslo').focus(), 0);
    });
    $('wyplac').addEventListener('click', wyplac);
    $('wyplata-haslo').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); wyplac(); } });
    $('u-cwicz').addEventListener('change', ev => {
      const przed = { cwicz: WYBORY_CWICZ.includes(stan.ustawienia.cwicz) ? stan.ustawienia.cwicz : 'samo' };
      stan.ustawienia.cwicz = WYBORY_CWICZ.includes(ev.target.value) ? ev.target.value : 'samo'; zapisz();
      zmianaUstawien('zmiana ćwiczenia', przed, { cwicz: stan.ustawienia.cwicz });
    });
    $('przycisk-rodzice').addEventListener('click', pokazPin);
    $('przycisk-postepy').addEventListener('click', pokazPostepy);
    $('postepy-wroc').addEventListener('click', () => { odswiezStart(); pokaz('start'); });
    $('dzien-po-dniu').addEventListener('click', () => { dniTeraz = null; pokazDni(); });
    $('dni-wroc').addEventListener('click', wsteczDni);
    $('dni-lista').addEventListener('click', ev => {
      const b = ev.target.closest('[data-dzien]'); if (!b || !dniTeraz) return;
      dniTeraz.dzien = Number(b.dataset.dzien); rysujDni(); window.scrollTo(0, 0); $('dni-tytul').focus({ preventScroll: true });
    });
    $('klawiatura').addEventListener('click', ev => { const b = ev.target.closest('button[data-k]'); if (b) klawisz(b.dataset.k); });
    $('klawiatura-slupek').addEventListener('click', ev => { const b = ev.target.closest('button[data-k]'); if (b) klawiszSlupek(b.dataset.k); });
    $('podpowiedz').addEventListener('click', () => {
      if (podp) { if (tryb === 'pytanie') nastepnaPodpowiedz(); return; } // w podpowiedzi ten przycisk to „Inny sposób”
      const b = biezaceDzialanie(); if (!b || tryb !== 'pytanie') return;
      uzytoPodpowiedzi = true;
      const lista = S.kolejnoscPomocy(stan.pomoce, b.d, b.w.odwroc);
      if (!lista.length) { $('sposob').textContent = S.sposob(b.d, b.w.odwroc, b.w.reszta); $('podpowiedz').disabled = true; return; }
      podp = { b, lista, poziom: 0, krok: 0, zapisane: false, w: null };
      pokazPodpowiedz();
    });
    // „Nie lubię tej”: ten sposób nie wraca w tej rodzinie (Ctrl+Z go przywraca), od razu następna podpowiedź.
    $('nie-lubie').addEventListener('click', () => {
      if (!podp || tryb !== 'pytanie') return;
      const b = podp.b, h = podp.lista[podp.poziom], przed = stan.pomoce;
      stan.pomoce = S.wylaczPomoc(stan.pomoce, b.d, h.id); zapisz();
      const po_ = stan.pomoce, ustaw = v => () => { stan.pomoce = v; zapisz(); return true; };
      krok('wyłączenie podpowiedzi', ustaw(przed), ustaw(po_), true);
      podp.lista.splice(podp.poziom, 1); podp.poziom -= 1; nastepnaPodpowiedz();
    });    $('slupek-podpowiedz').addEventListener('click', () => {
      if (!zad || trybS !== 'pytanie') return;
      zad.podpowiedz = true;
      $('slupek-info').textContent = S.pytanieKroku(zad.zadanie.kroki[zad.cur], zad.zadanie.dzielnik).podpowiedz;
      $('slupek-podpowiedz').disabled = true;
    });
    $('sesja-koniec').addEventListener('click', zakonczSesje);
    $('slupek-koniec').addEventListener('click', koniecSlupka);
    $('przerwa-latwe').addEventListener('click', () => {
      if (przerwaZ === 'slupek') {
        if (!sl) { pokaz('start'); return; }
        // Zamiast trudnego zadania jedno łatwe na koniec.
        sl.zadan = sl.nr + 1; pokaz('slupek'); noweZadanie(1); return;
      }
      if (!sesja) { pokaz('start'); return; }
      S.dolozLatwe(sesja, stan.dzialania, 3); pokaz('sesja'); nastepne();
    });
    $('przerwa-koniec').addEventListener('click', () => (przerwaZ === 'slupek' ? koniecSlupka() : zakonczSesje()));
    for (const k of ['reszta', 'slupek', 'klasowka']) {
      $(`modul-${k}`).addEventListener('change', ev => {
        const przed = { moduly: { ...stan.ustawienia.moduly } };
        stan.ustawienia.moduly[k] = ev.target.value; zapisz(); panelModulow();
        zmianaUstawien('zmiana modułu', przed, { moduly: { ...stan.ustawienia.moduly } });
      });
    }
    $('u-zadan').addEventListener('change', ev => {
      const n = Math.round(Number(ev.target.value)), przed = stan.ustawienia.zadanSlupka;
      stan.ustawienia.zadanSlupka = Number.isFinite(n) ? Math.min(6, Math.max(1, n)) : 3; zapisz(); panelModulow();
      zmianaUstawien('zmiana liczby zadań', { zadanSlupka: przed }, { zadanSlupka: stan.ustawienia.zadanSlupka });
    });
    $('koniec-wroc').addEventListener('click', () => { odswiezStart(); pokaz('start'); });
    $('kartka-drukuj').addEventListener('click', drukujKartke);
    const zmianaKary = () => {
      const u = stan.ustawienia, przed = { punktZaPomylke: u.punktZaPomylke !== false, pomylekBezKary: Number.isFinite(u.pomylekBezKary) ? u.pomylekBezKary : 2 };
      const n = Math.round(Number($('u-bez-kary').value));
      u.punktZaPomylke = $('u-kara').value === 'tak'; u.pomylekBezKary = Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : przed.pomylekBezKary; zapisz();
      panelZgadywania(S.progZgadywania(ostatnieWszystkie));
      zmianaUstawien('zmiana kary za pomyłki', przed, { punktZaPomylke: u.punktZaPomylke, pomylekBezKary: u.pomylekBezKary });
    };
    $('u-kara').addEventListener('change', zmianaKary); $('u-bez-kary').addEventListener('change', zmianaKary);
    $('kartka-dobrze').addEventListener('change', ev => {
      const k = (stan.kartki || []).slice(-1)[0]; if (!k) return;
      const n = Math.round(Number(ev.target.value)), przed = k.dobrze;
      const po = ev.target.value === '' || !Number.isFinite(n) ? null : Math.min(k.n, Math.max(0, n));
      const ustaw = v => () => { k.dobrze = v; zapisz(); panelKartki(); return true; };
      ustaw(po)();
      if (przed !== po) krok('wynik z kartki', ustaw(przed), ustaw(po));
    });
    // Jacek, 28.11.2026: „5 to minimum, ona chętnie i więcej, do 10, a nawet 15”. Każde 5 minut to osobna sesja
    // z własnym łatwym początkiem i końcem; do limitu dziennego każda daje punkty, potem idą bez punktów.
    $('koniec-dalej').addEventListener('click', () => przyDoroslym(() => { if (ostatniRodzaj === 'slupek') zacznijSlupek(); else zacznijSesje(ostatniRodzaj); }));
    $('u-dorosly').addEventListener('change', ev => {
      const przed = { przyDoroslym: !!stan.ustawienia.przyDoroslym };
      stan.ustawienia.przyDoroslym = ev.target.value === 'tak' && !!stan.ustawienia.pin; zapisz(); panelModulow();
      zmianaUstawien('zmiana ćwiczenia przy dorosłym', przed, { przyDoroslym: stan.ustawienia.przyDoroslym });
    });
    $('sloik-wroc').addEventListener('click', () => { odswiezStart(); pokaz('start'); });
    $('pin-formularz').addEventListener('submit', pinOk);
    $('pin-wroc').addEventListener('click', () => pokaz('start'));
    $('rodzice-wroc').addEventListener('click', () => { odswiezStart(); pokaz('start'); });
    $('zakladki').addEventListener('click', ev => { const b = ev.target.closest('[data-id]'); if (b) wybierzZakladke(b.dataset.id); });
    $('nagroda-formularz').addEventListener('submit', zapiszNagrode);
    for (const id of ['u-punkty', 'u-sesji', 'u-premia-pewne', 'u-premia-dni', 'u-haslo', 'u-budzet', 'u-cena']) $(id).addEventListener('change', () => { zapiszNagrode(); panelSloika(); });
    $('u-imie').addEventListener('change', () => zapiszNagrode());

    $('dodaj-bonus').addEventListener('click', dodajBonus);
    $('pobierz-csv').addEventListener('click', pobierz);
    if ((NATYWNA && NATYWNA.wyslij) || (navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.csv', { type: 'text/csv' })] }))) {
      $('udostepnij-csv').hidden = false;
      $('udostepnij-csv').addEventListener('click', udostepnij);
    }
    // „Zmień PIN” jest czynny dopiero przy 4–8 cyfrach. Zmiany PIN-u nie widać, więc ta jedna dostaje krótkie potwierdzenie.
    $('nowy-pin').addEventListener('input', panelUstawien);
    $('zmien-pin').addEventListener('click', () => {
      const v = $('nowy-pin').value.trim();
      if (!/^[0-9]{4,8}$/.test(v)) return;
      const przed = stan.ustawienia.pin;
      stan.ustawienia.pin = v; zapisz(); $('nowy-pin').value = ''; panelUstawien();
      zmianaUstawien('zmiana PIN-u', { pin: przed }, { pin: v });
      powiedz('pin-info', 'PIN zmieniony.');
    });
    $('przywroc-kolejnosc').addEventListener('click', () => {
      const teraz = () => Object.fromEntries(Object.entries(kolejnosci).map(([n, k]) => [n, k.kolejnosc()]));
      const przed = teraz();
      for (const k of Object.values(kolejnosci)) k.przywroc();
      panelUstawien();
      const uloz = o => () => { for (const [n, l] of Object.entries(o)) kolejnosci[n].ustaw(l); return true; };
      krok('przywrócenie kolejności', uloz(przed), uloz(teraz()));
    });
    $('wspolne-link').addEventListener('click', async () => {
      const l = globalThis.Wspolne && Wspolne.link(); if (!l) return;
      if (navigator.share && !NATYWNA) {
        try { await navigator.share({ title: 'Tabliczka', url: l }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
      }
      try { await navigator.clipboard.writeText(l); powiedz('wspolne-info', 'Link skopiowany. Otwórz go na drugim urządzeniu.'); return; } catch (e) { /* bez schowka */ }
      $('wspolne-info').textContent = l; // do skopiowania palcem
    });
    $('wspolne-ok').addEventListener('click', () => {
      if (!globalThis.Wspolne) return;
      if (!Wspolne.ustawKanal($('wspolne-kod').value)) { powiedz('wspolne-info', 'To nie jest link Tabliczki. Skopiuj go jeszcze raz.', true); return; }
      $('wspolne-kod').value = ''; panelWspolnych(); Wspolne.synchronizuj();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && document.body.dataset.ekran === 'start' && globalThis.Wspolne) Wspolne.synchronizuj();
    });
    $('wyczysc').addEventListener('click', wyczysc);
    $('cofnij-wyczyszczenie').addEventListener('click', cofnijWyczyszczenie);

    // Klawiatura komputera: cyfry, Backspace, Enter, Escape.
    document.addEventListener('keydown', ev => {
      const e = document.body.dataset.ekran;
      // Ctrl+Z cofa, Ctrl+Y i Ctrl+Shift+Z ponawiają. W polu tekstowym zostaje zwykłe cofanie pisania, w ćwiczeniu nic.
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && /^[zy]$/i.test(ev.key)) {
        const wPolu = ev.target && ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable="true"]');
        if (wPolu || e === 'sesja' || e === 'slupek') return;
        ev.preventDefault();
        if (ev.key.toLowerCase() === 'y' || ev.shiftKey) ponowKrok(); else cofnijKrok();
        return;
      }
      // Escape cofa ze Słoika, PIN-u i widoku rodziców. W sesji nie: łatwo o pomyłkę.
      if (ev.key === 'Escape' && (e === 'sloik' || e === 'pin' || e === 'rodzice' || e === 'dni' || e === 'postepy')) { wstecz(); ev.preventDefault(); return; }
      if ((e !== 'sesja' && e !== 'slupek') || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const kl = e === 'slupek' ? klawiszSlupek : klawisz;
      if (/^[0-9]$/.test(ev.key)) { kl(ev.key); ev.preventDefault(); }
      else if (ev.key === 'Backspace') { kl('usun'); ev.preventDefault(); }
      else if (ev.key === 'Enter') {
        if (ev.target.closest && ev.target.closest('button')) return; // Enter na przycisku sam go klika
        kl('ok'); ev.preventDefault();
      }
    });

    kolejnosci.kafle = P.wlacz($('kafle'), { klucz: 'kafle-start', ogloszenie: ogloś, poPrzestawieniu: przestawienie('kafle') });
    kolejnosci.zakladki = P.wlacz($('zakladki'), { klucz: 'zakladki-rodzice', ogloszenie: ogloś, poZmianie: () => { if (kolejnosci.zakladki) panelUstawien(); }, poPrzestawieniu: przestawienie('zakladki') });
  }

  function start() {
    podepnij();
    if (globalThis.Wspolne) {
      Wspolne.podlacz({ stan: () => stan, zastap: zastapStan, moznaTeraz: () => ['start', 'sloik'].includes(document.body.dataset.ekran),
        poSynchronizacji: () => { const e = document.body.dataset.ekran; if (e === 'rodzice') panelWspolnych(); else if (e === 'dni') pokazDni(); } });
    }
    odswiezStart();
    pokaz('start');
    B.utrwal();
    // W aplikacjach pliki są na miejscu, więc service worker nie jest potrzebny.
    if (!NATYWNA && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* bez pracy offline */ });
      // Nowa wersja wchodzi od razu (Jacek, 28.11.2026): gdy nowy service worker przejmie stronę, przeładowujemy ją raz.
      // Pierwsza instalacja nie przeładowuje (strona jest już z sieci), a w trakcie ćwiczenia czekamy na powrót na start.
      let bylKontroler = !!navigator.serviceWorker.controller, przeladowano = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!bylKontroler) { bylKontroler = true; return; }
        if (przeladowano) return;
        przeladowano = true;
        if (document.body.dataset.ekran === 'start') location.reload(); else przeladujNaStarcie = true;
      });
    }
  }

  // Dla testów automatycznych (testy\ekrany.cjs): podgląd stanu bez grzebania w środku.
  /** Przycisk „wstecz” telefonu: z każdego ekranu wraca na start; na starcie zwraca false (zamknij aplikację). */
  function wstecz() {
    const e = document.body.dataset.ekran;
    if (e === 'start') return false;
    if (e === 'sesja') zakonczSesje();
    else if (e === 'slupek') koniecSlupka();
    else if (e === 'przerwa') { if (przerwaZ === 'slupek') koniecSlupka(); else zakonczSesje(); }
    else if (e === 'dni') wsteczDni();
    else { odswiezStart(); pokaz('start'); }
    return true;
  }

  globalThis.Aplikacja = {
    wstecz,
    stan: () => stan, sesja: () => sesja, tryb: () => tryb, pokazKlocki, podp: () => (podp ? { ids: podp.lista.map(h => h.id), poziom: podp.poziom, krok: podp.krok, kroki: podp.lista[podp.poziom].kroki } : null),
    slupek: () => (zad ? { kroki: zad.zadanie.kroki, cur: zad.cur, dzielna: zad.zadanie.dzielna, dzielnik: zad.zadanie.dzielnik, iloraz: zad.zadanie.iloraz, reszta: zad.zadanie.reszta } : null),
    trybSlupka: () => trybS,
  };
  start();
})();
