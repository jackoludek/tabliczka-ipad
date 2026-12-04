/* Silnik nauki: działania, pudełka powtórek, dobór pytań, ocena odpowiedzi, punkty i eksport.
 * Bez ekranu i bez zapisu, więc da się go sprawdzić testami w Node (testy\silnik.test.cjs).
 *
 * Skąd te zasady (plik z researchem i planem obok projektu):
 * - pytamy, nie pokazujemy (przypominanie z pamięci, fiszki > recytowanie),
 * - dużo trafień: nowych działań w sesji mało, reszta to rzeczy już znane (Jansen i in. 2013),
 * - przemieszane działania (Rohrer i in.), dzielenie osobno od mnożenia (Rickard 2005),
 * - czas mierzony po cichu; szybkie złe odpowiedzi pod rząd to sygnał „chcę uciec” (Cipora 2015),
 * - punkty za skończone sesje, nie za wynik (Fryer 2011).
 */
(function () {
  'use strict';

  const MIN = 2;
  const MAX = 9;
  const DZIEN_MS = 86400000;
  // Pudełko 0 = jeszcze nie umie. Każdy awans (najwyżej raz dziennie) odsuwa powtórkę.
  const ODSTEPY_DNI = [0, 1, 3, 7, 14, 30];
  const NAJWYZSZE = ODSTEPY_DNI.length - 1;

  const USTAWIENIA = Object.freeze({
    szybkoMs: 4000,          // dobrze w tym czasie = płynnie (palec na klawiaturze telefonu wliczony)
    ucieczkaMs: 1500,        // zła odpowiedź szybsza niż to: możliwa „ucieczka”, nie niewiedza
    pytanWSesji: 18,
    minPytan: 8,             // krótsza sesja liczy się do punktów tylko, gdy skończyła całą kolejkę
    maxNowych: 3,            // w ćwiczeniu najwyżej 3 działania, których dziecko jeszcze nie umie
    maxNowychSprawdzian: 12, // w sprawdzianie startowym tyle niewidzianych naraz
    maxWsparciaSprawdzian: 6,
    bledowNaSesje: 2,        // sprawdzian: tyle pomyłek na sesję najwyżej się spodziewamy
    sesjaMaxMs: 10 * 60000,  // po 10 minutach zostaje tylko łatwe pytanie na koniec
    progTrafien: 0.7,        // poniżej tego w ostatnich odpowiedziach: koniec z nowymi w tej sesji
  });

  // --- Działania -------------------------------------------------------------------------

  /** Wszystkie 100 działań: 36 par mnożenia (a ≤ b, kolejność czynników losowana przy pytaniu)
   *  i 64 dzielenia w zakresie tabliczki, każde osobno, bo w pamięci siedzą osobno. */
  function wszystkie() {
    const lista = [];
    for (let a = MIN; a <= MAX; a++) for (let b = a; b <= MAX; b++) lista.push({ id: `m:${a}:${b}`, typ: 'm', a, b });
    for (let a = MIN; a <= MAX; a++) for (let b = MIN; b <= MAX; b++) lista.push({ id: `d:${a * b}:${a}`, typ: 'd', p: a * b, a, b });
    return lista;
  }

  /** Dzielenie z resztą w pamięci: 72 rodziny „dzielnik × iloraz” (2–9 × 1–9). Reszta (1 … dzielnik−1)
   *  jest losowana przy każdym pytaniu, bo umiejętność to ta sama: znaleźć najbliższy wynik w tabliczce. */
  function reszty() {
    const lista = [];
    for (let a = MIN; a <= MAX; a++) for (let b = 1; b <= MAX; b++) lista.push({ id: `r:${a}:${b}`, typ: 'r', a, b });
    return lista;
  }

  /** Przed klasówką (28.11.2026, Jacek przez rozmowę „Matma Mai”): połowa liczb parzystych od 10 do 40 (h:n, „36 : 2”),
   *  podwojenie od 10 do 20 (p:k, „2 × 17”) i z tabliczki mnożenie przez 3, 4 i 6. Mnożenie to te same m:a:b co w „Ćwicz”,
   *  więc postęp jest wspólny. */
  const CZYNNIKI_KLASOWKI = [3, 4, 6];
  function klasowka() {
    const lista = wszystkie().filter(d => d.typ === 'm' && (CZYNNIKI_KLASOWKI.includes(d.a) || CZYNNIKI_KLASOWKI.includes(d.b)));
    for (let n = 10; n <= 40; n += 2) lista.push({ id: `h:${n}`, typ: 'h', a: n });
    for (let k = 10; k <= 20; k++) lista.push({ id: `p:${k}`, typ: 'p', a: k });
    return lista;
  }
  let idKlasowki = null;

  /** Przed klasówką z działu III (4.12.2026, Jacek przez rozmowę „Matma Mai”: kąty i skala). Odejmowanie od 180 (o:x, „180 − 42”,
   *  x od 20 do 160), połowa liczb parzystych do 48 (h:n jak w dziale II, od 42 do 48 nowe), dzielenie przez 4 i 8 (q:n:k, skala 1 : 4
   *  i 1 : 8), podwojenie do 24 (p:k jak w dziale II), mnożenie przez 3 i 4 liczb od 10 do 24 (w:k:n, skala 3 : 1) i 180 : (k + 1)
   *  dla kątów przyległych „k razy większy” (c:k). Połowa i podwojenie to te same h i p co w dziale II, więc postęp jest wspólny. */
  const CZESCI_KATA = [1, 2, 3, 4, 5, 8];
  const OD_DZIELENIA = { 4: 8, 8: 16 };
  function katy() {
    const lista = [];
    for (let x = 20; x <= 160; x++) lista.push({ id: `o:${x}`, typ: 'o', a: x });
    for (let n = 10; n <= 48; n += 2) lista.push({ id: `h:${n}`, typ: 'h', a: n });
    for (const k of [4, 8]) for (let n = OD_DZIELENIA[k]; n <= 48; n += k) lista.push({ id: `q:${n}:${k}`, typ: 'q', a: n, b: k });
    for (let k = 10; k <= 24; k++) lista.push({ id: `p:${k}`, typ: 'p', a: k });
    for (const k of [3, 4]) for (let n = 10; n <= 24; n++) lista.push({ id: `w:${k}:${n}`, typ: 'w', a: k, b: n });
    for (const k of CZESCI_KATA) lista.push({ id: `c:${k}`, typ: 'c', a: k });
    return lista;
  }
  let idKatow = null;
  /** Co ćwiczy kafelek „Przed klasówką”: dział III (kąty i skala), a dział II (połowa i × 3, 4, 6), gdy rodzice wybrali go w Ustawieniach. */
  function rodzajKlasowki(ustawienia) { return ((ustawienia && ustawienia.moduly) || {}).klasowka === 'ii' ? 'klasowka' : 'katy'; }

  /** Pula działań jednego rodzaju sesji: 'tabliczka' (100), 'reszta' (72), 'klasowka' (48), a od 29.11.2026 z wyboru rodziców
   *  dla „Ćwicz” (Jacek: „przełączać np. z ćwiczenia na start mnożenia na dzielenie”): 'mnozenie' (36), 'dzielenie' (64)
   *  i 'polowa' (16 połówek od 10 do 40). Działania są te same co w „Ćwicz”, więc postęp jest wspólny. */
  function pula(rodzaj) {
    if (rodzaj === 'reszta') return reszty();
    if (rodzaj === 'klasowka') return klasowka();
    if (rodzaj === 'katy') return katy();
    if (rodzaj === 'mnozenie') return wszystkie().filter(d => d.typ === 'm');
    if (rodzaj === 'dzielenie') return wszystkie().filter(d => d.typ === 'd');
    if (rodzaj === 'polowa') return klasowka().filter(d => d.typ === 'h');
    return wszystkie();
  }
  function zPuli(id, rodzaj) {
    if (rodzaj === 'reszta') return String(id).startsWith('r:');
    if (rodzaj === 'klasowka') { if (!idKlasowki) idKlasowki = new Set(klasowka().map(d => d.id)); return idKlasowki.has(String(id)); }
    if (rodzaj === 'katy') { if (!idKatow) idKatow = new Set(katy().map(d => d.id)); return idKatow.has(String(id)); }
    if (rodzaj === 'mnozenie') return /^m:/.test(String(id));
    if (rodzaj === 'dzielenie') return /^d:/.test(String(id));
    if (rodzaj === 'polowa') return /^h:/.test(String(id));
    return /^[md]:/.test(String(id));
  }
  /** Co ćwiczy „Ćwicz” według wyboru rodziców (ustawienie cwicz): samo dobiera, mnożenie, dzielenie, połowa, przed klasówką. */
  const CWICZ = { samo: 'tabliczka', mnozenie: 'mnozenie', dzielenie: 'dzielenie', polowa: 'polowa', klasowka: 'klasowka' };
  function rodzajCwicz(ustawienia) {
    const r = CWICZ[(ustawienia && ustawienia.cwicz) || 'samo'] || 'tabliczka';
    return r === 'klasowka' ? rodzajKlasowki(ustawienia) : r;
  }

  function dzialanie(id) {
    const [typ, x, y] = String(id).split(':');
    const n1 = Number(x), n2 = Number(y);
    if (typ === 'm' && n1 >= MIN && n2 <= MAX && n1 <= n2) return { id, typ, a: n1, b: n2 };
    if (typ === 'd' && n2 >= MIN && n2 <= MAX && n1 % n2 === 0 && n1 / n2 >= MIN && n1 / n2 <= MAX) return { id, typ, p: n1, a: n2, b: n1 / n2 };
    if (typ === 'r' && n1 >= MIN && n1 <= MAX && n2 >= 1 && n2 <= MAX) return { id, typ, a: n1, b: n2 };
    if (typ === 'h' && y === undefined && n1 % 2 === 0 && n1 >= 10 && n1 <= 48) return { id, typ, a: n1 };
    if (typ === 'p' && y === undefined && Number.isInteger(n1) && n1 >= 10 && n1 <= 24) return { id, typ, a: n1 };
    if (typ === 'o' && y === undefined && Number.isInteger(n1) && n1 >= 20 && n1 <= 160) return { id, typ, a: n1 };
    if (typ === 'q' && OD_DZIELENIA[n2] && Number.isInteger(n1) && n1 % n2 === 0 && n1 >= OD_DZIELENIA[n2] && n1 <= 48) return { id, typ, a: n1, b: n2 };
    if (typ === 'w' && (n1 === 3 || n1 === 4) && Number.isInteger(n2) && n2 >= 10 && n2 <= 24) return { id, typ, a: n1, b: n2 };
    if (typ === 'c' && y === undefined && CZESCI_KATA.includes(n1)) return { id, typ, a: n1 };
    throw new Error(`Nieznane działanie: ${id}`);
  }

  /** Wynik: iloczyn albo iloraz. Przy dzieleniu z resztą iloraz (reszta jest we wpisie kolejki). */
  function wynik(d) {
    if (d.typ === 'm' || d.typ === 'w') return d.a * d.b;
    if (d.typ === 'h') return d.a / 2;
    if (d.typ === 'p') return 2 * d.a;
    if (d.typ === 'o') return 180 - d.a;
    if (d.typ === 'q') return d.a / d.b;
    if (d.typ === 'c') return 180 / (d.a + 1);
    return d.b;
  }

  function tresc(d, odwroc, reszta) {
    if (d.typ === 'o') return `180 − ${d.a}`;
    if (d.typ === 'q') return `${d.a} : ${d.b}`;
    if (d.typ === 'w') return `${d.a} × ${d.b}`;
    if (d.typ === 'c') return `180 : ${d.a + 1}`;
    if (d.typ === 'h') return `${d.a} : 2`;
    if (d.typ === 'p') return `2 × ${d.a}`;
    if (d.typ === 'm') return odwroc ? `${d.b} × ${d.a}` : `${d.a} × ${d.b}`;
    if (d.typ === 'r') return `${d.a * d.b + (reszta || 1)} : ${d.a}`;
    return `${d.p} : ${d.a}`;
  }

  /** Nazwa dla pochwały i dla rodziców (rodzina z resztą: „46–49 : 5”). */
  function nazwa(d) {
    if (d.typ === 'r') return d.a === 2 ? `${d.a * d.b + 1} : 2` : `${d.a * d.b + 1}–${d.a * d.b + d.a - 1} : ${d.a}`;
    return tresc(d);
  }

  /** Przybliżona trudność na start (efekt wielkości: 6, 7, 8 trudne; 2, 5, kwadraty łatwiejsze). */
  function trudnosc(d) {
    // Dział III: od 180 okrągłe łatwiej, a z jednościami zawsze trzeba pożyczyć, więc są równie trudne. Przez 8 trudniej niż przez 4,
    // × 4 trudniej niż × 3. Zakresy na siebie zachodzą, żeby już pierwsze sesje miały właściwe zadania (dobór dokłada losowo do 2).
    if (d.typ === 'o') return d.a % 10 === 0 ? 5 : 6;
    if (d.typ === 'q') return (d.b === 4 ? 9 : 10) + (d.a > 24 ? 1 : 0);
    if (d.typ === 'w') return (d.a === 3 ? 7 : 8) + (d.b % 10 >= 5 ? 1 : 0);
    if (d.typ === 'c') return { 1: 4, 2: 6, 5: 7, 8: 7, 3: 8, 4: 8 }[d.a];
    // Połowa: parzyste dziesiątki (20, 24, 28) łatwiej niż nieparzyste (30, 36), bo z nich wychodzi „i pół dziesiątki”.
    if (d.typ === 'h') return d.a === 10 ? 5 : (Math.floor(d.a / 10) % 2 ? 12 : 8) + (d.a % 10 >= 6 ? 1 : 0);
    // Podwojenie: z przeniesieniem (15–19) trudniej.
    if (d.typ === 'p') return d.a % 10 === 0 ? 4 : d.a % 10 >= 5 ? 11 : 7;
    const x = Math.min(d.a, d.b), y = Math.max(d.a, d.b);
    let t = x + y;
    if (x === 2) t -= 6;
    if (x === 5 || y === 5) t -= 4;
    if (x === y) t -= 2;
    if (y === 9) t -= 1;
    if (d.typ === 'd') t += 3;
    if (d.typ === 'r') t += x === 1 ? -4 : 4;
    return t;
  }

  /** Sposób na wolne albo pomylone działanie. Nie podaje wyniku wprost. */
  const SPOSOB_KATA = { 1: 'Połowa ze 180: połowa ze 100 i połowa z 80.', 2: '18 dziesiątek : 3, potem dopisz 0.', 3: 'Przez 4 to dwa razy połowa: najpierw połowa ze 180.',
    4: 'Przez 5 to przez 10 i podwojenie: 180 : 10, potem podwój.', 5: '18 dziesiątek : 6, potem dopisz 0.', 8: '18 dziesiątek : 9, potem dopisz 0.' };
  function sposob(d, odwroc, reszta) {
    // Dział III: od 180 najpierw dziesiątki, potem jedności (180 − 42 = 140 − 2); przez 4 to dwa razy połowa; × 3 dziesiątkami osobno.
    if (d.typ === 'o') {
      const j = d.a % 10, D = d.a - j;
      return j ? `Najpierw dziesiątki, potem jedności: 180 − ${D}, potem odejmij ${j}.` : `18 dziesiątek minus ${D / 10}, potem dopisz 0.`;
    }
    if (d.typ === 'q') return `Przez ${d.b} to ${d.b === 4 ? 'dwa' : 'trzy'} razy połowa: najpierw połowa z ${d.a}.`;
    if (d.typ === 'w') { const j = d.b % 10; return j ? `${d.b} to ${d.b - j} i ${j}. Pomnóż każde przez ${d.a} i dodaj.` : `${d.a} × ${d.b / 10}, potem dopisz 0.`; }
    if (d.typ === 'c') return SPOSOB_KATA[d.a];
    // Połowa i podwojenie na pieniądzach i dziesiątkach osobno, tak jak uczy Maję mama (36 zł to 30 zł i 6 zł).
    if (d.typ === 'h') {
      const n = d.a, j = n % 10;
      if (j) return `${n} zł to ${n - j} zł i ${j} zł. Każde podziel na pół i dodaj.`;
      if ((n / 10) % 2 === 0) return `Połowa z ${n / 10}, potem dopisz 0.`;
      if (n === 10) return '10 zł po równo na dwie osoby.';
      return `${n} zł to ${n - 10} zł i 10 zł. Każde podziel na pół i dodaj.`;
    }
    if (d.typ === 'p') {
      const k = d.a, j = k % 10;
      return j ? `${k} to ${k - j} i ${j}. Podwój każde i dodaj.` : `Podwój ${k / 10}, potem dopisz 0.`;
    }
    if (d.typ === 'd') return `Pomyśl: ${d.a} × ? = ${d.p}`;
    if (d.typ === 'r') return `Szukaj w tabliczce ${d.a} największego wyniku, który nie przekracza ${d.a * d.b + (reszta || 1)}. Reszta to to, co zostaje.`;
    const [x, y] = odwroc ? [d.b, d.a] : [d.a, d.b];
    const maly = Math.min(x, y), duzy = Math.max(x, y);
    if (maly === 2) return `Podwój: ${duzy} + ${duzy}`;
    if (maly === 5 || duzy === 5) { const inna = maly === 5 ? duzy : maly; return `Połowa z ${inna} × 10, czyli ${inna * 10} : 2`; }
    if (duzy === 9) return `${maly} × 10 = ${maly * 10}, potem odejmij ${maly}`;
    if (maly === 4 || duzy === 4) { const inna = maly === 4 ? duzy : maly; return `Podwój dwa razy: ${inna} → ${inna * 2} → …`; }
    if (maly === 8 || duzy === 8) { const inna = maly === 8 ? duzy : maly; return `Podwój trzy razy: ${inna} → ${inna * 2} → …`; }
    if (maly === 3) return `Trzy razy: ${duzy} + ${duzy} + ${duzy}`;
    if (maly === duzy) return `${maly} × ${maly - 1} i dodaj jeszcze ${maly}`;
    return `${duzy} × 5 = ${duzy * 5}, potem dodaj ${maly - 5} × ${duzy}`;
  }
  /** Klocki do sposobu (28.11.2026, metoda skandynawska według rozmowy „Matma Mai”): trudne działanie ze znanych, bez kropek
   * do liczenia (Maja: „przecież nie będę ich liczyła”). Dwa klocki, każdy z działaniem i wynikiem, szerokie w proporcji
   * do wielkości (waga), i kroki z pytaniem („Ile to 5 × 8?”, potem „Dodaj jeszcze jedno 8.”). Przy dzieleniu klocki mnożenia,
   * które je sprawdza. Sposoby: × 2 podwój, × 5 połowa z × 10, × 9 to × 10 bez jednego rzędu, × 3 to × 2 i jeszcze jeden rząd,
   * × 4 dwa razy × 2, × 6 to × 5 i jeszcze jeden rząd, × 7 to × 5 i × 2, × 8 dwa razy × 4. Połowa i podwojenie dziesiątkami osobno.
   * Zwraca { czesci: [{ tekst, wynik, waga, minus }], rownanie, wynik, kroki: [{ pytanie, odp }] } albo null. */
  const PIERWSZENSTWO = [2, 5, 9, 3, 4, 6, 7, 8];
  function klocki(d, odwroc) {
    if (d.typ === 'd') return klocki({ typ: 'm', a: d.a, b: d.b }, false);
    // Od 180 odejmujemy dziesiątki i jedności osobno (180 − 40 − 2), a × 3 i × 4 dziesiątkami osobno (3 × 10 i 3 × 7).
    if (d.typ === 'o') {
      const j = d.a % 10, D = d.a - j;
      if (!j) return null;
      return { czesci: [{ tekst: '180', wynik: 180, waga: 180 }, { tekst: `${D}`, wynik: D, waga: D, minus: true }, { tekst: `${j}`, wynik: j, waga: j, minus: true }],
        rownanie: `180 − ${D} − ${j}`, wynik: 180 - d.a,
        kroki: [{ pytanie: `Ile to 180 − ${D}?`, odp: 180 - D }, { pytanie: `Odejmij jeszcze ${j}.`, odp: 180 - d.a }] };
    }
    if (d.typ === 'w') {
      const f = d.a, n = d.b, j = n % 10;
      if (!j) return null;
      return { czesci: [{ tekst: `${f} × ${n - j}`, wynik: f * (n - j), waga: n - j }, { tekst: `${f} × ${j}`, wynik: f * j, waga: j }],
        rownanie: `${f * (n - j)} + ${f * j}`, wynik: f * n,
        kroki: [{ pytanie: `Ile to ${f} × ${n - j}?`, odp: f * (n - j) }, { pytanie: `Dodaj ${f} × ${j}.`, odp: f * n }] };
    }
    if (d.typ === 'h') {
      const n = d.a, j = n % 10, dz = j ? n - j : n === 30 ? 20 : 0, re = j || (n === 30 ? 10 : 0);
      if (!dz) return null;
      return { czesci: [{ tekst: `${dz} : 2`, wynik: dz / 2, waga: dz }, { tekst: `${re} : 2`, wynik: re / 2, waga: re }],
        rownanie: `${dz / 2} + ${re / 2}`, wynik: n / 2,
        kroki: [{ pytanie: `Ile to połowa z ${dz}?`, odp: dz / 2 }, { pytanie: `Dodaj połowę z ${re}.`, odp: n / 2 }] };
    }
    if (d.typ === 'p') {
      const k = d.a, j = k % 10;
      if (!j) return null;
      return { czesci: [{ tekst: `2 × ${k - j}`, wynik: 2 * (k - j), waga: k - j }, { tekst: `2 × ${j}`, wynik: 2 * j, waga: j }],
        rownanie: `${2 * (k - j)} + ${2 * j}`, wynik: 2 * k,
        kroki: [{ pytanie: `Ile to 2 × ${k - j}?`, odp: 2 * (k - j) }, { pytanie: `Dodaj 2 × ${j}.`, odp: 2 * k }] };
    }
    if (d.typ !== 'm') return null;
    const [x, y] = odwroc ? [d.b, d.a] : [d.a, d.b];
    const f = PIERWSZENSTWO.find(n => n === x || n === y), k = f === x ? y : x, W = f * k;
    const c = (ile, minus) => ({ tekst: `${ile} × ${k}`, wynik: ile * k, waga: ile, minus: !!minus });
    const dwa = (p, q, drugie) => ({ czesci: [p, q], rownanie: `${p.wynik} + ${q.wynik}`, wynik: W,
      kroki: [{ pytanie: `Ile to ${p.tekst}?`, odp: p.wynik }, { pytanie: drugie, odp: W }] });
    if (f === 2) return { czesci: [{ tekst: `${k}`, wynik: k, waga: 1 }, { tekst: `${k}`, wynik: k, waga: 1 }], rownanie: `${k} + ${k}`, wynik: W,
      kroki: [{ pytanie: `Podwój: ile to ${k} + ${k}?`, odp: W }] };
    if (f === 5) return { czesci: [c(10)], rownanie: `${10 * k} : 2`, wynik: W,
      kroki: [{ pytanie: `Ile to 10 × ${k}?`, odp: 10 * k }, { pytanie: `A połowa z ${10 * k}?`, odp: W }] };
    if (f === 9) return { czesci: [c(10), c(1, true)], rownanie: `${10 * k} − ${k}`, wynik: W,
      kroki: [{ pytanie: `Ile to 10 × ${k}?`, odp: 10 * k }, { pytanie: `Odejmij jedno ${k}.`, odp: W }] };
    if (f === 3) return dwa(c(2), c(1), `Dodaj jeszcze jedno ${k}.`);
    if (f === 4) return dwa(c(2), c(2), `Podwój: ${2 * k} + ${2 * k}.`);
    if (f === 6) return dwa(c(5), c(1), `Dodaj jeszcze jedno ${k}.`);
    if (f === 7) return dwa(c(5), c(2), `Dodaj jeszcze 2 × ${k}.`);
    return dwa(c(4), c(4), `Podwój: ${4 * k} + ${4 * k}.`);
  }  // --- Podpowiedzi po błędzie (28.11.2026, raport Gemini Deep Research, część 2 i 5) ---------------------------------------
  // Trzy na rodzinę: 1 słowa (fakt pochodny), 2 obraz (klocki, bez kropek), 3 pieniądze, oś albo kontrola. Każda w 1–2 krokach,
  // które Maja robi sama, i żadna nie podaje wyniku. Kolejność rozstrzyga pamięć po 1 i 3 dniach, a nie wybór dziecka.
  function rodzinaPomocy(d) {
    if (['d', 'h', 'p', 'o', 'c'].includes(d.typ)) return d.typ;
    if (d.typ === 'q') return 'q' + d.b;
    if (d.typ === 'w') return 'w' + d.a;
    if (d.typ !== 'm') return null;
    return 'x' + PIERWSZENSTWO.find(n => n === d.a || n === d.b);
  }
  function podpowiedzi(d, odwroc) {
    if (!['m', 'd', 'h', 'p', 'o', 'q', 'w', 'c'].includes(d.typ)) return [];
    const W = wynik(d), kl = klocki(d, odwroc);
    const h = (id, tekst, kroki, k) => ({ id, tekst, kroki, klocki: k || null });
    const raz = pytanie => [{ pytanie, odp: W }];
    const dwa = (p1, o1, p2) => [{ pytanie: p1, odp: o1 }, { pytanie: p2, odp: W }];
    const obraz = kl ? h('obraz', '', kl.kroki, kl) : null;
    let lista = [];
    // Pasek z równych części bez liczb (dział III): n na k części, jedna część to wynik.
    const pasekCzesci = (P, k, podpis) => { const p = { czesci: Array.from({ length: k }, () => ({ tekst: '?', wynik: P / k, waga: 1, pusty: true })), podpis, rownanie: `${P} : ${k}`, wynik: W, kroki: raz('Ile jest w jednej części?') }; return h('obraz', '', p.kroki, p); };
    const rowne = k => (k >= 5 ? 'równych' : 'równe');
    if (d.typ === 'o') {
      const x = d.a, j = x % 10, D = x - j, G = D + 10;
      lista = j ? [h('slowa', 'Najpierw dziesiątki, potem jedności.', dwa(`Ile to 180 − ${D}?`, 180 - D, `Odejmij jeszcze ${j}.`)), obraz,
        h('trzeci', `Licz w górę od ${x}: najpierw do ${G}, potem do 180.`, dwa(`Ile brakuje od ${x} do ${G}?`, G - x, `Od ${G} do 180 jest ${180 - G}. Ile razem?`))]
        : [h('slowa', `Licz dziesiątkami: 18 dziesiątek minus ${x / 10}.`, dwa(`Ile to 18 − ${x / 10}?`, 18 - x / 10, 'Dopisz 0. Ile wyszło?')),
          h('trzeci', `Masz 18 banknotów po 10 zł i wydajesz ${x / 10}.`, raz('Ile złotych zostaje?'))];
    } else if (d.typ === 'q') {
      const n = d.a, k = d.b;
      lista = [k === 4 ? h('slowa', 'Przez 4 to dwa razy połowa.', dwa(`Ile to połowa z ${n}?`, n / 2, `A połowa z ${n / 2}?`))
        : h('slowa', 'Przez 8 to trzy razy połowa.', dwa(`Ile to połowa z ${n}?`, n / 2, `Weź połowę z ${n / 2} jeszcze dwa razy.`)),
        pasekCzesci(n, k, `${n} na ${k} ${rowne(k)} części`),
        h('trzeci', `Pomyśl mnożeniem: ${k} × ? = ${n}.`, raz(`Ile razy ${k} daje ${n}?`))];
    } else if (d.typ === 'w') {
      const f = d.a, n = d.b, j = n % 10;
      const trzeci = f === 3 ? h('trzeci', `Podwój ${n} i dodaj jeszcze jedno ${n}.`, dwa(`Ile to 2 × ${n}?`, 2 * n, `Dodaj jeszcze ${n}.`))
        : h('trzeci', `Podwój ${n}, a wynik podwój jeszcze raz.`, dwa(`Ile to 2 × ${n}?`, 2 * n, `Podwój ${2 * n}.`));
      lista = j ? [h('slowa', `Rozbij ${n} na ${n - j} i ${j}: ${f} × ${n - j} i ${f} × ${j}, potem dodaj.`, dwa(`Ile to ${f} × ${n - j}?`, f * (n - j), `Dodaj ${f} × ${j}.`)), obraz, trzeci]
        : [h('slowa', `Policz ${f} × ${n / 10}, potem dopisz 0.`, dwa(`Ile to ${f} × ${n / 10}?`, f * n / 10, 'Dopisz 0. Ile wyszło?')), trzeci];
    } else if (d.typ === 'c') {
      const k = d.a, P = k + 1;
      const slowa = P === 2 ? h('slowa', 'Połowa ze 180: połowa ze 100 i połowa z 80.', dwa('Ile to połowa ze 100?', 50, 'Dodaj połowę z 80.'))
        : P === 4 ? h('slowa', 'Przez 4 to dwa razy połowa.', dwa('Ile to połowa ze 180?', 90, 'A połowa z 90?'))
          : P === 5 ? h('slowa', 'Przez 5 to przez 10 i podwojenie.', dwa('Ile to 180 : 10?', 18, 'Podwój 18.'))
            : h('slowa', `18 dziesiątek : ${P}, potem dopisz 0.`, dwa(`Ile to 18 : ${P}?`, 18 / P, 'Dopisz 0. Ile wyszło?'));
      lista = [slowa, pasekCzesci(180, P, `180 na ${P} ${rowne(P)} części`),
        h('trzeci', k === 1 ? 'Dwa równe kąty dają razem 180.' : `Mniejszy kąt to 1 część, większy ${k} części: razem ${P}.`, raz(`Ile razy ${P} daje 180?`))];
    } else if (d.typ === 'd') {
      const a = d.a, P = d.p, b = d.b;
      const pasek = { czesci: Array.from({ length: a }, () => ({ tekst: '?', wynik: b, waga: 1, pusty: true })), podpis: `${P} na ${a} równe części`, rownanie: `${P} : ${a}`, wynik: W, kroki: raz(`Ile jest w jednej części?`) };
      lista = [h('slowa', `Pomyśl mnożeniem: ${a} × ? = ${P}.`, raz(`Ile razy ${a} daje ${P}?`)), h('obraz', '', pasek.kroki, pasek),
        a === 4 ? h('trzeci', 'Przez 4 to dwa razy połowa.', dwa(`Ile to połowa z ${P}?`, P / 2, `A połowa z ${P / 2}?`))
          : b >= 6 ? h('trzeci', `Zdejmij paczkę 5 × ${a} = ${5 * a}.`, dwa(`Ile zostaje z ${P}?`, P - 5 * a, `Ile razy ${a} mieści się w ${P - 5 * a}? Dodaj to do 5.`))
            : h('trzeci', `Licz co ${a} aż do ${P}.`, raz(`Ile razy ${a} mieści się w ${P}?`))];
    } else if (d.typ === 'h') {
      const n = d.a, E = n < 20 ? 10 : n - (n % 20), R = n - E, j = n % 10;
      const slowa = R ? h('slowa', `Rozbij ${n} na ${E} i ${R}, weź połowę obu.`, dwa(`Ile to połowa z ${E}?`, E / 2, `Dodaj połowę z ${R}.`))
        : n === 10 ? h('slowa', 'Dwie takie same liczby dają razem 10.', raz('Ile to połowa z 10?'))
          : h('slowa', `Połowa z ${n / 10} dziesiątek, potem dopisz 0.`, raz(`Ile to połowa z ${n}?`));
      const A = j ? n - j : (n / 10) % 2 ? n - 10 : 0, B = n - A;
      const pien = A ? h('trzeci', `${n} zł to ${A} zł i ${B} zł. Każde podziel na dwa portfele.`, dwa(`Ile zł w portfelu z ${A} zł?`, A / 2, `Dodaj połowę z ${B} zł.`))
        : h('trzeci', `${n} zł po równo na dwie osoby.`, raz('Ile złotych dla każdej?'));
      lista = [slowa, obraz, pien];
    } else if (d.typ === 'p') {
      const k = d.a, j = k % 10;
      lista = j ? [h('slowa', `Podwój ${k - j} i ${j} osobno, potem dodaj.`, dwa(`Ile to 2 × ${k - j}?`, 2 * (k - j), `Dodaj 2 × ${j}.`)), obraz,
        h('trzeci', `${k} zł i jeszcze ${k} zł: ${k - j} zł + ${k - j} zł i ${j} zł + ${j} zł.`, dwa(`Ile to ${k - j} zł + ${k - j} zł?`, 2 * (k - j), `Dodaj ${j} zł + ${j} zł.`))]
        : [h('slowa', `Podwój ${k / 10} ${k === 10 ? 'dziesiątkę' : 'dziesiątki'}, potem dopisz 0.`, raz(`Ile to 2 × ${k}?`)), h('trzeci', `${k} zł i jeszcze ${k} zł.`, raz('Ile złotych razem?'))];
    } else {
      const [x, y] = odwroc ? [d.b, d.a] : [d.a, d.b];
      const f = PIERWSZENSTWO.find(n => n === x || n === y), k = f === x ? y : x;
      if (f === 2) lista = [h('slowa', 'Dodaj liczbę do samej siebie.', raz(`Ile to ${k} + ${k}?`)), obraz,
        k >= 6 ? h('trzeci', `${k} zł + ${k} zł: rozbij na 5 zł i ${k - 5} zł.`, dwa('Ile to 5 zł + 5 zł?', 10, `Dodaj ${k - 5} zł + ${k - 5} zł.`))
          : h('trzeci', `${k} zł i jeszcze ${k} zł.`, raz('Ile złotych razem?'))];
      else if (f === 5) lista = [h('slowa', 'Pomnóż przez 10 i weź połowę.', dwa(`Ile to 10 × ${k}?`, 10 * k, `A połowa z ${10 * k}?`)), obraz,
        k % 2 ? h('trzeci', `${k} ${k < 5 ? 'monety' : 'monet'} po 5 zł: ${k - 1} łącz w pary po 10 zł, jedna zostaje.`, dwa(`Ile to ${(k - 1) / 2} × 10 zł?`, 5 * (k - 1), 'Dodaj jeszcze 5 zł.'))
          : h('trzeci', `${k} ${k < 5 ? 'monety' : 'monet'} po 5 zł: łącz je w pary po 10 zł.`, dwa('Ile jest par po 10 zł?', k / 2, 'Ile to złotych?'))];
      else if (f === 9) lista = [h('slowa', `Pomnóż przez 10 i odejmij jedno ${k}.`, dwa(`Ile to 10 × ${k}?`, 10 * k, `Odejmij ${k}.`)), obraz,
        h('trzeci', `W wyniku dziesiątki to ${k} − 1, a obie cyfry dają razem 9.`, dwa(`Ile to ${k} − 1?`, k - 1, 'Dopisz cyfrę, która dopełnia do 9.'))];
      else if (f === 3) lista = [h('slowa', `Podwój ${k} i dodaj jeszcze jedno ${k}.`, dwa(`Ile to 2 × ${k}?`, 2 * k, `Dodaj jeszcze ${k}.`)), obraz,
        h('trzeci', `Od 2 × ${k} skocz o ${k} dalej.${W > 9 ? ' Suma cyfr wyniku to 3, 6 albo 9.' : ''}`, dwa(`Ile to 2 × ${k}?`, 2 * k, `Skocz o ${k}.`))];
      else if (f === 4) lista = [h('slowa', `Podwój ${k}, a wynik podwój jeszcze raz.`, dwa(`Ile to 2 × ${k}?`, 2 * k, `Podwój ${2 * k}.`)), obraz,
        h('trzeci', `4 razy ${k} zł to dwie pary po 2 × ${k} zł.`, dwa('Ile złotych w jednej parze?', 2 * k, 'A w dwóch parach?'))];
      else if (f === 6) lista = [h('slowa', `Policz 5 × ${k} i dodaj jeszcze jedno ${k}.`, dwa(`Ile to 5 × ${k}?`, 5 * k, `Dodaj jeszcze ${k}.`)), obraz,
        h('trzeci', `6 porcji po ${k} zł: 5 porcji i jeszcze jedna.`, dwa(`Ile to 5 porcji po ${k} zł?`, 5 * k, `Dodaj jeszcze ${k} zł.`))];
      else if (f === 7) lista = [h('slowa', `Rozbij 7 na 5 i 2: policz 5 × ${k} i 2 × ${k}, potem dodaj.`, dwa(`Ile to 5 × ${k}?`, 5 * k, `Dodaj 2 × ${k}.`)), obraz,
        k === 7 ? h('trzeci', 'Od 7 × 8 = 56 cofnij o 7.', raz('Ile to 56 − 7?')) : h('trzeci', `Od 10 × 7 = 70 cofnij o 2 × ${k === 8 ? 7 : k}.`, dwa(`Ile to 2 × 7?`, 14, 'Ile to 70 − 14?'))];
      else lista = [h('slowa', `Podwój wynik z × 4: najpierw 4 × ${k}.`, dwa(`Ile to 4 × ${k}?`, 4 * k, `Podwój ${4 * k}.`)), obraz,
        h('trzeci', `Od 10 × ${k} = ${10 * k} cofnij o 2 × ${k}.`, dwa(`Ile to 2 × ${k}?`, 2 * k, `Ile to ${10 * k} − ${2 * k}?`))];
    }
    return lista.filter(Boolean);
  }
  const kopiaPomocy = p => ({ rodziny: JSON.parse(JSON.stringify((p && p.rodziny) || {})), czeka: JSON.parse(JSON.stringify((p && p.czeka) || [])) });
  /** Podpowiedzi w kolejności dla tego działania: najpierw te, które pomagały na dłużej, bez wyłączonych przez „Nie lubię tej”. */
  function kolejnoscPomocy(pomoce, d, odwroc) {
    const lista = podpowiedzi(d, odwroc), r = ((pomoce && pomoce.rodziny) || {})[rodzinaPomocy(d)] || {};
    const wyl = r.wylaczone || [], wyn = r.wynik || {};
    const l = lista.filter(x => !wyl.includes(x.id));
    return (l.length ? l : lista).map((x, i) => ({ x, i })).sort((a, b) => (wyn[b.x.id] || 0) - (wyn[a.x.id] || 0) || a.i - b.i).map(a => a.x);
  }
  function wylaczPomoc(pomoce, d, sposob) {
    const p = kopiaPomocy(pomoce), r = p.rodziny[rodzinaPomocy(d)] = p.rodziny[rodzinaPomocy(d)] || {};
    r.wylaczone = Array.from(new Set((r.wylaczone || []).concat([sposob])));
    return p;
  }
  /** Maja doszła do wyniku z tą podpowiedzią: czekamy, czy po 1 i 3 dniach odpowie dobrze bez pomocy. */
  function pomocPomogla(pomoce, d, sposob, teraz) {
    const p = kopiaPomocy(pomoce);
    p.czeka = p.czeka.filter(c => c.id !== d.id).concat([{ id: d.id, rodzina: rodzinaPomocy(d), sposob, ts: poczatekDnia(teraz), d1: false, bledy: 0 }]).slice(-60);
    return p;
  }
  /** Odpowiedź bez podpowiedzi: po 1 dniu i po 3 dniach dobrze to punkt dla podpowiedzi, dwa błędy po 1 dniu to punkt mniej. */
  function pomocPoOdpowiedzi(pomoce, id, ok, teraz) {
    const p = kopiaPomocy(pomoce), dzis = poczatekDnia(teraz);
    const punkt = (c, n) => { const r = p.rodziny[c.rodzina] = p.rodziny[c.rodzina] || {}; r.wynik = r.wynik || {}; r.wynik[c.sposob] = (r.wynik[c.sposob] || 0) + n; };
    p.czeka = p.czeka.filter(c => {
      if (c.id !== id) return true;
      const dni = Math.round((dzis - c.ts) / DZIEN_MS);
      if (dni < 1) return true;
      if (ok) { if (!c.d1) { c.d1 = true; punkt(c, 1); } if (dni >= 3) { punkt(c, 1); return false; } return true; }
      c.bledy += 1; if (c.bledy >= 2) { punkt(c, -1); return false; } return true;
    });
    return p;
  }
  /** Pomylone w tej sesji, najwyżej 3, do napisania raz ręką na kartce (szwedzki powrót do papieru).
   * Bez reszty, bo tam wynik zależy od dzielnej. */
  function doKartki(s, ile = 3) {
    const ids = [];
    for (const o of s.odpowiedzi) {
      if (o.ok || ids.includes(o.id) || !/^[mdhpoqwc]:/.test(String(o.id))) continue;
      ids.push(o.id);
      if (ids.length >= ile) break;
    }
    return ids.map(id => { const d = dzialanie(id); return `${tresc(d)} = ${wynik(d)}`; });
  }

  // --- Czas ------------------------------------------------------------------------------

  function kluczDnia(ts) { const x = new Date(ts); return x.getFullYear() * 10000 + (x.getMonth() + 1) * 100 + x.getDate(); }
  function poczatekDnia(ts) { const x = new Date(ts); x.setHours(0, 0, 0, 0); return x.getTime(); }
  function dodajDni(ts, dni) { const x = new Date(poczatekDnia(ts)); x.setDate(x.getDate() + dni); return x.getTime(); }

  // --- Rekord jednego działania -------------------------------------------------------------

  function nowyRekord() { return { pudelko: 0, termin: 0, proby: 0, dobrze: 0, historia: [], awansDzien: 0 }; }

  /** Stan dla rodziców: niewidziane, nowe (jeszcze nie umie), wolne (umie, ale niepewnie albo wolno),
   *  pewne (dwa awanse w różne dni) i mistrz (najwyższe pudełko). */
  function status(r) {
    if (!r || r.proby === 0) return 'niewidziane';
    if (r.pudelko >= NAJWYZSZE) return 'mistrz';
    if (r.pudelko >= 2) return 'pewne';
    if (r.pudelko === 1 || r.historia.slice(-3).some(h => h.ok)) return 'wolne';
    return 'nowe';
  }

  /** Średni czas ostatnich (najwyżej 3) dobrych odpowiedzi, w ms; null, gdy nie ma. */
  function sredniCzas(r) {
    if (!r) return null;
    const dobre = r.historia.filter(h => h.ok).slice(-3);
    if (!dobre.length) return null;
    return Math.round(dobre.reduce((s, h) => s + h.ms, 0) / dobre.length);
  }

  /** Nowy rekord po odpowiedzi. Awans tylko za dobrze i szybko, najwyżej raz dziennie,
   *  więc „pewne” znaczy: umiała w co najmniej dwa różne dni. */
  function zapiszWynik(r0, { ok, ms, teraz }, ust = USTAWIENIA) {
    const r = JSON.parse(JSON.stringify(r0 || nowyRekord()));
    const dzien = kluczDnia(teraz);
    if (r.proby === 0) { r.pierwszaOk = !!ok; r.pierwszaTs = teraz; } // co umiała, zanim zaczęła ćwiczyć
    r.proby += 1;
    r.ostatnio = teraz; // wspólne postępy: z dwóch urządzeń wygrywa rekord z nowszą odpowiedzią
    if (ok) r.dobrze += 1;
    r.historia.push({ ok: !!ok, ms: Math.max(0, Math.round(ms)), dzien });
    if (r.historia.length > 8) r.historia = r.historia.slice(-8);
    if (!ok) {
      r.pudelko = 0;
      r.termin = poczatekDnia(teraz);
    } else if (ms <= ust.szybkoMs) {
      if (r.awansDzien !== dzien) { r.pudelko = Math.min(NAJWYZSZE, r.pudelko + 1); r.awansDzien = dzien; }
      r.termin = dodajDni(teraz, ODSTEPY_DNI[r.pudelko]);
    } else {
      if (r.pudelko === 0) r.pudelko = 1;
      r.termin = dodajDni(teraz, 1);
    }
    return r;
  }

  // --- Dobór pytań ---------------------------------------------------------------------------

  function tasuj(lista, losuj) {
    const t = lista.slice();
    for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(losuj() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; }
    return t;
  }

  /** Kolejka jednej sesji. Sprawdzian startowy, dopóki są działania niewidziane
   *  (najpierw całe mnożenie od łatwych, potem dzielenie); potem ćwiczenie z powtórkami. */
  /** Przed klasówką: w każdej sesji 5 połówek, 3 podwojenia i 6 mnożeń przez 3, 4 i 6. W każdej grupie najwyżej połowa
   *  to rzeczy niepewne (pomylone, potem niewidziane od łatwych), reszta to znane do powtórki, żeby trafień było dużo. */
  function dobierzKlasowke(stan, teraz, losuj) {
    const l = klasowka();
    return dobierzGrupy([['h', 5], ['p', 3], ['m', 6]].map(([typ, ile]) => [l.filter(d => d.typ === typ), ile]), stan, teraz, losuj);
  }
  /** Dział III, 14 pytań: od 180 jedno okrągłe na rozgrzewkę i 4 z jednościami (180 − 42), 4 połowy i dzielenia przez 4 i 8,
   *  3 podwojenia i mnożenia przez 3 i 4, 2 razy 180 na części. Okrągłych jest 15 ze 141, więc mają własną grupę. */
  const GRUPY_KATOW = [[d => d.typ === 'o' && d.a % 10 === 0, 1], [d => d.typ === 'o' && d.a % 10 !== 0, 4],
    [d => d.typ === 'h' || d.typ === 'q', 4], [d => d.typ === 'p' || d.typ === 'w', 3], [d => d.typ === 'c', 2]];
  function dobierzKaty(stan, teraz, losuj) {
    const l = katy();
    return dobierzGrupy(GRUPY_KATOW.map(([czy, ile]) => [l.filter(czy), ile]), stan, teraz, losuj);
  }
  function dobierzGrupy(grupy, stan, teraz, losuj) {
    const nowe = [], wsparcie = [];
    for (const [dzialania, ile] of grupy) {
      const lista = dzialania.map(d => ({ d, r: stan[d.id], trud: trudnosc(d) }));
      const losowo = x => x.trud + losuj() * 2;
      const pomylone = lista.filter(x => x.r && x.r.proby > 0 && x.r.pudelko === 0).sort((p, q) => losowo(p) - losowo(q));
      const niew = lista.filter(x => !x.r || x.r.proby === 0).map(x => ({ x, k: losowo(x) })).sort((p, q) => p.k - q.k).map(a => a.x);
      const znane = lista.filter(x => x.r && x.r.pudelko >= 1)
        .sort((p, q) => (p.r.termin <= teraz ? 0 : 1) - (q.r.termin <= teraz ? 0 : 1) || p.r.pudelko - q.r.pudelko || p.trud - q.trud);
      const niepewne = pomylone.slice(0, 2).concat(niew, pomylone.slice(2));
      const n = niepewne.slice(0, Math.ceil(ile / 2));
      const z = znane.slice(0, ile - n.length);
      // Mało znanych (pierwsza sesja): dopełniamy niepewnymi, od łatwych.
      nowe.push(...n, ...niepewne.slice(n.length, n.length + ile - n.length - z.length));
      wsparcie.push(...z);
    }
    return { faza: 'cwiczenie', kolejka: uloz(nowe, wsparcie, 'cwiczenie', losuj) };
  }

  /** Zestaw słabych działań (wzorem incremental rehearsal; liczby z raportu Gemini Deep Research z 28.11.2026): w zestawie najwyżej
   *  4 słabe mnożenia (widziane, pudełko 0 albo 1), czyli 3–5 nowych faktów na 10 minut, a w jednej 5-minutowej sesji 1–2 z nich
   *  wśród znanych (ok. 80–85% znanych). Działanie zostaje, aż będzie pewne (dobrze i szybko w dwa różne dni), potem wchodzi następne.
   *  Kolejność etapów z raportu: kotwice × 2 i × 5, kwadraty, × 9 (szybkie zwycięstwo), × 4 i × 8 podwajaniem, × 6, na końcu × 7. */
  const ETAPY = [d => d.a === 2 || d.b === 2, d => d.a === 5 || d.b === 5, d => d.a === d.b, d => d.a === 9 || d.b === 9,
    d => [4, 8].includes(d.a) || [4, 8].includes(d.b), d => d.a === 6 || d.b === 6, () => true];
  const etapNauki = d => ETAPY.findIndex(f => f(d));
  function zestawSlabych(stan, poprzedni = [], ile = 4) {
    const slabe = id => { const r = stan[id]; return !!(r && r.proby > 0 && r.pudelko <= 1); };
    const zostaja = (poprzedni || []).filter(id => /^m:/.test(id) && slabe(id)).slice(0, ile);
    const kandydaci = wszystkie().filter(d => d.typ === 'm' && slabe(d.id) && !zostaja.includes(d.id))
      .sort((p, q) => etapNauki(p) - etapNauki(q) || stan[p.id].pudelko - stan[q.id].pudelko || trudnosc(p) - trudnosc(q));
    return zostaja.concat(kandydaci.map(d => d.id)).slice(0, ile);
  }
  /** Które z zestawu ćwiczy ta sesja: po kolei (runda), najwyżej 2, i oba z tego samego etapu, żeby dwie mylące się nowe
   *  rodziny nie trafiły do jednej sesji (raport, Julkunen i in. 2026). */
  function aktywneZestawu(zestaw, runda = 0) {
    if (!zestaw.length) return [];
    const i = (2 * runda) % zestaw.length, pierwszy = zestaw[i], e = etapNauki(dzialanie(pierwszy));
    for (let k = 1; k < zestaw.length; k++) { const id = zestaw[(i + k) % zestaw.length]; if (etapNauki(dzialanie(id)) === e) return [pierwszy, id]; }
    return [pierwszy];
  }
  /** Mnożenie z zestawu razem z dzieleniami tego samego faktu (32 : 4 i 32 : 8). */
  function powiazane(zestaw) {
    const s = new Set();
    for (const id of zestaw) { const d = dzialanie(id); s.add(id); s.add(`d:${d.a * d.b}:${d.a}`); s.add(`d:${d.a * d.b}:${d.b}`); }
    return s;
  }
  /** Sesja z zestawem: 2 znane na rozgrzewkę, potem 3 rundy po aktywnych (a × b, odwrócone, dzielenie), po każdym słabym 3, 4, potem
   *  5 znanych, więc odstęp między powtórkami tego samego faktu rośnie; na koniec nowe pojedynczo i 2 najłatwiejsze znane. */
  function ulozZestaw(stan, teraz, losuj, aktywne, dodatki, zajete) {
    zajete = new Set(zajete); for (const x of dodatki) zajete.add(x.d.id);
    const lista = wszystkie().filter(d => !zajete.has(d.id)).map(d => ({ d, r: stan[d.id], trud: trudnosc(d) }));
    const pewne = lista.filter(x => x.r && x.r.proby > 0 && x.r.pudelko >= 2);
    const doPowt = pewne.filter(x => x.r.termin <= teraz).sort((p, q) => p.r.pudelko - q.r.pudelko || p.r.termin - q.r.termin);
    let pula = doPowt.concat(tasuj(pewne.filter(x => !doPowt.includes(x)), losuj));
    // Mało pewnych: dokładamy umiane choć raz, a potem najłatwiejsze, żeby było czym przekładać słabe.
    if (pula.length < 8) pula = pula.concat(lista.filter(x => !pula.includes(x) && x.r && x.r.historia.some(h => h.ok)).sort((p, q) => q.r.pudelko - p.r.pudelko || p.trud - q.trud));
    if (pula.length < 8) pula = pula.concat(lista.filter(x => !pula.includes(x)).sort((p, q) => p.trud - q.trud).slice(0, 8 - pula.length));
    const latwosc = x => (x.r ? x.r.pudelko * 100 : 0) - x.trud;
    const koniec = pula.slice().sort((a, b) => latwosc(b) - latwosc(a)).slice(0, 2);
    const przekladka = pula.filter(x => !koniec.includes(x)), zrodlo = przekladka.length ? przekladka : pula;
    let k = 0;
    const znany = () => wpis(zrodlo[k++ % zrodlo.length], losuj, false);
    const out = [znany(), znany()];
    const orient = new Map(aktywne.map(id => { const d = dzialanie(id); return [id, d.a !== d.b && losuj() < 0.5]; }));
    const PRZERWY = [3, 4, 5];
    for (let runda = 0; runda < 3; runda++) for (const id of aktywne) {
      const d = dzialanie(id);
      const w = runda === 2 ? { id: `d:${d.a * d.b}:${d.a}`, odwroc: false } : { id, odwroc: d.a !== d.b && (runda === 1 ? !orient.get(id) : orient.get(id)) };
      out.push({ ...w, nowe: false, powtorka: false, zestaw: true });
      for (let i = 0; i < PRZERWY[runda]; i++) out.push(znany());
    }
    for (const x of dodatki) { out.push(wpis(x, losuj, true)); out.push(znany()); }
    koniec.sort((a, b) => latwosc(a) - latwosc(b)).forEach((x, i, t) => { const w = wpis(x, losuj, false); w.latwy = true; if (i === t.length - 1) w.koniec = true; out.push(w); });
    return out;
  }

  /** Sposób w jednym kroku do kartki „Zakryj, napisz, sprawdź”: „5 × 8 = 40, potem + 8”, przy × 9 z kontrolą sumy cyfr. */
  function sposobKrotko(d, odwroc) {
    if (d.typ === 'd') return `bo ${d.a} × ${d.b} = ${d.p}`;
    const k = klocki(d, odwroc); if (!k) return '';
    const c = k.czesci[0];
    if (c.tekst === String(c.wynik)) return k.rownanie;
    const reszta = k.rownanie.includes(':') ? 'połowa' : k.rownanie.replace(/^\d+\s*/, '');
    const W = k.wynik, dziewiec = (d.a === 9 || d.b === 9) && W >= 18 ? ` (${Math.floor(W / 10)} + ${W % 10} = 9)` : '';
    return `${c.tekst} = ${c.wynik}, potem ${reszta}${dziewiec}`;
  }
  /** Kartka do wydruku (28.11.2026): strona 1 „Zakryj, napisz, sprawdź” (Cover-Copy-Compare, raport: najlepiej przenosi z ekranu
   *  na papier) z zestawu słabych, każdy fakt w 4 postaciach, 12–16 wierszy; strona 2 „Teraz bez podglądu”, 16 działań: 3 łatwe,
   *  te same słabe w innej postaci rozłożone między znanymi. Zwraca { wzory: [{ id, tresc, wynik, sposob }], zadania: [{ id, tresc, wynik, slabe }] }. */
  function kartka(stan, zestaw = [], losuj = Math.random) {
    const poz = (d, odwroc, sl) => ({ id: d.id, tresc: tresc(d, odwroc), wynik: wynik(d), slabe: !!sl, sposob: sposobKrotko(d, odwroc) });
    const formy = id => { const d = dzialanie(id), p = d.a * d.b;
      return d.a === d.b ? [poz(d, false, 1), poz(dzialanie(`d:${p}:${d.a}`), false, 1)]
        : [poz(d, false, 1), poz(dzialanie(`d:${p}:${d.a}`), false, 1), poz(d, true, 1), poz(dzialanie(`d:${p}:${d.b}`), false, 1)]; };
    const z = (zestaw || []).filter(id => /^m:/.test(id)).slice(0, 4);
    const rec = d => stan[d.id];
    const zapas = wszystkie().filter(d => d.typ === 'm' && !z.includes(d.id)).sort((p, q) => {
      const s = x => (rec(x) && rec(x).proby > 0 ? (rec(x).pudelko <= 1 ? 0 : 2) : 1);
      return s(p) - s(q) || etapNauki(p) - etapNauki(q) || trudnosc(q) - trudnosc(p);
    }).map(d => d.id);
    const fakty = z.slice();
    const ileForm = id => Math.min(formy(id).length, z.includes(id) ? 4 : 2);
    while (fakty.reduce((n, id) => n + ileForm(id), 0) < 12 && zapas.length) fakty.push(zapas.shift());
    const wzory = []; for (const id of fakty) wzory.push(...formy(id).slice(0, ileForm(id)));
    const wzoryKartki = wzory.slice(0, 16);
    // Strona 2: z każdego faktu postać, której nie było pierwsza na stronie 1 (odwrócona i drugie dzielenie), najwyżej 8.
    const slabe = []; for (const id of fakty) { const f = formy(id); slabe.push(f[f.length > 2 ? 2 : 0], f[f.length > 2 ? 3 : 1]); }
    const sl = slabe.slice(0, 8), zaj = powiazane(fakty);
    const lista = wszystkie().filter(d => !zaj.has(d.id)).map(d => ({ d, r: stan[d.id], trud: trudnosc(d) }));
    const zna = x => !!(x.r && x.r.proby > 0 && (x.r.pudelko >= 1 || x.r.historia.some(h => h.ok)));
    const latwe = lista.filter(x => x.d.typ === 'm').sort((p, q) => Number(zna(q)) - Number(zna(p)) || p.trud - q.trud).slice(0, 3);
    const reszta = lista.filter(x => !latwe.includes(x));
    const wyp = tasuj(reszta.filter(zna), losuj).concat(reszta.filter(x => !zna(x)).sort((p, q) => p.trud - q.trud))
      .slice(0, Math.max(0, 16 - latwe.length - sl.length)).map(x => poz(x.d, x.d.typ === 'm' && x.d.a !== x.d.b && losuj() < 0.5, 0));
    const zadania = latwe.map(x => poz(x.d, false, 0)), n = sl.length + wyp.length;
    for (let i = 0, w = 0, k = 0; i < n; i++) {
      const s = w < sl.length && (k >= wyp.length || (w + 0.5) * n / sl.length <= i + 1);
      zadania.push(s ? sl[w++] : wyp[k++]);
    }
    return { wzory: wzoryKartki, zadania };
  }
  /** Odsetek dobrych odpowiedzi na ekranie (8 ostatnich prób każdego działania); null, gdy ich jeszcze nie było. */
  function trafieniaEkranu(stan, ids) {
    let ok = 0, n = 0;
    for (const id of new Set(ids)) for (const h of ((stan[id] && stan[id].historia) || [])) { n += 1; if (h.ok) ok += 1; }
    return n ? ok / n : null;
  }
  function dobierz(stan, teraz, ust = USTAWIENIA, losuj = Math.random, rodzaj = 'tabliczka') {
    if (rodzaj === 'klasowka') return dobierzKlasowke(stan, teraz, losuj);
    if (rodzaj === 'katy') return dobierzKaty(stan, teraz, losuj);
    const rek = id => stan[id];
    const lista = pula(rodzaj).map(d => ({ d, r: rek(d.id), trud: trudnosc(d) }));
    const niewidziane = lista.filter(x => !x.r || x.r.proby === 0);
    const widziane = lista.filter(x => x.r && x.r.proby > 0);
    const uczone = widziane.filter(x => x.r.pudelko === 0)
      .sort((p, q) => p.r.termin - q.r.termin || p.trud - q.trud);
    const znane = widziane.filter(x => x.r.pudelko >= 1);
    const doPowtorki = znane.filter(x => x.r.termin <= teraz)
      .sort((p, q) => p.r.pudelko - q.r.pudelko || p.r.termin - q.r.termin);
    const latwe = znane.slice().sort((p, q) => q.r.pudelko - p.r.pudelko || p.trud - q.trud);
    const traf = trafieniaOstatnio(stan, teraz, rodzaj);

    // p = jak często umiała działanie za pierwszym razem, z 8 ostatnich pierwszych prób
    // (sprawdzian idzie od łatwych do trudnych, więc stare próby zawyżałyby wynik). Na start 0,8.
    const pierwsze = widziane.filter(x => typeof x.r.pierwszaOk === 'boolean')
      .sort((a, b) => (b.r.pierwszaTs || 0) - (a.r.pierwszaTs || 0)).slice(0, 8);
    const p = (pierwsze.filter(x => x.r.pierwszaOk).length + 4) / (pierwsze.length + 5);
    const mnozenie = niewidziane.filter(x => x.d.typ === 'm');
    const niewidzianeKolejno = (mnozenie.length ? mnozenie : niewidziane)
      .map(x => ({ x, k: x.trud + losuj() * 3 })).sort((a, b) => a.k - b.k).map(a => a.x);

    // Zestaw słabych (podaje go app.js w ust.zestaw): sesja ćwiczy go powtórkami z rosnącym odstępem, a niewidziane dochodzą
    // pojedynczo (2 przy dobrych wynikach, 1 przy bardzo dobrych ostatnich dniach), do tego najwyżej 1 pomylone dzielenie spoza zestawu.
    const zestaw = rodzaj === 'tabliczka' && Array.isArray(ust.zestaw)
      ? ust.zestaw.filter(id => /^m:/.test(id) && stan[id] && stan[id].proby > 0 && stan[id].pudelko <= 1).slice(0, 4) : [];
    if (zestaw.length) {
      const zaj = powiazane(zestaw);
      const ileNiew = !niewidziane.length ? 0 : p >= 0.6 && (traf === null || traf >= 0.7) ? 2 : traf === null || traf >= 0.88 ? 1 : 0;
      const dodatki = niewidzianeKolejno.slice(0, ileNiew).concat(uczone.filter(x => x.d.typ === 'd' && !zaj.has(x.d.id)).slice(0, 1));
      return { faza: 'cwiczenie', kolejka: ulozZestaw(stan, teraz, losuj, aktywneZestawu(zestaw, ust.runda || 0), dodatki, zaj) };
    }
    // Szybki sprawdzian, dopóki pierwsze próby idą dobrze. Gdy idą słabo, lepiej ćwiczyć to,
    // co już wiadomo, i dokładać po 1–2 niewidziane działania na sesję.
    const szybkiSprawdzian = niewidziane.length > 0 && p >= 0.6 && (traf === null || traf >= 0.7);
    const faza = szybkiSprawdzian ? 'sprawdzian' : 'cwiczenie';
    let nowe, wsparcie;
    if (szybkiSprawdzian) {
      // Tyle niewidzianych naraz, żeby wyszły najwyżej około 2 pomyłki na sesję.
      const ile = p >= 0.75 ? ust.maxNowychSprawdzian
        : Math.max(3, Math.min(ust.maxNowychSprawdzian, Math.round(ust.bledowNaSesje / (1 - p))));
      const sprawdzane = niewidzianeKolejno.slice(0, ile);
      const doNauki = uczone.slice(0, 2);
      nowe = sprawdzane.concat(doNauki);
      // Znane działania do tylu, żeby spodziewane trafienia w sesji wyszły około 80%.
      const potrzeba = Math.ceil((sprawdzane.length * Math.max(0, 0.8 - p) + doNauki.length * 0.4) / 0.15);
      const ileWsparcia = Math.min(ust.pytanWSesji - nowe.length, Math.max(ust.maxWsparciaSprawdzian, potrzeba));
      const wsp = doPowtorki.concat(latwe.filter(x => !doPowtorki.includes(x)));
      wsparcie = wsp.slice(0, Math.max(0, ileWsparcia));
    } else {
      // Ostatnie dni szły słabiej: mniej nowych naraz.
      const maxNowych = traf === null || traf >= 0.88 ? ust.maxNowych : traf >= 0.8 ? 2 : 1;
      // Nauka ma pierwszeństwo przed sprawdzaniem: niewidziane dochodzą tylko wtedy,
      // gdy ostatnio szło dobrze albo nie ma już czego się uczyć.
      let niewidzianych = 0;
      if (niewidziane.length) niewidzianych = traf === null || traf >= 0.88 ? 2 : traf >= 0.75 || !uczone.length ? 1 : 0;
      const ileUczonych = uczone.length ? Math.max(1, maxNowych - niewidzianych) : 0;
      nowe = uczone.slice(0, ileUczonych).concat(niewidzianeKolejno.slice(0, niewidzianych));
      wsparcie = doPowtorki.slice(0, ust.pytanWSesji - nowe.length);
      // Mało do powtórki: sesja jest krótsza, a nie wypchana łatwymi pytaniami.
      // Dokładamy łatwe tylko do minimum, żeby było z czego zrobić sesję.
      for (const x of latwe) {
        if (nowe.length + wsparcie.length >= ust.minPytan) break;
        if (!wsparcie.includes(x)) wsparcie.push(x);
      }
      // Nowe najwyżej co piąte pytanie, żeby trafień było około 9 na 10.
      // Niewidziane są na końcu listy nowych, więc przy cięciu odpadają najpierw.
      const limit = Math.max(1, Math.floor((nowe.length + wsparcie.length) / 5));
      if (nowe.length > limit) {
        const niew = nowe.filter(x => !x.r || x.r.proby === 0);
        const ucz = nowe.filter(x => x.r && x.r.proby > 0);
        nowe = ucz.slice(0, Math.max(0, limit - Math.min(1, niew.length))).concat(niew.slice(0, Math.min(1, niew.length)));
      }
    }
    return { faza, kolejka: uloz(nowe, wsparcie, faza, losuj) };
  }

  /** Odsetek dobrych odpowiedzi z ostatnich 3 dni (bez dzisiejszych); null, gdy było ich mniej niż 10. */
  function trafieniaOstatnio(stan, teraz, rodzaj = 'tabliczka') {
    const dzis = kluczDnia(teraz), od = kluczDnia(dodajDni(teraz, -3));
    let ok = 0, wszystkich = 0;
    for (const id in stan) if (zPuli(id, rodzaj)) for (const h of (stan[id].historia || [])) {
      if (h.dzien >= od && h.dzien < dzis) { wszystkich += 1; if (h.ok) ok += 1; }
    }
    return wszystkich >= 10 ? ok / wszystkich : null;
  }

  function losujReszte(d, losuj) { return 1 + Math.floor(losuj() * (d.a - 1)); }

  function wpis(x, losuj, nowe) {
    const odwroc = x.d.typ === 'm' && x.d.a !== x.d.b && losuj() < 0.5;
    const w = { id: x.d.id, odwroc, nowe: !!nowe, powtorka: false };
    if (x.d.typ === 'r') w.reszta = losujReszte(x.d, losuj);
    return w;
  }

  /** Ile łatwych pytań na koniec stoi w kolejce od miejsca od. */
  function latweNaKoncu(s, od) { let k = 0; for (let i = s.kolejka.length - 1; i >= od && s.kolejka[i].latwy; i--) k++; return k; }

  /** Najpierw coś znanego na rozgrzewkę, potem nowe przekładane znanymi, a na koniec
   *  najłatwiejsze znane, żeby sesja kończyła się sukcesem. */
  function uloz(nowe, wsparcie, faza, losuj) {
    // Trudność rośnie (Jacek, 28.11.2026, przez „Matma Mai”): dwa znane na rozgrzewkę, w środku nowe i słabe od łatwiejszych
    // do trudniejszych, przełożone znanymi po równo, a na koniec 2–3 najłatwiejsze znane, żeby sesja kończyła się sukcesem.
    const n = faza === 'sprawdzian' ? nowe.slice() : nowe.map(x => ({ x, k: x.trud + losuj() * 2 })).sort((a, b) => a.k - b.k).map(a => a.x);
    const s = tasuj(wsparcie, losuj);
    const ileNaKoniec = s.length >= 6 ? 3 : s.length >= 3 ? 2 : s.length;
    const latwosc = x => x.r.pudelko * 100 - x.trud;
    const koniec = s.slice().sort((a, b) => latwosc(b) - latwosc(a)).slice(0, ileNaKoniec).reverse();
    const reszta = s.filter(x => !koniec.includes(x));
    const out = [];
    for (let k = 0; k < 2 && reszta.length && n.length; k++) out.push(wpis(reszta.shift(), losuj, false));
    const naNowe = n.length ? reszta.length / n.length : 0;
    let polozone = 0;
    n.forEach((x, i) => {
      out.push(wpis(x, losuj, true));
      const do_ = Math.round((i + 1) * naNowe);
      while (polozone < do_ && reszta.length) { out.push(wpis(reszta.shift(), losuj, false)); polozone++; }
    });
    while (reszta.length) out.push(wpis(reszta.shift(), losuj, false));
    koniec.forEach((x, i) => { const w = wpis(x, losuj, false); w.latwy = true; if (i === koniec.length - 1) w.koniec = true; out.push(w); });
    return out;
  }

  // --- Sesja ---------------------------------------------------------------------------------

  function nowaSesja(stan, teraz, ust = USTAWIENIA, losuj = Math.random, rodzaj = 'tabliczka') {
    const { faza, kolejka } = dobierz(stan, teraz, ust, losuj, rodzaj);
    return { id: `s${teraz}`, rodzaj, faza, kolejka, i: 0, start: teraz, odpowiedzi: [], ponowione: [], pominieteNowe: 0, ostatniaPrzerwa: -10 };
  }

  function biezace(s) { return s.kolejka[s.i] || null; }
  function maLatwyKoniec(s) { const o = s.kolejka[s.kolejka.length - 1]; return !!(o && o.koniec); }

  /** Zapisuje odpowiedź na bieżące pytanie. Zwraca nowy stan działań, sygnał („ucieczka”) i koniec. */
  function odpowiedz(s, stan, { ok, ms, nieWiem = false, teraz }, ust = USTAWIENIA) {
    const w = biezace(s);
    if (!w) throw new Error('Sesja jest już skończona.');
    const nowyStan = Object.assign({}, stan);
    nowyStan[w.id] = zapiszWynik(stan[w.id], { ok: !!ok && !nieWiem, ms, teraz }, ust);
    s.odpowiedzi.push({ id: w.id, ok: !!ok && !nieWiem, ms: Math.round(ms), nieWiem: !!nieWiem, ts: teraz, powtorka: !!w.powtorka });

    // Pomyłka wraca za kilka pytań, raz, w drugiej kolejności czynników.
    // Sesja nie rośnie ponad pytanWSesji + 3 przez same powtórki.
    if (!(ok && !nieWiem) && !w.powtorka && !s.ponowione.includes(w.id) && s.kolejka.length < ust.pytanWSesji + 3) {
      s.ponowione.push(w.id);
      const gdzie = Math.max(s.i + 1, Math.min(s.i + 4, s.kolejka.length - latweNaKoncu(s, s.i + 1)));
      const ponow = { id: w.id, odwroc: !w.odwroc, nowe: false, powtorka: true };
      if (w.reszta) ponow.reszta = w.reszta;
      s.kolejka.splice(gdzie, 0, ponow);
    }

    // Za mało trafień ostatnio: w tej sesji już bez nowych działań.
    const ostatnie = s.odpowiedzi.slice(-6);
    // W sprawdzianie liczbę nowych dobiera już dobór pytań, więc hamulec włącza się dopiero przy połowie pomyłek.
    const prog = s.faza === 'sprawdzian' ? 0.5 : ust.progTrafien;
    if (ostatnie.length >= 5 && ostatnie.filter(o => o.ok).length / ostatnie.length < prog) {
      for (let k = s.kolejka.length - 1; k > s.i; k--) {
        if (s.kolejka[k].nowe && !s.kolejka[k].powtorka) { s.kolejka.splice(k, 1); s.pominieteNowe += 1; }
      }
    }

    // Dwie szybkie złe odpowiedzi pod rząd: proponujemy przerwę (nie częściej niż co 3 pytania).
    const dwie = s.odpowiedzi.slice(-2);
    let sygnal = null;
    if (dwie.length === 2 && dwie.every(o => !o.ok && !o.nieWiem && o.ms < ust.ucieczkaMs) && s.odpowiedzi.length - s.ostatniaPrzerwa >= 3) {
      sygnal = 'ucieczka';
      s.ostatniaPrzerwa = s.odpowiedzi.length;
    }

    s.i += 1;
    if (teraz - s.start >= ust.sesjaMaxMs && s.i < s.kolejka.length) {
      const kon = maLatwyKoniec(s) ? s.kolejka[s.kolejka.length - 1] : null;
      s.kolejka = s.kolejka.slice(0, s.i).concat(kon ? [kon] : []);
    }
    return { stan: nowyStan, sygnal, koniec: s.i >= s.kolejka.length };
  }

  /** Po przerwie: zamiast reszty sesji n najłatwiejszych znanych działań. */
  function dolozLatwe(s, stan, n = 3, losuj = Math.random) {
    const lista = pula(s.rodzaj).map(d => ({ d, r: stan[d.id], trud: trudnosc(d) }));
    const znane = lista.filter(x => x.r && x.r.proby > 0 && x.r.historia.some(h => h.ok))
      .sort((p, q) => q.r.pudelko - p.r.pudelko || p.trud - q.trud);
    const wybrane = (znane.length >= n ? znane : znane.concat(lista.filter(x => !znane.includes(x)).sort((p, q) => p.trud - q.trud))).slice(0, n);
    s.kolejka = s.kolejka.slice(0, s.i).concat(wybrane.map(x => {
      const w = { id: x.d.id, odwroc: false, nowe: false, powtorka: false };
      if (x.d.typ === 'r') w.reszta = losujReszte(x.d, losuj);
      return w;
    }));
  }

  /** Pochwała z konkretem. Bez liczenia pomyłek. */
  function podsumowanie(s, przed, po) {
    const dobrze = s.odpowiedzi.filter(o => o.ok).length;
    let seria = 0, biezaca = 0;
    for (const o of s.odpowiedzi) { biezaca = o.ok ? biezaca + 1 : 0; seria = Math.max(seria, biezaca); }
    const awanse = [];
    for (const o of s.odpowiedzi) {
      if (awanse.includes(o.id)) continue;
      const a = (przed[o.id] && przed[o.id].pudelko) || 0;
      if (a < 2 && po[o.id] && po[o.id].pudelko >= 2) awanse.push(o.id);
    }
    const lista = pula(s.rodzaj);
    const widziane = lista.filter(d => po[d.id] && po[d.id].proby > 0).length;
    const zdania = [];
    if (awanse.length === 1) zdania.push(`Działanie ${nazwa(dzialanie(awanse[0]))} masz już pewne.`);
    else if (awanse.length > 1) {
      const nazwy = awanse.slice(0, 3).map(id => nazwa(dzialanie(id)));
      const reszta = awanse.length - nazwy.length;
      zdania.push(`Masz już pewne: ${nazwy.slice(0, -1).join(', ')}${nazwy.length > 1 ? ' i ' : ''}${nazwy[nazwy.length - 1]}${reszta > 0 ? ` i jeszcze ${reszta}` : ''}.`);
    }
    if (seria >= 3) zdania.push(`Najdłuższa seria: ${seria} dobrze z rzędu.`);
    const CZEGO = { reszta: 'rodzin dzielenia z resztą', mnozenie: 'mnożeń', dzielenie: 'dzieleń', polowa: 'połówek' };
    if (s.faza === 'sprawdzian') zdania.push(CZEGO[s.rodzaj] ? `Sprawdzone już ${widziane} z ${lista.length} ${CZEGO[s.rodzaj]}.` : `Sprawdzone już ${widziane} ze 100 działań.`);
    if (s.rodzaj === 'klasowka' || s.rodzaj === 'katy') zdania.push(`Przed klasówką przećwiczone już ${widziane} z ${lista.length} działań.`);
    if (!zdania.length) zdania.push(dobrze > 0 ? `Dobrze: ${dobrze}. Każde ćwiczenie się liczy.` : 'Dziś było trudno. Jutro pójdzie łatwiej, bo już to widziałaś.');
    return { pytan: s.odpowiedzi.length, dobrze, seria, awanse, widziane, zdania };
  }

  // --- Słoik -----------------------------------------------------------------------------------

  /** Punkty za regularność, nie za wynik: za skończoną sesję, najwyżej kilka razy dziennie. */
  function punktyZaSesje(sloik, s, teraz, ust) {
    const pelna = s.i >= s.kolejka.length;
    if (s.odpowiedzi.length === 0 || (!pelna && s.odpowiedzi.length < USTAWIENIA.minPytan)) return { punkty: 0, powod: 'krotka' };
    const dzien = kluczDnia(teraz);
    const dzis = sloik.historia.filter(h => h.powod === 'sesja' && kluczDnia(h.ts) === dzien).length;
    if (dzis >= ust.sesjiDziennie) return { punkty: 0, powod: 'limit' };
    // Punkt mniej za pomyłkę (28.11.2026, Jacek: „co ty się tak boisz zabrać 1 czy 2 punkty symbolicznie”): od pomyłki nr
    // pomylekBezKary + 1 każda zła pierwsza odpowiedź zabiera 1 punkt z tej sesji, ale sesja daje najmniej 5. „Nie wiem” nic
    // nie kosztuje. Słupek bez kary (pomyłka w kroku to nauka). Zebranych punktów nigdy nie odejmujemy.
    // bezKary: odpowiedź po „Pomóż mi”, które świeciło przy znanym kłopocie (29.11.2026: pomoc z podświetlenia nic nie kosztuje).
    const pomylek = s.odpowiedzi.filter(o => !o.ok && !o.nieWiem && !o.bezKary).length;
    const bez = Number.isFinite(ust.pomylekBezKary) ? ust.pomylekBezKary : 2;
    if (ust.punktZaPomylke === false || !s.rodzaj || s.rodzaj === 'slupek' || pomylek <= bez) return { punkty: ust.punktyZaSesje, powod: 'sesja', kara: 0, pomylek };
    // Najmniej połowa (w górę): 5 z 10 punktów, od 29.11.2026 7 z 13 Robuxów.
    const punkty = Math.max(Math.ceil(ust.punktyZaSesje / 2), ust.punktyZaSesje - (pomylek - bez));
    return { punkty, powod: 'sesja', kara: ust.punktyZaSesje - punkty, pomylek };
  }

  /** Premie za postęp, a nie za bezbłędność (28.11.2026, Jacek przez „Matma Mai”): premiaPewne za każde kolejne 5 działań
   *  w stanie „pewne” ponad najlepszy dotąd wynik (progPewnych) i premiaDni za każde 5 dni ćwiczenia z rzędu.
   *  Pierwsze wywołanie tylko zapamiętuje, ile pewnych już jest, bez zaległych premii. Nie zmienia stanu. */
  function premie(stan, teraz, ust) {
    const sl = stan.sloik || {}, lista = [];
    const pewne = Object.values(stan.dzialania || {}).filter(r => r && r.pudelko >= 2).length;
    let prog = typeof sl.progPewnych === 'number' ? sl.progPewnych : pewne - (pewne % 5);
    while (pewne >= prog + 5) {
      prog += 5;
      if (ust.premiaPewne > 0) lista.push({ punkty: ust.premiaPewne, opis: `${prog} pewnych działań`, zdanie: 'kolejne 5 działań masz już pewne.' });
    }
    const dzis = kluczDnia(teraz), dni = new Set((stan.sesje || []).map(x => kluczDnia(x.koniec)));
    let seria = 0;
    for (let d = teraz; seria < 400 && dni.has(kluczDnia(d)); d = dodajDni(d, -1)) seria += 1;
    let seriaDzien = sl.seriaDzien || 0;
    if (seria >= 5 && seria % 5 === 0 && seriaDzien !== dzis && ust.premiaDni > 0) {
      seriaDzien = dzis;
      lista.push({ punkty: ust.premiaDni, opis: `${seria} dni z rzędu`, zdanie: `ćwiczysz ${seria} dni z rzędu.` });
    }
    return { lista, prog, seriaDzien };
  }

  /** Gdy dzielenie z resztą jest otwarte, zwykła sesja dostaje ile takich działań (Jacek, 28.11.2026: „przechodzić do dzielenia
   *  z automatu”), rozłożonych w środku, przed łatwymi na koniec. Zwraca, ile dołożono. */
  function dolozReszte(s, stan, teraz, ile = 2, losuj = Math.random) {
    const r = dobierz(stan, teraz, USTAWIENIA, losuj, 'reszta').kolejka.filter(w => !w.latwy && !w.koniec);
    const wybrane = r.filter(w => w.nowe).concat(r.filter(w => !w.nowe)).slice(0, ile);
    const srodek = s.kolejka.length - latweNaKoncu(s, 0);
    wybrane.forEach((w, i) => s.kolejka.splice(Math.max(1, Math.round(srodek * (i + 1) / (wybrane.length + 1)) + i), 0, w));
    return wybrane.length;
  }

  /** Próg zgadywania (28.11.2026): zła odpowiedź szybsza niż 10. percentyl czasu dobrych odpowiedzi dziecka (mnożenie, dzielenie,
   *  połowa, podwojenie, bez podpowiedzi), najmniej 1,2 s i najwyżej 3 s. Przy mniej niż 20 dobrych odpowiedziach 1,5 s. */
  function progZgadywania(odpowiedzi) {
    const t = (odpowiedzi || []).filter(o => o.ok && !o.nieWiem && !o.podpowiedz && /^[mdhpoqwc]:/.test(String(o.id)) && o.ms > 0).map(o => o.ms).sort((a, b) => a - b);
    if (t.length < 20) return { ms: 1500, dobrych: t.length, zDanych: false };
    return { ms: Math.min(3000, Math.max(1200, t[Math.floor(0.1 * (t.length - 1))])), dobrych: t.length, zDanych: true };
  }

  function sesjeZPunktamiDzis(sloik, teraz) {
    const dzien = kluczDnia(teraz);
    return sloik.historia.filter(h => h.powod === 'sesja' && kluczDnia(h.ts) === dzien).length;
  }

  // --- Liczby dla ekranów -------------------------------------------------------------------

  function liczby(stan, teraz, rodzaj = 'tabliczka') {
    const lista = pula(rodzaj);
    const st = { niewidziane: 0, nowe: 0, wolne: 0, pewne: 0, mistrz: 0 };
    let doPowtorki = 0;
    for (const d of lista) {
      const r = stan[d.id];
      st[status(r)] += 1;
      if (r && r.proby > 0 && r.termin <= teraz) doPowtorki += 1;
    }
    return { ...st, wszystkich: lista.length, widziane: lista.length - st.niewidziane, doPowtorki };
  }

  // --- Moduły: co jest włączone ---------------------------------------------------------------

  /** Dzielenie z resztą otwiera się samo, gdy 48 z 64 dzieleń z tabliczki jest pewnych;
   *  słupek, gdy połowa rodzin z resztą jest pewna. Rodzice mogą włączyć albo wyłączyć ręcznie. */
  function odblokowane(stan, ustawienia = {}) {
    const m = ustawienia.moduly || {};
    const pewne = id => stan[id] && stan[id].pudelko >= 2;
    const pewneDzielenia = wszystkie().filter(d => d.typ === 'd' && pewne(d.id)).length;
    const pewneReszty = reszty().filter(d => pewne(d.id)).length;
    const auto = { reszta: pewneDzielenia >= 48, slupek: pewneReszty >= 36 };
    const wybor = k => (m[k] === 'tak' ? true : m[k] === 'nie' ? false : auto[k]);
    return { reszta: wybor('reszta'), slupek: wybor('slupek'), auto, pewneDzielenia, pewneReszty };
  }

  // --- Dzielenie pisemne (słupek) -------------------------------------------------------------

  const POZIOMY_SLUPKA = Object.freeze({
    1: 'dwucyfrowa liczba, bez reszty',
    2: 'trzycyfrowa liczba, bez reszty',
    3: 'zero w wyniku',
    4: 'z resztą, do czterech cyfr',
    5: 'przez liczbę dwucyfrową',
  });
  const NAJWYZSZY_POZIOM = 5;

  /** Kroki słupka po polsku: wynik nad kreską, potem dla każdej cyfry
   *  podziel → pomnóż → odejmij → ściągnij. Gdy dzielnik mieści się 0 razy, piszemy 0
   *  i od razu ściągamy następną cyfrę (bez mnożenia i odejmowania).
   *  wiersz: 0 to wiersz dzielnej, 1, 2, … to kolejne wiersze różnic. */
  function slupek(dzielna, dzielnik) {
    if (!(dzielnik >= 2 && dzielnik <= 99) || !(dzielna >= dzielnik) || dzielna > 99999) throw new Error(`Złe zadanie: ${dzielna} : ${dzielnik}`);
    const C = String(dzielna).split('').map(Number), n = C.length;
    let k = 0, biez = C[0];
    while (biez < dzielnik && k < n - 1) { k += 1; biez = biez * 10 + C[k]; }
    const kroki = [];
    let poz = k, wiersz = 0;
    for (;;) {
      const q = Math.floor(biez / dzielnik);
      kroki.push({ typ: 'podziel', odp: q, kol: poz, biez, wiersz });
      let roznica = biez;
      if (q > 0) {
        const il = q * dzielnik;
        kroki.push({ typ: 'pomnoz', odp: il, kol: poz, biez, q, wiersz });
        roznica = biez - il;
        wiersz += 1;
        kroki.push({ typ: 'odejmij', odp: roznica, kol: poz, biez, il, wiersz });
      }
      if (poz === n - 1) break;
      poz += 1;
      kroki.push({ typ: 'sciagnij', odp: C[poz], kol: poz, wiersz, przed: roznica });
      biez = roznica * 10 + C[poz];
    }
    return { dzielna, dzielnik, cyfry: C, start: k, iloraz: Math.floor(dzielna / dzielnik), reszta: dzielna % dzielnik, kroki, wierszy: wiersz + 1 };
  }

  /** Zadanie na danym poziomie. Poziomy 1–2 bez zera w wyniku, 3 z zerem, 4 z resztą,
   *  5 przez liczbę dwucyfrową (11–39, wynik dwucyfrowy, reszta bywa), jak w podstawie programowej klas 4–6. */
  function zadanieSlupek(poziom, losuj = Math.random) {
    const los = (a, b) => a + Math.floor(losuj() * (b - a + 1));
    for (let proba = 0; proba < 1000; proba++) {
      let d, q, r = 0;
      if (poziom <= 1) { d = los(2, 5); q = los(10, Math.floor(99 / d)); if (String(q).includes('0')) continue; }
      else if (poziom === 2) { d = los(2, 9); q = los(Math.ceil(100 / d), Math.floor(999 / d)); if (String(q).includes('0')) continue; }
      else if (poziom === 3) { d = los(2, 9); q = los(Math.ceil(100 / d), Math.floor(999 / d)); if (!String(q).slice(1).includes('0')) continue; }
      else if (poziom === 4) { d = los(3, 9); const dl = los(100, 9999); q = Math.floor(dl / d); r = dl % d; if (r === 0 || q < 10) continue; }
      else { d = los(11, 39); q = los(12, 99); r = losuj() < 0.5 ? 0 : los(1, d - 1); }
      const dzielna = d * q + r;
      if (poziom <= 1 && (dzielna < 10 || dzielna > 99)) continue;
      if ((poziom === 2 || poziom === 3) && (dzielna < 100 || dzielna > 999)) continue;
      return { dzielna, dzielnik: d };
    }
    return { dzielna: 936, dzielnik: 4 };
  }

  /** Układ słupka na kratce, tak jak w polskim zeszycie:
   *    wiersz 0: wynik nad kreską, wiersz 1: dzielna : dzielnik, potem na zmianę
   *    odejmowana liczba (z minusem i kreską pod spodem) i różnica z dopisanymi cyframi.
   *  Kolumna 0 jest na minus, 1 … n to cyfry dzielnej, n+1 i n+2 to „:” i dzielnik (w wierszu 0: „r.” i reszta).
   *  Każda komórka ma numer kroku, w którym się pojawia (-1: od początku, kroki.length: na końcu). */
  function ukladSlupka(sl) {
    const n = sl.cyfry.length, kol = k => 1 + k;
    const komorki = [], kreski = [], uwagi = sl.kroki.map(() => []), cele = [];
    // Dzielnik i reszta po jednej cyfrze w kratce, jak w zeszycie (przy dzielniku dwucyfrowym dwie kratki).
    const cyfryDzielnika = String(sl.dzielnik).split('');
    const kratkiDzielnika = cyfryDzielnika.map((_, i) => ({ r: 1, c: n + 2 + i }));
    const dodaj = (r, c, txt, krok, rola) => komorki.push({ r, c, txt: String(txt), krok, rola });
    const wiersz = w => 1 + 2 * w;      // wiersz z liczbą, od której odejmujemy
    const podWiersz = w => 2 + 2 * w;   // wiersz z liczbą odejmowaną
    const cyfryNa = (r, cKoniec, liczba, krok, rola) => {
      const t = String(liczba);
      for (let i = 0; i < t.length; i++) dodaj(r, cKoniec - t.length + 1 + i, t[i], krok, rola);
      return cKoniec - t.length + 1;
    };
    const zakres = (r, cKoniec, dl) => Array.from({ length: dl }, (_, i) => ({ r, c: cKoniec - dl + 1 + i }));

    sl.cyfry.forEach((c, i) => dodaj(1, kol(i), c, -1, 'dzielna'));
    dodaj(1, n + 1, ':', -1, 'znak');
    cyfryDzielnika.forEach((c, i) => dodaj(1, n + 2 + i, c, -1, 'dzielnik'));
    for (let i = 0; i < n; i++) kreski.push({ r: 0, c: kol(i), krok: -1 });
    // Gdzie w tej chwili stoi liczba, którą dzielimy: wiersz i ostatnia kolumna.
    sl.kroki.forEach((k, idx) => {
      const c = kol(k.kol);
      if (k.typ === 'podziel') {
        dodaj(0, c, k.odp, idx, 'wynik');
        cele[idx] = { r: 0, c };
        uwagi[idx] = zakres(wiersz(k.wiersz), c, String(k.biez).length);
      } else if (k.typ === 'pomnoz') {
        const r = podWiersz(k.wiersz);
        const lewa = cyfryNa(r, c, k.odp, idx, 'odjemnik');
        dodaj(r, lewa - 1, '−', idx, 'znak');
        for (let cc = lewa; cc <= c; cc++) kreski.push({ r, c: cc, krok: idx + 1 });
        cele[idx] = { r, c };
        uwagi[idx] = [{ r: 0, c }].concat(kratkiDzielnika);
      } else if (k.typ === 'odejmij') {
        const r = wiersz(k.wiersz);
        const nast = sl.kroki[idx + 1];
        // Różnica może mieć dwie cyfry (przy dzielniku dwucyfrowym): każda w swojej kratce, do prawej.
        cyfryNa(r, c, k.odp, idx, k.odp === 0 && nast && nast.typ === 'sciagnij' ? 'zero' : 'roznica');
        cele[idx] = { r, c };
        uwagi[idx] = zakres(wiersz(k.wiersz - 1), c, String(k.biez).length).concat(zakres(podWiersz(k.wiersz - 1), c, String(k.il).length));
      } else {
        const r = wiersz(k.wiersz);
        dodaj(r, c, k.odp, idx, 'sciagnieta');
        cele[idx] = { r, c };
        uwagi[idx] = [{ r: 1, c }];
      }
    });
    if (sl.reszta > 0) {
      dodaj(0, n + 1, 'r.', sl.kroki.length, 'znak');
      String(sl.reszta).split('').forEach((c, i) => dodaj(0, n + 2 + i, c, sl.kroki.length, 'reszta'));
    }
    return { wierszy: 2 * sl.wierszy, kolumn: n + 2 + cyfryDzielnika.length, komorki, kreski, uwagi, cele };
  }

  /** Pytanie do kroku i podpowiedź (podpowiedź nie podaje odpowiedzi wprost). */
  function pytanieKroku(k, dzielnik) {
    if (k.typ === 'podziel') {
      const wiel = [];
      for (let i = 1; i <= 9 && i * dzielnik <= k.biez + dzielnik; i++) wiel.push(i * dzielnik);
      // Dzielnik dwucyfrowy: szacowanie dziesiątkami („przy 23 myśl o 20”), potem sprawdzenie mnożeniem.
      const szacuj = dzielnik % 10 === 0
        ? `Pomyśl o dziesiątkach: ile razy ${dzielnik / 10} mieści się w ${Math.floor(k.biez / 10)}?`
        : `Szacuj: ${dzielnik} to około ${Math.round(dzielnik / 10) * 10}. Ile razy ${Math.round(dzielnik / 10) * 10} mieści się w ${k.biez}? Potem sprawdź mnożeniem i popraw o jeden.`;
      return {
        pytanie: `Ile razy ${dzielnik} mieści się w ${k.biez}?`,
        podpowiedz: k.biez < dzielnik ? `${k.biez} jest mniejsze od ${dzielnik}.`
          : dzielnik >= 10 ? szacuj
            : `Licz po ${dzielnik}: ${wiel.join(', ')}. Ile kroków nie przekracza ${k.biez}?`,
      };
    }
    if (k.typ === 'pomnoz') return { pytanie: `${k.q} × ${dzielnik} =`, podpowiedz: 'Pomnóż cyfrę nad kreską przez dzielnik.' };
    if (k.typ === 'odejmij') return { pytanie: `${k.biez} − ${k.il} =`, podpowiedz: 'Odejmij dolną liczbę od górnej.' };
    return { pytanie: 'Którą cyfrę ściągasz w dół?', podpowiedz: 'Weź następną cyfrę z górnej liczby, tę zaznaczoną.' };
  }

  /** Wyjaśnienie po pomyłce w kroku (spokojne, z liczbami). */
  function wyjasnienieKroku(k, dzielnik, odp) {
    if (k.typ === 'podziel') {
      if (k.biez < dzielnik) return `${k.biez} jest mniejsze od ${dzielnik}, więc zero razy. Zero też trzeba wpisać w wyniku.`;
      const o = Number(odp);
      if (odp !== '' && o * dzielnik > k.biez) return `${o} × ${dzielnik} = ${o * dzielnik}, a to więcej niż ${k.biez}.`;
      return `${k.odp} × ${dzielnik} = ${k.odp * dzielnik}. To najbliżej ${k.biez}, ale nie więcej.`;
    }
    if (k.typ === 'pomnoz') return `${k.q} × ${dzielnik} = ${k.odp}.`;
    if (k.typ === 'odejmij') return `${k.biez} − ${k.il} = ${k.odp}.`;
    return `Następna cyfra to ${k.odp}. Dopisz ją obok.`;
  }

  /** Nazwa pomyłki w kroku (dla rodziców). */
  function rodzajPomylki(krok, dzielnik, odp) {
    if (krok.typ === 'podziel') {
      if (krok.biez < dzielnik) return 'zero w wyniku';
      if (Number(odp) * dzielnik > krok.biez) return 'za dużo razy';
      return 'za mało razy';
    }
    return { pomnoz: 'mnożenie', odejmij: 'odejmowanie', sciagnij: 'ściąganie cyfry' }[krok.typ] || krok.typ;
  }

  /** Następny poziom po zadaniu: dwa gładkie zadania pod rząd w górę (najwyżej do 5), cztery pomyłki w jednym w dół. */
  function poZadaniuSlupek(st0, pomylek) {
    const st = Object.assign({ poziom: 1, gladkich: 0, zadan: 0 }, st0 || {});
    st.zadan += 1;
    if (pomylek <= 1) {
      st.gladkich += 1;
      if (st.gladkich >= 2 && st.poziom < NAJWYZSZY_POZIOM) { st.poziom += 1; st.gladkich = 0; }
    } else {
      st.gladkich = 0;
      if (pomylek >= 4 && st.poziom > 1) st.poziom -= 1;
    }
    return st;
  }

  // --- Robuxy zamiast słoika (29.11.2026) ------------------------------------------------------
  // Jacek przez „Matma Mai”: „słoik jest zbyt skomplikowany – robimy po prostu same Robuxy”. Licznik w Robuxach, stopnie wypłaty,
  // a każda wypłata zeruje licznik (reszta przepada, to zachęta do czekania). Od 800 wypłata wymaga hasła od rodziców.
  // Tempo to samo co w punktach: × 4/3, czyli 13 Robuxów za sesję i około 40 za pełny dzień.
  const PROGI_WYPLAT = Object.freeze([40, 80, 400, 800, 1000, 1200, 1700, 3150]);
  const HASLO_OD = 800;
  const HASLO_DOMYSLNE = 'Bardzo Cię Kochamy!';
  /** Skala Robuxów (Jacek, 29.11.2026: „cały zakres do tej maksymalnej liczby … z przystankami, kreseczkami”): miejsce przystanku i
   *  od lewej to (i + 0,5)/8, więc przystanki stoją co tyle samo, a ich liczby się nie zlewają (w prawdziwej skali 40 to 1% z 3150).
   *  Między przystankami liniowo, od 0 na lewym brzegu; ponad 3150 licznik stoi na ostatnim przystanku. */
  function miejscePrzystanku(i, k = PROGI_WYPLAT.length) { return (i + 0.5) / k; }
  function naSkali(n, progi = PROGI_WYPLAT) {
    if (!(n > 0)) return 0;
    let v0 = 0, x0 = 0;
    for (let i = 0; i < progi.length; i++) {
      const x = miejscePrzystanku(i, progi.length);
      if (n <= progi[i]) return x0 + (n - v0) / (progi[i] - v0) * (x - x0);
      v0 = progi[i]; x0 = x;
    }
    return x0;
  }
  /** Stan licznika z historii: suma wpisów od ostatniej wypłaty (wypłata zeruje), nigdy poniżej zera. */
  function licznik(historia) {
    let n = 0;
    for (const w of historia || []) n = w.powod === 'wyplata' ? 0 : n + (Number(w.zmiana) || 0);
    return Math.max(0, n);
  }
  /** Hasło bez wielkości liter, polskich znaków, interpunkcji i spacji: „bardzo cie kochamy” = „Bardzo Cię Kochamy!”. */
  function hasloProste(t) { return String(t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, ''); }
  function hasloRowne(wpisane, haslo) { const h = hasloProste(haslo || HASLO_DOMYSLNE); return h.length > 0 && hasloProste(wpisane) === h; }
  /** Zapis w punktach (wersja 1) na Robuxy (wersja 2). Każdy wpis × 4/3 w górę, więc Maja nic nie traci, a ten sam wpis daje
   *  na każdym urządzeniu tę samą liczbę (wspólne postępy łączą wpisy po treści). Ustawienia × 4/3 zaokrąglone: 10 punktów za
   *  sesję to 13 Robuxów. Cel słoika znika, a hasło do wypłat dostaje wartość domyślną. Nie zmienia podanego stanu. */
  function naRobuxy(s0) {
    if (!s0 || s0.wersja !== 1) return s0;
    const s = JSON.parse(JSON.stringify(s0));
    const wGore = v => Math.ceil((Number(v) || 0) * 4 / 3);
    const sl = s.sloik = s.sloik || { punkty: 0, historia: [] };
    sl.historia = (sl.historia || []).map(w => ({ ...w, zmiana: wGore(w.zmiana) }));
    if (Array.isArray(sl.usuniete)) sl.usuniete = sl.usuniete.map(k => {
      const c = String(k).split('|');
      if (c[0] !== 'premia' && c.length >= 4 && /^-?\d+$/.test(c[1])) c[1] = String(wGore(c[1]));
      return c.join('|');
    });
    sl.punkty = licznik(sl.historia);
    s.sesje = (s.sesje || []).map(x => ({ ...x, punkty: wGore(x.punkty) }));
    const u = s.ustawienia = s.ustawienia || {};
    for (const k of ['punktyZaSesje', 'premiaPewne', 'premiaDni']) if (typeof u[k] === 'number') u[k] = Math.min(100, Math.round(u[k] * 4 / 3));
    delete u.celPunkty; delete u.celOpis;
    if (typeof u.haslo !== 'string' || !u.haslo.trim()) u.haslo = HASLO_DOMYSLNE;
    s.wersja = 2;
    return s;
  }

  // --- Budżet na Robuxy w złotówkach (29.11.2026) ------------------------------------------------
  // Jacek przez „Matma Mai”: „budżet na Robuxy w złotówkach, np. miesięczny (200 zł domyślnie), i żeby ubywało, jak Maja zdobywa,
  // a obok total, ile już w ogóle wydaliśmy”. Każdy zdobyty Robux (sesja, premia, bonus) kosztuje cenę z ustawień (cena100Zl za
  // 100 Robuxów, czyli tyle groszy za jeden). Nowy miesiąc zaczyna od pełnego budżetu. Gdy budżet się skończy, licznik stoi.
  const MIESIACE = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
  const MIESIACE_W = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];
  function kluczMiesiaca(ts) { const x = new Date(ts); return x.getFullYear() * 100 + x.getMonth() + 1; }
  /** Pierwszy dzień następnego miesiąca (lokalna północ). */
  function nowyMiesiac(teraz) { const x = new Date(teraz); return new Date(x.getFullYear(), x.getMonth() + 1, 1).getTime(); }
  const zdobyty = w => w.powod !== 'wyplata' && w.powod !== 'wymiana' && (Number(w.zmiana) || 0) > 0;
  const cenaZ = ust => (ust && Number.isFinite(ust.cena100Zl) && ust.cena100Zl > 0 ? ust.cena100Zl : 5);
  /** Budżet bieżącego miesiąca: zdobyte w nim Robuxy, wydane i zostało w zł, ile Robuxów jeszcze się zmieści. */
  function budzet(historia, teraz, ust) {
    const zl = ust && Number.isFinite(ust.budzetZl) && ust.budzetZl >= 0 ? ust.budzetZl : 200, cena = cenaZ(ust), m = kluczMiesiaca(teraz);
    const zdobyte = (historia || []).filter(w => zdobyty(w) && kluczMiesiaca(w.ts) === m).reduce((s, w) => s + Number(w.zmiana), 0);
    const zostaloGr = zl * 100 - zdobyte * cena;
    return { budzetZl: zl, cena100Zl: cena, zdobyte, wydaneZl: Math.round(zdobyte * cena) / 100, zostaloZl: Math.round(zostaloGr) / 100,
      robuxow: Math.max(0, Math.floor(zostaloGr / cena + 1e-9)), miesiac: m };
  }
  /** Statystyki wypłat: razem od początku i miesiąc po miesiącu (od najnowszego): zdobyte, wypłacone Robuxy i wypłacone zł.
   *  Wypłata ma swoją kwotę w zł z dnia wypłaty (pole zl); dawna wymiana ze słoika liczy się po dzisiejszej cenie. */
  function statystykiWyplat(historia, ust) {
    const cena = cenaZ(ust), m = new Map();
    const wiersz = k => { if (!m.has(k)) m.set(k, { miesiac: k, zdobyte: 0, wyplacone: 0, gr: 0 }); return m.get(k); };
    for (const w of historia || []) {
      const r = wiersz(kluczMiesiaca(w.ts));
      if (zdobyty(w)) r.zdobyte += Number(w.zmiana);
      else if (w.powod === 'wyplata') { r.wyplacone += w.robuxy || 0; r.gr += Math.round(typeof w.zl === 'number' ? w.zl * 100 : (w.robuxy || 0) * cena); }
      else if (w.powod === 'wymiana') { const n = -(Number(w.zmiana) || 0); r.wyplacone += n; r.gr += Math.round(n * cena); }
    }
    const miesiace = Array.from(m.values()).sort((a, b) => b.miesiac - a.miesiac).map(r => ({ miesiac: r.miesiac, zdobyte: r.zdobyte, wyplacone: r.wyplacone, zl: r.gr / 100 }));
    const razem = { zdobyte: 0, wyplacone: 0, zl: 0 };
    for (const r of miesiace) { razem.zdobyte += r.zdobyte; razem.wyplacone += r.wyplacone; razem.zl = Math.round((razem.zl + r.zl) * 100) / 100; }
    return { razem, miesiace };
  }

  // --- Wspólne postępy na kilku urządzeniach ---------------------------------------------------
  // Każde urządzenie trzyma cały stan i łączy go z kopiami z innych (Jacek przez „Matma Mai”, 28.11.2026: telefon Mai,
  // telefon Jacka, iPhone Kasi). Łączenie nie zależy od kolejności, a powtórzone niczego nie zmienia, więc ta sama
  // kopia może przyjść kilka razy i różnymi drogami. Ćwiczenie przy dorosłym to ustawienie urządzenia i nie przechodzi.
  const LOKALNE_USTAWIENIA = ['przyDoroslym'];

  /** JSON z kluczami po kolei: ta sama treść daje zawsze ten sam napis. */
  function kanoniczny(v) {
    if (Array.isArray(v)) return `[${v.map(kanoniczny).join(',')}]`;
    if (v && typeof v === 'object') return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${kanoniczny(v[k])}`).join(',')}}`;
    return JSON.stringify(v === undefined ? null : v);
  }
  /** Skrót treści (FNV-1a, dwa razy po 32 bity): ten sam stan daje ten sam skrót na każdym urządzeniu. */
  function skrot(tekst) {
    let a = 0x811c9dc5, b = 0x9747b28c;
    for (let i = 0; i < tekst.length; i++) { const c = tekst.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519); }
    return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
  }
  /** Część stanu, która idzie do innych urządzeń: bez ustawień tego urządzenia. */
  function doWysylki(stan) {
    const s = JSON.parse(JSON.stringify(stan || {}));
    if (s.ustawienia) for (const k of LOKALNE_USTAWIENIA) delete s.ustawienia[k];
    return s;
  }
  function skrotStanu(stan) { return skrot(kanoniczny(doWysylki(stan))); }
  /** Ostatnia rzecz zrobiona w tym stanie: koniec sesji albo wpis w słoiku. */
  function ostatniaAktywnosc(s) {
    let t = 0;
    for (const x of (s && s.sesje) || []) t = Math.max(t, x.koniec || x.start || 0);
    for (const x of (s && s.sloik && s.sloik.historia) || []) t = Math.max(t, x.ts || 0);
    return t;
  }
  /** Czy jest co przekazać: świeże urządzenie bez ćwiczeń i bez zmian niczego nie wysyła. */
  function maTresc(s) {
    return !!s && (Object.keys(s.dzialania || {}).length > 0 || (s.sesje || []).length > 0 || ((s.sloik || {}).historia || []).length > 0
      || ((s.czystosc || {}).kiedy || 0) > 0 || (s.ustawieniaKiedy || 0) > 0);
  }
  /** Klucz wpisu w słoiku. Ta sama premia przyznana na dwóch urządzeniach to jeden wpis. */
  function kluczWpisu(w) {
    if (w.powod === 'premia') return `premia|${w.opis || ''}|${/dni z rzędu/.test(w.opis || '') ? kluczDnia(w.ts) : ''}`;
    return `${w.ts}|${w.zmiana}|${w.powod}|${w.opis || ''}`;
  }
  /** Z dwóch rzeczy ta, która wygrywa według kolejnych miar; przy remisie rozstrzyga treść, więc kolejność nie gra roli. */
  function lepsze(a, b, ...miary) {
    for (const m of miary) { const d = m(a) - m(b); if (d) return d > 0 ? a : b; }
    return kanoniczny(a) >= kanoniczny(b) ? a : b;
  }
  const czasRekordu = r => (r && (r.ostatnio || r.pierwszaTs)) || 0;
  const unia = (x, y) => Array.from(new Set([...(x || []), ...(y || [])]));

  /** Łączy dwa stany: działanie z nowszą odpowiedzią, sesje i wpisy w słoiku razem (punkty to ich suma), ustawienia
   *  i „Wyczyść wszystko” z nowszej zmiany. Wpis cofnięty na jednym urządzeniu (Ctrl+Z) znika na wszystkich.
   *  Ustawienia tego urządzenia zostają z pierwszego stanu. */
  function scalStany(a0, b0) {
    // Dziennik odpowiedzi jedzie obok stanu (pole dziennik) i łączy go scalDzienniki, a nie stan.
    const bezDziennika = s => { if (!s || !s.dziennik) return s; const k = { ...s }; delete k.dziennik; return k; };
    a0 = bezDziennika(a0); b0 = bezDziennika(b0);
    // Wersja 1 (punkty, urządzenie przed 29.11.2026) najpierw zamienia się na Robuxy, a nieznana wersja nic nie zmienia.
    const znana = s => !!s && (s.wersja === undefined || s.wersja === 1 || s.wersja === 2);
    if (!znana(b0)) return a0;
    b0 = naRobuxy(b0);
    if (!a0) return b0;
    a0 = naRobuxy(a0);
    const pusta = { od: 0, kiedy: 0 };
    const cz = lepsze(a0.czystosc || pusta, b0.czystosc || pusta, c => c.kiedy || 0);
    const od = cz.od || 0;
    // Strona, która nie widziała ostatniego „Wyczyść wszystko”, traci wszystko sprzed niego.
    const oczysc = s => {
      if (!od || ((s.czystosc || pusta).kiedy || 0) >= (cz.kiedy || 0)) return s;
      const sl = s.sloik || {};
      return { ...s, dzialania: Object.fromEntries(Object.entries(s.dzialania || {}).filter(([, r]) => czasRekordu(r) >= od)),
        sesje: (s.sesje || []).filter(x => (x.start || 0) >= od), kartki: (s.kartki || []).filter(k => (k.ts || 0) >= od),
        sloik: { punkty: 0, historia: (sl.historia || []).filter(w => (w.ts || 0) >= od), usuniete: sl.usuniete || [] },
        slupek: { poziom: 1, gladkich: 0, zadan: 0, historia: ((s.slupek || {}).historia || []).filter(h => (h.ts || 0) >= od) },
        pomoce: { rodziny: {}, czeka: [] }, zestaw: [], zestawRunda: 0,
        postepy: Object.fromEntries(Object.entries(s.postepy || {}).filter(([, w]) => (w.ts || 0) >= od)) };
    };
    const A = oczysc(a0), B = oczysc(b0);
    const W = lepsze(A, B, ostatniaAktywnosc, s => Object.keys(s.dzialania || {}).length);

    const dzialania = {};
    for (const id of unia(Object.keys(A.dzialania || {}), Object.keys(B.dzialania || {})).sort()) {
      const x = (A.dzialania || {})[id], y = (B.dzialania || {})[id];
      dzialania[id] = !x ? y : !y ? x : lepsze(x, y, r => r.ostatnio || 0, r => r.proby || 0, r => r.pudelko || 0);
    }

    const sa = A.sloik || {}, sb = B.sloik || {};
    const usuniete = unia(sa.usuniete, sb.usuniete).sort().slice(-300), precz = new Set(usuniete);
    const wpisy = new Map();
    for (const w of (sa.historia || []).concat(sb.historia || [])) {
      const k = kluczWpisu(w), byl = wpisy.get(k);
      if (!byl || (w.ts || 0) < (byl.ts || 0)) wpisy.set(k, w);
    }
    const historia = Array.from(wpisy).filter(([k]) => !precz.has(k)).sort((x, y) => (x[1].ts || 0) - (y[1].ts || 0) || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map(x => x[1]);
    const sloik = { punkty: licznik(historia), historia };
    if (usuniete.length) sloik.usuniete = usuniete;
    const najw = k => { const v = [sa[k], sb[k]].filter(x => typeof x === 'number'); return v.length ? Math.max(...v) : undefined; };
    if (najw('progPewnych') !== undefined) sloik.progPewnych = najw('progPewnych');
    if (najw('seriaDzien') !== undefined) sloik.seriaDzien = najw('seriaDzien');

    const ses = new Map();
    for (const x of (A.sesje || []).concat(B.sesje || [])) { const byl = ses.get(x.id); if (!byl || lepsze(x, byl, s => s.koniec || 0) === x) ses.set(x.id, x); }
    const sesje = Array.from(ses.values()).sort((x, y) => (x.start || 0) - (y.start || 0) || (String(x.id) < String(y.id) ? -1 : 1)).slice(-500);

    const pa = A.slupek || {}, pb = B.slupek || {}, ostSl = s => Math.max(0, ...((s.historia || []).map(h => h.ts || 0)));
    const sw = lepsze(pa, pb, ostSl, s => s.zadan || 0), hs = new Map();
    for (const h of (pa.historia || []).concat(pb.historia || [])) { const k = `${h.ts}|${h.tresc}`; if (!hs.has(k)) hs.set(k, h); }
    const slupek = { ...sw, historia: Array.from(hs.values()).sort((x, y) => (x.ts || 0) - (y.ts || 0) || (String(x.tresc) < String(y.tresc) ? -1 : 1)).slice(-20) };
    if (!slupek.historia.length && !sw.historia) delete slupek.historia;

    const ka = new Map();
    for (const k of (A.kartki || []).concat(B.kartki || [])) { const byl = ka.get(k.ts); ka.set(k.ts, !byl ? k : lepsze(byl, k, x => (x.dobrze === null || x.dobrze === undefined ? 0 : 1))); }
    const kartki = Array.from(ka.values()).sort((x, y) => (x.ts || 0) - (y.ts || 0)).slice(-20);

    // Podpowiedzi z urządzenia, na którym ćwiczyła ostatnio, a „Nie lubię tej” z każdego.
    const pw = JSON.parse(JSON.stringify(W.pomoce || { rodziny: {}, czeka: [] }));
    pw.rodziny = pw.rodziny || {}; pw.czeka = pw.czeka || [];
    for (const s of [A, B]) for (const [f, r] of Object.entries((s.pomoce && s.pomoce.rodziny) || {})) {
      if (!(r.wylaczone || []).length) continue;
      const cel = pw.rodziny[f] = pw.rodziny[f] || {};
      cel.wylaczone = unia(cel.wylaczone, r.wylaczone).sort();
    }

    const U = lepsze(A, B, s => s.ustawieniaKiedy || 0, ostatniaAktywnosc);
    const ustawienia = JSON.parse(JSON.stringify(U.ustawienia || W.ustawienia || {}));
    for (const k of LOKALNE_USTAWIENIA) { if (a0.ustawienia && k in a0.ustawienia) ustawienia[k] = a0.ustawienia[k]; else delete ustawienia[k]; }

    // Procenty z początku dnia: z dwóch urządzeń zostaje wcześniejszy zapis tego dnia (sprzed ćwiczeń na którymkolwiek).
    const pa0 = A.postepy || {}, pb0 = B.postepy || {}, postepy = {};
    for (const k of unia(Object.keys(pa0), Object.keys(pb0)).sort().slice(-35)) {
      const x = pa0[k], y = pb0[k];
      postepy[k] = !x ? y : !y ? x : (x.ts || 0) !== (y.ts || 0) ? ((x.ts || 0) < (y.ts || 0) ? x : y) : (kanoniczny(x) <= kanoniczny(y) ? x : y);
    }
    const wynik = { ...W, wersja: 2, dzialania, sloik, sesje, slupek, kartki, pomoce: pw, zestaw: (W.zestaw || []).slice(), zestawRunda: Math.max(A.zestawRunda || 0, B.zestawRunda || 0), ustawienia, postepy };
    if (!Object.keys(postepy).length) delete wynik.postepy;
    const uk = Math.max(A.ustawieniaKiedy || 0, B.ustawieniaKiedy || 0);
    if (uk) wynik.ustawieniaKiedy = uk; else delete wynik.ustawieniaKiedy;
    if (cz.kiedy) wynik.czystosc = { od: cz.od || 0, kiedy: cz.kiedy }; else delete wynik.czystosc;
    return wynik;
  }

  // --- Postępy w procentach (29.11.2026) --------------------------------------------------------
  // Jacek przez „Matma Mai”: „szacunkowe ocenienie, ile całości w procentach do 100% ma z danej dziedziny”. Pewne działanie liczy
  // się w całości, ćwiczone („uczy się”) w połowie, nowe i jeszcze niewidziane wcale; średnia po wszystkich działaniach dziedziny.
  // Słupek: poziom 1 to 0%, a każde z dwóch gładkich zadań na poziomie to pół kroku, więc 2 gładkie na poziomie 5 to 100%.
  const WAGA_STANU = { niewidziane: 0, nowe: 0, wolne: 0.5, pewne: 1, mistrz: 1 };
  const DZIEDZINY = [['mnozenie', 'Mnożenie'], ['dzielenie', 'Dzielenie'], ['reszta', 'Z resztą'], ['slupek', 'Słupek'], ['polowa', 'Połowa']];
  function procentDziedziny(stan, id) {
    if (id === 'slupek') {
      const s = (stan && stan.slupek) || {}, p = Math.min(NAJWYZSZY_POZIOM, Math.max(1, s.poziom || 1));
      return Math.round(100 * (p - 1 + Math.min(2, s.gladkich || 0) / 2) / NAJWYZSZY_POZIOM);
    }
    const dz = (stan && stan.dzialania) || {}, lista = pula(id);
    return Math.round(100 * lista.reduce((n, d) => n + WAGA_STANU[status(dz[d.id])], 0) / lista.length);
  }
  /** Dziedziny widoczne dla Mai: mnożenie i dzielenie zawsze, z resztą i słupek, gdy otwarte, połowa, gdy „Przed klasówką” widać. */
  function procenty(stan) {
    const u = (stan && stan.ustawienia) || {}, m = odblokowane((stan && stan.dzialania) || {}, u);
    const jest = { mnozenie: true, dzielenie: true, reszta: m.reszta, slupek: m.slupek, polowa: (u.moduly || {}).klasowka !== 'nie' };
    return DZIEDZINY.filter(([id]) => jest[id]).map(([id, nazwa]) => ({ id, nazwa, proc: procentDziedziny(stan, id) }));
  }
  /** Procenty z początku dnia (pole postepy: { RRRRMMDD: { ts, mnozenie, … } }): pierwsze otwarcie dnia zapisuje stan sprzed ćwiczeń.
   *  Zwraca nowe postepy (35 ostatnich dni) albo null, gdy dzisiejszy zapis już jest. Nie zmienia stanu. */
  function migawka(stan, teraz) {
    const p = (stan && stan.postepy) || {}, k = String(kluczDnia(teraz));
    if (p[k]) return null;
    const w = { ts: teraz }; for (const [id] of DZIEDZINY) w[id] = procentDziedziny(stan, id);
    const n = { ...p, [k]: w };
    return Object.fromEntries(Object.keys(n).sort().slice(-35).map(x => [x, n[x]]));
  }
  /** Zmiana procentu dziedziny: dziś (od zapisu z początku dnia) i w tym tygodniu (od najstarszego zapisu z ostatnich 7 dni,
   *  ale nie dzisiejszego); null, gdy nie ma z czym porównać. */
  function zmianaProcentu(stan, id, teraz) {
    const p = (stan && stan.postepy) || {}, teraz_ = procentDziedziny(stan, id), dzis = kluczDnia(teraz), od = kluczDnia(dodajDni(teraz, -6));
    const d = p[String(dzis)], dni = Object.keys(p).map(Number).filter(k => k >= od && k < dzis).sort((a, b) => a - b);
    const w = dni.length ? p[String(dni[0])] : null;
    return { proc: teraz_, dzis: d && Number.isFinite(d[id]) ? teraz_ - d[id] : null, tydzien: w && Number.isFinite(w[id]) ? teraz_ - w[id] : null };
  }
  /** Znany kłopot (29.11.2026, Jacek: „gdy już wiemy, że z danym równaniem ustalony jest powtarzający się problem”): ten fakt
   *  (mnożenie, odwrócone i oba dzielenia) miał w ostatnich 14 dniach co najmniej 2 złe pierwsze odpowiedzi albo „Nie wiem”,
   *  a po ostatniej nie był jeszcze dobrze w dwa różne dni. Wtedy „Pomóż mi” świeci na zielono. */
  function rodzinaFaktu(d) {
    if (d.typ !== 'm' && d.typ !== 'd') return [d.id];
    const a = d.typ === 'm' ? d.a : Math.min(d.a, d.b), b = d.typ === 'm' ? d.b : Math.max(d.a, d.b), p = a * b;
    return Array.from(new Set([`m:${a}:${b}`, `d:${p}:${a}`, `d:${p}:${b}`]));
  }
  function znanyKlopot(dzialania, d, teraz) {
    const od = kluczDnia(dodajDni(teraz, -13)), wpisy = [];
    for (const id of rodzinaFaktu(d)) for (const h of ((dzialania || {})[id] || {}).historia || []) if (h.dzien >= od) wpisy.push(h);
    const zle = wpisy.filter(h => !h.ok);
    if (zle.length < 2) return false;
    const ostatni = Math.max(...zle.map(h => h.dzien));
    return new Set(wpisy.filter(h => h.ok && h.dzien > ostatni).map(h => h.dzien)).size < 2;
  }

  // --- Dziennik odpowiedzi i dzień po dniu (29.11.2026) -------------------------------------------
  // Jacek przez „Matma Mai”: „dla rodzica … żeby można było wyświetlić z danego dnia, jak Mai szło – wszystkie zadania zobaczyć,
  // jak odpowiadała”. Maja ćwiczy na swoim telefonie, Jacek patrzy na swoim, więc odpowiedzi z ostatnich 60 dni jadą razem
  // z kopią stanu (pole dziennik) i dochodzą do IndexedDB każdego urządzenia. Odpowiedź rozpoznaje klucz czas|sesja|działanie|próba.
  const DZIENNIK_DNI = 60;
  function kluczOdpowiedzi(o) { return `${o.ts}|${o.sesja}|${o.id}|${o.proba || 1}`; }
  const POLA_ODP = { ts: 'n', sesja: 's', faza: 's', id: 's', tresc: 's', poprawna: 'x', odpowiedz: 's', ok: 'b', nieWiem: 'b', ms: 'n',
    powtorka: 'b', podpowiedz: 'b', uwagi: 's', proba: 'n', pomoc: 's', podswietlona: 'b' };
  /** Odpowiedź z innego urządzenia: tylko znane pola i rozsądne typy; null, gdy to nie jest odpowiedź. */
  function czystaOdpowiedz(o) {
    if (!o || typeof o !== 'object' || !Number.isFinite(o.ts) || typeof o.id !== 'string' || typeof o.sesja !== 'string') return null;
    const w = {};
    for (const [k, t] of Object.entries(POLA_ODP)) {
      const v = o[k];
      if (v === undefined || v === null) continue;
      if (t === 'n') { if (Number.isFinite(v)) w[k] = v; }
      else if (t === 'b') w[k] = !!v;
      else if (t === 's') { if (typeof v === 'string') w[k] = v.slice(0, 200); }
      else if (typeof v === 'number' || typeof v === 'string') w[k] = typeof v === 'string' ? v.slice(0, 40) : v;
    }
    return w;
  }
  /** Odpowiedzi do wysłania: z ostatnich 60 dni (od lokalnej północy), spod ostatniego „Wyczyść wszystko” (od), bez powtórzeń, po czasie. */
  function dziennikDoWysylki(lista, teraz, od = 0) {
    const granica = Math.max(od || 0, dodajDni(teraz, -DZIENNIK_DNI)), m = new Map();
    for (const o of lista || []) { const c = czystaOdpowiedz(o); if (c && c.ts >= granica) m.set(kluczOdpowiedzi(c), c); }
    return Array.from(m.entries()).sort((a, b) => a[1].ts - b[1].ts || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(x => x[1]);
  }
  function scalDzienniki(a, b, teraz, od) { return dziennikDoWysylki((a || []).concat(b || []), teraz, od); }
  /** Skrót wysyłanej kopii: stan i klucze odpowiedzi, więc urządzenie z nowymi odpowiedziami wysyła, a to samo nie idzie dwa razy. */
  function skrotWysylki(stan, dziennik) { return skrot(`${skrotStanu(stan)}|${(dziennik || []).map(kluczOdpowiedzi).sort().join('\n')}`); }

  /** Sesje z dziennika po kolei: zadanie to pierwsza odpowiedź, a kolejne próby (proba ≥ 2, od 29.11.2026) dołączają do niej.
   *  Rodzaj i koniec bierze z listy sesji stanu, gdy jest, a czas bez końca (przerwana sesja) do ostatniej odpowiedzi. */
  function sesjeDziennika(lista, sesje = []) {
    const znane = new Map((sesje || []).map(s => [s.id, s])), m = new Map();
    for (const o of (lista || []).filter(x => x && Number.isFinite(x.ts) && x.id).sort((a, b) => a.ts - b.ts)) {
      const sid = String(o.sesja || `s${o.ts}`);
      if (!m.has(sid)) {
        const st = Number(sid.slice(1)), zs = znane.get(sid);
        m.set(sid, { id: sid, start: Number.isFinite(st) && st > 0 && st <= o.ts ? st : o.ts, koniec: zs && zs.koniec, ostatni: o.ts, zadania: [],
          rodzaj: (zs && zs.rodzaj) || (/^poziom/.test(String(o.faza)) ? 'slupek' : /^r:/.test(o.id) ? 'reszta' : 'tabliczka') });
      }
      const s = m.get(sid);
      s.ostatni = Math.max(s.ostatni, o.ts);
      const proba = { odpowiedz: o.odpowiedz === undefined ? '' : String(o.odpowiedz), ok: !!o.ok, nieWiem: !!o.nieWiem, ms: Number.isFinite(o.ms) ? o.ms : null, pomoc: o.pomoc || '' };
      if (o.proba > 1) {
        const z = s.zadania.slice().reverse().find(x => x.id === o.id);
        if (z) { z.proby.push(proba); continue; }
      }
      s.zadania.push({ id: o.id, ts: o.ts, tresc: o.tresc || o.id, poprawna: o.poprawna, faza: o.faza || '', uwagi: o.uwagi || '', podpowiedz: !!o.podpowiedz,
        podswietlona: !!o.podswietlona, powtorka: !!o.powtorka, proby: [proba] });
    }
    return Array.from(m.values()).map(s => ({ ...s, minut: Math.max(1, Math.round(((s.koniec || s.ostatni) - s.start) / 60000)) })).sort((a, b) => a.start - b.start);
  }
  /** Dni od najnowszego: sesje, minuty, zadania i ile dobrze za pierwszym razem (bez pomocy przed odpowiedzią). */
  function dniDziennika(lista, sesje) {
    const dni = new Map();
    for (const s of sesjeDziennika(lista, sesje)) {
      const k = kluczDnia(s.start);
      if (!dni.has(k)) dni.set(k, { dzien: k, ts: poczatekDnia(s.start), sesje: [] });
      dni.get(k).sesje.push(s);
    }
    return Array.from(dni.values()).sort((a, b) => b.dzien - a.dzien).map(d => {
      const zad = d.sesje.flatMap(s => s.zadania), dobrze = zad.filter(z => z.proby[0].ok && !z.podpowiedz).length;
      return { ...d, sesji: d.sesje.length, minut: d.sesje.reduce((n, s) => n + s.minut, 0), zadan: zad.length, dobrze, proc: zad.length ? Math.round(100 * dobrze / zad.length) : 0 };
    });
  }

  // --- Eksport do Excela -------------------------------------------------------------------

  function dwa(n) { return String(n).padStart(2, '0'); }
  function poleCsv(v) {
    const t = v === null || v === undefined ? '' : String(v);
    return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  }

  /** CSV dla polskiego Excela: średnik, BOM, CRLF. */
  function csv(odpowiedzi) {
    const naglowek = ['data', 'godzina', 'sesja', 'faza', 'działanie', 'rodzaj', 'poprawny wynik', 'odpowiedź', 'dobrze', 'nie wiem', 'czas ms', 'powtórka', 'podpowiedź', 'uwagi'];
    const RODZAJ = { m: 'mnożenie', d: 'dzielenie', r: 'z resztą', s: 'słupek', h: 'połowa', p: 'podwojenie',
      o: 'od 180', q: 'skala: dzielenie', w: 'skala: mnożenie', c: 'kąty: części' };
    const wiersze = [naglowek.join(';')];
    for (const o of odpowiedzi) {
      const t = new Date(o.ts);
      wiersze.push([
        `${t.getFullYear()}-${dwa(t.getMonth() + 1)}-${dwa(t.getDate())}`,
        `${dwa(t.getHours())}:${dwa(t.getMinutes())}:${dwa(t.getSeconds())}`,
        o.sesja, o.faza, o.tresc, RODZAJ[String(o.id).charAt(0)] || '',
        o.poprawna, o.odpowiedz, o.ok ? 'tak' : 'nie', o.nieWiem ? 'tak' : 'nie', o.ms,
        o.powtorka ? 'tak' : 'nie', o.podpowiedz ? 'tak' : 'nie', o.uwagi || '',
      ].map(poleCsv).join(';'));
    }
    return '\uFEFF' + wiersze.join('\r\n') + '\r\n';
  }

  const Silnik = {
    MIN, MAX, ODSTEPY_DNI, NAJWYZSZE, USTAWIENIA,
    wszystkie, reszty, klasowka, katy, rodzajKlasowki, pula, zPuli, dzialanie, wynik, tresc, nazwa, trudnosc, sposob, klocki, doKartki,
    kluczDnia, poczatekDnia, dodajDni,
    nowyRekord, status, sredniCzas, zapiszWynik,
    dobierz, nowaSesja, biezace, odpowiedz, dolozLatwe, podsumowanie,
    punktyZaSesje, sesjeZPunktamiDzis, progZgadywania, premie, dolozReszte, zestawSlabych, aktywneZestawu, kartka, sposobKrotko, trafieniaEkranu,
    podpowiedzi, rodzinaPomocy, kolejnoscPomocy, wylaczPomoc, pomocPomogla, pomocPoOdpowiedzi, liczby, csv,
    odblokowane, POZIOMY_SLUPKA, NAJWYZSZY_POZIOM, slupek, zadanieSlupek, rodzajPomylki, poZadaniuSlupek,
    ukladSlupka, pytanieKroku, wyjasnienieKroku,
    LOKALNE_USTAWIENIA, kanoniczny, skrot, doWysylki, skrotStanu, ostatniaAktywnosc, maTresc, kluczWpisu, scalStany,
    PROGI_WYPLAT, HASLO_OD, HASLO_DOMYSLNE, licznik, hasloRowne, naRobuxy, rodzajCwicz, miejscePrzystanku, naSkali,
    MIESIACE, MIESIACE_W, kluczMiesiaca, nowyMiesiac, budzet, statystykiWyplat,
    DZIEDZINY, procentDziedziny, procenty, migawka, zmianaProcentu, rodzinaFaktu, znanyKlopot,
    DZIENNIK_DNI, kluczOdpowiedzi, czystaOdpowiedz, dziennikDoWysylki, scalDzienniki, skrotWysylki, sesjeDziennika, dniDziennika,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Silnik;
  else globalThis.Silnik = Silnik;
})();
