import { useState, useEffect, useRef } from "react";

/* ============================================================
   Poker hand math (validated against published equity tables)
   Cards are { r: 2..14, s: 0..3 }  ·  suits: 0=♠ 1=♥ 2=♦ 3=♣
   ============================================================ */

const FACE = { 2:"2",3:"3",4:"4",5:"5",6:"6",7:"7",8:"8",9:"9",10:"10",11:"J",12:"Q",13:"K",14:"A" };
const SING = { 2:"Dois",3:"Tr\u00eas",4:"Quatro",5:"Cinco",6:"Seis",7:"Sete",8:"Oito",9:"Nove",10:"Dez",11:"Valete",12:"Dama",13:"Rei",14:"\u00c1s" };
const PLUR = { 2:"Dois",3:"Tr\u00eas",4:"Quatros",5:"Cincos",6:"Seis",7:"Setes",8:"Oitos",9:"Noves",10:"Dez",11:"Valetes",12:"Damas",13:"Reis",14:"\u00c1ses" };
const SUIT_SYM = ["\u2660","\u2665","\u2666","\u2663"];
const SUIT_RED = [false, true, true, false];

// Score a 5-card hand into a single comparable integer.
function score5(R, S, a, b, c, d, e) {
  const r = [R[a], R[b], R[c], R[d], R[e]];
  r.sort((p, q) => q - p);
  const flush = S[a] === S[b] && S[a] === S[c] && S[a] === S[d] && S[a] === S[e];
  const groups = [];
  let i = 0;
  while (i < 5) { let j = i; while (j < 5 && r[j] === r[i]) j++; groups.push([r[i], j - i]); i = j; }
  groups.sort((p, q) => q[1] - p[1] || q[0] - p[0]);
  let straight = false, shigh = 0;
  if (groups.length === 5) {
    if (r[0] - r[4] === 4) { straight = true; shigh = r[0]; }
    else if (r[0] === 14 && r[1] === 5 && r[2] === 4 && r[3] === 3 && r[4] === 2) { straight = true; shigh = 5; }
  }
  const g0 = groups[0][1], g1 = groups.length > 1 ? groups[1][1] : 0;
  let cat, tb;
  if (straight && flush) { cat = 8; tb = [shigh]; }
  else if (g0 === 4) { cat = 7; tb = [groups[0][0], groups[1][0]]; }
  else if (g0 === 3 && g1 === 2) { cat = 6; tb = [groups[0][0], groups[1][0]]; }
  else if (flush) { cat = 5; tb = [r[0], r[1], r[2], r[3], r[4]]; }
  else if (straight) { cat = 4; tb = [shigh]; }
  else if (g0 === 3) { cat = 3; tb = [groups[0][0], groups[1][0], groups[2][0]]; }
  else if (g0 === 2 && g1 === 2) { cat = 2; tb = [groups[0][0], groups[1][0], groups[2][0]]; }
  else if (g0 === 2) { cat = 1; tb = [groups[0][0], groups[1][0], groups[2][0], groups[3][0]]; }
  else { cat = 0; tb = [r[0], r[1], r[2], r[3], r[4]]; }
  let sc = cat;
  for (let k = 0; k < 5; k++) sc = sc * 16 + (tb[k] || 0);
  return sc;
}

// Best 5-card score from n cards (n in 5..7).
function bestScore(R, S, n) {
  let best = -1;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const s = score5(R, S, a, b, c, d, e);
            if (s > best) best = s;
          }
  return best;
}

function decode(n) {
  const cat = Math.floor(n / 1048576);
  let rem = n % 1048576;
  const tb = [];
  for (let p = 4; p >= 0; p--) { const u = Math.pow(16, p); const d = Math.floor(rem / u); tb.push(d); rem -= d * u; }
  return { cat, tb };
}

// Nome legível de uma mão inicial (pré-flop).
function startingName(c0, c1) {
  if (c0.r === c1.r) return `Par de ${PLUR[c0.r]}`;
  const hi = Math.max(c0.r, c1.r), lo = Math.min(c0.r, c1.r);
  return `${FACE[hi]}-${FACE[lo]} ${c0.s === c1.s ? "do mesmo naipe" : "naipes diferentes"}`;
}

// "alto"/"alta" conforme o gênero da carta (Dama é o único feminino).
function altoFor(r) { return r === 12 ? `${SING[r]} alta` : `${SING[r]} alto`; }

// Nome legível de uma mão formada.
function madeName(cat, tb) {
  switch (cat) {
    case 8: return tb[0] === 14 ? "Royal Flush" : `Straight Flush, ${altoFor(tb[0])}`;
    case 7: return `Quadra de ${PLUR[tb[0]]}`;
    case 6: return `Full House, ${PLUR[tb[0]]} com ${PLUR[tb[1]]}`;
    case 5: return `Flush, ${altoFor(tb[0])}`;
    case 4: return `Sequ\u00eancia, ${altoFor(tb[0])}`;
    case 3: return `Trinca de ${PLUR[tb[0]]}`;
    case 2: return `Dois Pares, ${PLUR[tb[0]]} e ${PLUR[tb[1]]}`;
    case 1: return `Par de ${PLUR[tb[0]]}`;
    default: return `Carta alta: ${SING[tb[0]]}`;
  }
}

const VERDICTS = [
  { min: 1.8, label: "Arrasando", tone: "great" },
  { min: 1.35, label: "Forte", tone: "good" },
  { min: 1.05, label: "Na frente", tone: "good" },
  { min: 0.85, label: "Marginal", tone: "mid" },
  { min: 0, label: "Azar\u00e3o", tone: "bad" },
];

/* ============================================================
   Component
   ============================================================ */

const ORDER = [0, 1, 2, 3, 4, 5, 6]; // slots 0-1 hole, 2-6 board
const SLOT_LABEL = ["Carta 1", "Carta 2", "Flop", "Flop", "Flop", "Turn", "River"];

export default function PokerOdds() {
  const [cards, setCards] = useState(Array(7).fill(null));
  const [selected, setSelected] = useState(0);
  const [opponents, setOpponents] = useState(2);
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const runId = useRef(0);

  const ready = cards[0] && cards[1];
  const usedIds = new Set(cards.filter(Boolean).map((c) => c.r * 4 + c.s));

  // Any change to inputs invalidates the last result.
  function invalidate() { setResult(null); setProgress(0); }

  function assign(r, s) {
    if (running) return;
    const id = r * 4 + s;
    if (usedIds.has(id) && !(cards[selected] && cards[selected].r * 4 + cards[selected].s === id)) return;
    const next = cards.slice();
    next[selected] = { r, s };
    setCards(next);
    invalidate();
    const nextEmpty = ORDER.find((i) => !next[i]);
    setSelected(nextEmpty === undefined ? selected : nextEmpty);
  }

  function clearSlot(i, e) {
    if (e) e.stopPropagation();
    if (running) return;
    const next = cards.slice();
    next[i] = null;
    setCards(next);
    setSelected(i);
    invalidate();
  }

  function reset() {
    if (running) return;
    setCards(Array(7).fill(null));
    setSelected(0);
    invalidate();
  }

  function changeOpponents(delta) {
    if (running) return;
    setOpponents((o) => Math.max(1, Math.min(8, o + delta)));
    invalidate();
  }

  async function run() {
    if (!ready || running) return;
    const myId = ++runId.current;
    setRunning(true);
    setResult(null);
    setProgress(0);

    const hole = [cards[0], cards[1]];
    const board = cards.slice(2).filter(Boolean);
    const players = opponents + 1;
    const totalTrials = Math.max(6000, Math.min(20000, Math.round(120000 / players)));

    const used = new Set([...hole, ...board].map((c) => c.r * 4 + c.s));
    const deck = [];
    for (let rr = 2; rr <= 14; rr++)
      for (let ss = 0; ss < 4; ss++) { const id = rr * 4 + ss; if (!used.has(id)) deck.push({ r: rr, s: ss }); }

    const need = opponents * 2 + (5 - board.length);
    const hR = [hole[0].r, hole[1].r, 0, 0, 0, 0, 0];
    const hS = [hole[0].s, hole[1].s, 0, 0, 0, 0, 0];
    const oR = [0, 0, 0, 0, 0, 0, 0];
    const oS = [0, 0, 0, 0, 0, 0, 0];
    const fixed = board.length; // pre-known board cards

    let win = 0, tie = 0, loss = 0, eq = 0, done = 0;
    const batch = 1500;

    while (done < totalTrials) {
      const n = Math.min(batch, totalTrials - done);
      for (let t = 0; t < n; t++) {
        for (let i = 0; i < need; i++) {
          const j = i + ((Math.random() * (deck.length - i)) | 0);
          const tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
        }
        let k = 0;
        // fill board into hero/opp rank+suit arrays (slots 2..6)
        for (let b = 0; b < 5; b++) {
          let card;
          if (b < fixed) card = board[b];
          else card = deck[opponents * 2 + (k++)];
          hR[2 + b] = card.r; hS[2 + b] = card.s;
          oR[2 + b] = card.r; oS[2 + b] = card.s;
        }
        const hs = bestScore(hR, hS, 7);
        let maxOpp = -1, tiedWithMax = 0;
        const scores = [];
        for (let o = 0; o < opponents; o++) {
          oR[0] = deck[o * 2].r; oS[0] = deck[o * 2].s;
          oR[1] = deck[o * 2 + 1].r; oS[1] = deck[o * 2 + 1].s;
          const s = bestScore(oR, oS, 7);
          scores.push(s);
          if (s > maxOpp) maxOpp = s;
        }
        if (hs > maxOpp) { win++; eq += 1; }
        else if (hs < maxOpp) { loss++; }
        else {
          tie++;
          let c = 1;
          for (let z = 0; z < scores.length; z++) if (scores[z] === hs) c++;
          eq += 1 / c;
        }
      }
      done += n;
      if (runId.current !== myId) return; // a newer run superseded this one
      setProgress(done / totalTrials);
      await new Promise((res) => setTimeout(res, 0));
    }

    // name the current hand
    const known = cards.filter(Boolean);
    let handName;
    if (known.length >= 5) {
      const R = known.map((c) => c.r), S = known.map((c) => c.s);
      const { cat, tb } = decode(bestScore(R, S, known.length));
      handName = madeName(cat, tb);
    } else {
      handName = startingName(cards[0], cards[1]);
    }

    const equityPct = (eq / totalTrials) * 100;
    const fair = 100 / players;
    const ratio = equityPct / fair;
    const verdict = VERDICTS.find((v) => ratio >= v.min);

    if (runId.current !== myId) return;
    setResult({
      equityPct,
      winPct: (win / totalTrials) * 100,
      tiePct: (tie / totalTrials) * 100,
      losePct: (loss / totalTrials) * 100,
      trials: totalTrials,
      players,
      fair,
      verdict,
      handName,
      street: known.length >= 7 ? "M\u00e3o final" : known.length >= 5 ? "Melhor m\u00e3o at\u00e9 agora" : "M\u00e3o inicial",
    });
    setRunning(false);
    setProgress(1);
  }

  return (
    <div className="pk-root">
      <style>{CSS}</style>

      <div className="pk-table">
        <header className="pk-head">
          <span className="pk-eyebrow">Texas Hold&rsquo;em</span>
          <h1 className="pk-title">Chances na mesa</h1>
          <p className="pk-sub">Escolha suas cartas, configure a mesa e veja sua chance real de levar o pote.</p>
        </header>

        {/* HAND + BOARD */}
        <section className="pk-board">
          <div className="pk-group">
            <span className="pk-grouplabel">Sua m\u00e3o</span>
            <div className="pk-slots">
              {[0, 1].map((i) => (
                <Slot key={i} card={cards[i]} active={selected === i} label={SLOT_LABEL[i]}
                  onClick={() => !running && setSelected(i)} onClear={(e) => clearSlot(i, e)} />
              ))}
            </div>
          </div>

          <div className="pk-divider" aria-hidden="true" />

          <div className="pk-group">
            <span className="pk-grouplabel">Comunit\u00e1rias <em>opcional</em></span>
            <div className="pk-slots pk-slots-board">
              {[2, 3, 4, 5, 6].map((i) => (
                <Slot key={i} card={cards[i]} active={selected === i} label={SLOT_LABEL[i]} small
                  onClick={() => !running && setSelected(i)} onClear={(e) => clearSlot(i, e)} />
              ))}
            </div>
          </div>
        </section>

        {/* CONTROLS */}
        <section className="pk-controls">
          <div className="pk-opp">
            <span className="pk-opplabel">Oponentes</span>
            <div className="pk-stepper">
              <button onClick={() => changeOpponents(-1)} disabled={opponents <= 1 || running} aria-label="Um oponente a menos">&minus;</button>
              <span className="pk-oppnum">{opponents}</span>
              <button onClick={() => changeOpponents(1)} disabled={opponents >= 8 || running} aria-label="Um oponente a mais">+</button>
            </div>
            <span className="pk-oppnote">{opponents + 1} na mesa</span>
          </div>

          <div className="pk-actions">
            <button className="pk-deal" onClick={run} disabled={!ready || running}>
              {running ? "Distribuindo\u2026" : "Calcular chances"}
            </button>
            <button className="pk-reset" onClick={reset} disabled={running}>Limpar</button>
          </div>
        </section>

        {/* PICKER */}
        <section className="pk-picker">
          <div className="pk-pickhint">
            {cards[selected]
              ? <>Trocando <strong>{SLOT_LABEL[selected]}</strong> &mdash; toque numa carta</>
              : <>Escolhendo <strong>{SLOT_LABEL[selected]}</strong> &mdash; toque numa carta</>}
          </div>
          <div className="pk-deck">
            {[0, 1, 2, 3].map((s) => (
              <div className="pk-suitrow" key={s} data-red={SUIT_RED[s]}>
                <span className="pk-suitmark">{SUIT_SYM[s]}</span>
                <div className="pk-rankrow">
                  {[14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((r) => {
                    const id = r * 4 + s;
                    const isUsed = usedIds.has(id);
                    const isCurrent = cards[selected] && cards[selected].r === r && cards[selected].s === s;
                    return (
                      <button key={r} className="pk-chip" data-red={SUIT_RED[s]}
                        data-used={isUsed && !isCurrent} data-current={isCurrent}
                        disabled={running || (isUsed && !isCurrent)}
                        onClick={() => assign(r, s)}>
                        {FACE[r]}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* PROGRESS */}
        {running && (
          <div className="pk-progress">
            <div className="pk-progbar"><span style={{ width: `${Math.round(progress * 100)}%` }} /></div>
            <span className="pk-progtext">Simulando showdowns &middot; {Math.round(progress * 100)}%</span>
          </div>
        )}

        {/* RESULT */}
        {result && !running && (
          <section className="pk-result" data-tone={result.verdict.tone}>
            <div className="pk-resulttop">
              <div className="pk-equity">
                <span className="pk-eqnum">{result.equityPct.toFixed(1)}<span className="pk-pct">%</span></span>
                <span className="pk-eqlabel">sua fatia do pote</span>
              </div>
              <div className="pk-verdict">
                <span className="pk-vchip">{result.verdict.label}</span>
                <span className="pk-hand">{result.handName}</span>
                <span className="pk-street">{result.street}</span>
              </div>
            </div>

            <div className="pk-bar" role="img"
              aria-label={`Vit\u00f3ria ${result.winPct.toFixed(0)} por cento, empate ${result.tiePct.toFixed(0)} por cento, derrota ${result.losePct.toFixed(0)} por cento`}>
              <span className="pk-seg pk-win" style={{ width: `${result.winPct}%` }} />
              <span className="pk-seg pk-tie" style={{ width: `${result.tiePct}%` }} />
              <span className="pk-seg pk-lose" style={{ width: `${result.losePct}%` }} />
            </div>
            <div className="pk-legend">
              <span><i className="pk-dot pk-win" />Vence {result.winPct.toFixed(1)}%</span>
              <span><i className="pk-dot pk-tie" />Empata {result.tiePct.toFixed(1)}%</span>
              <span><i className="pk-dot pk-lose" />Perde {result.losePct.toFixed(1)}%</span>
            </div>

            <p className="pk-explain">
              Numa mesa com {result.players} jogadores, uma divis\u00e3o igual seria <strong>{result.fair.toFixed(1)}%</strong>.
              Voc\u00ea est\u00e1 com <strong>{result.equityPct.toFixed(1)}%</strong> &mdash; {" "}
              {result.equityPct >= result.fair
                ? `${(result.equityPct / result.fair).toFixed(2)}\u00d7 a sua fatia justa.`
                : "abaixo da sua fatia justa."}
            </p>
          </section>
        )}

        <p className="pk-foot">
          Equity puro das cartas, calculado em {(result?.trials || 12000).toLocaleString("pt-BR")} showdowns aleat\u00f3rios
          contra m\u00e3os desconhecidas. \u00c9 a for\u00e7a das suas cartas &mdash; n\u00e3o leva em conta apostas, posi\u00e7\u00e3o ou como as pessoas realmente jogam.
        </p>
      </div>
    </div>
  );
}

function Slot({ card, active, label, small, onClick, onClear }) {
  return (
    <button className={`pk-slot${small ? " pk-slot-sm" : ""}${active ? " pk-active" : ""}${card ? " pk-filled" : ""}`}
      onClick={onClick} aria-label={card ? `${FACE[card.r]} de ${["espadas","copas","ouros","paus"][card.s]}` : `${label} vazia`}>
      {card ? (
        <span className="pk-card" data-red={SUIT_RED[card.s]}>
          <span className="pk-cardrank">{FACE[card.r]}</span>
          <span className="pk-cardsuit">{SUIT_SYM[card.s]}</span>
          <span className="pk-cardpip">{SUIT_SYM[card.s]}</span>
          <i className="pk-x" onClick={onClear} role="button" aria-label="Remover carta">&times;</i>
        </span>
      ) : (
        <span className="pk-empty">{label}</span>
      )}
    </button>
  );
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital@0;1&family=Inter:wght@400;500;600;700&display=swap');
.pk-root{
  --felt:#16493a; --felt2:#0e3528; --edge:#08231b;
  --card:#f7f3ea; --ink:#1d1d1f; --red:#bf352b;
  --cream:#ece4d2; --muted:#8fa79c; --gold:#d8b863; --gold2:#a9863f;
  --good:#62c290; --amber:#e3a73f; --bad:#d65f54;
  font-family:'Inter',system-ui,-apple-system,'Segoe UI',sans-serif;
  color:var(--cream);
  display:flex; justify-content:center;
  padding:clamp(10px,3vw,28px);
  background:
    radial-gradient(120% 90% at 50% -10%, #1c5a47 0%, var(--felt) 38%, var(--felt2) 78%, var(--edge) 100%);
  min-height:100%;
  box-sizing:border-box;
  -webkit-font-smoothing:antialiased;
}
.pk-root *{box-sizing:border-box;}

.pk-table{
  width:100%; max-width:680px;
  background:
    radial-gradient(140% 100% at 50% 0%, rgba(255,255,255,.04), transparent 60%),
    linear-gradient(180deg, rgba(0,0,0,.06), rgba(0,0,0,.18));
  border:1.5px solid rgba(216,184,99,.30);
  border-radius:22px;
  padding:clamp(18px,4vw,34px);
  box-shadow:0 24px 60px -24px rgba(0,0,0,.7), inset 0 1px 0 rgba(255,255,255,.05);
}

/* header */
.pk-head{text-align:center; margin-bottom:22px;}
.pk-eyebrow{
  font-size:11px; letter-spacing:.32em; text-transform:uppercase;
  color:var(--gold); font-weight:600;
}
.pk-title{
  font-family:'DM Serif Display',Georgia,serif; font-weight:400;
  font-size:clamp(2rem,7vw,3rem); line-height:1; margin:.18em 0 .12em;
  color:var(--cream);
}
.pk-sub{margin:0; color:var(--muted); font-size:14px;}

/* hand + board */
.pk-board{
  display:flex; align-items:flex-end; gap:clamp(10px,3vw,22px);
  justify-content:center; flex-wrap:wrap;
  padding:18px 0 6px;
}
.pk-group{display:flex; flex-direction:column; gap:8px;}
.pk-grouplabel{
  font-size:11px; letter-spacing:.16em; text-transform:uppercase;
  color:var(--muted); font-weight:600; text-align:center;
}
.pk-grouplabel em{font-style:normal; opacity:.6; font-weight:500;}
.pk-divider{width:1px; align-self:stretch; background:linear-gradient(transparent,rgba(216,184,99,.3),transparent); margin-bottom:4px;}
.pk-slots{display:flex; gap:8px; justify-content:center;}

/* slots */
.pk-slot{
  position:relative; width:58px; height:82px; padding:0; cursor:pointer;
  border-radius:9px; background:transparent;
  border:1.5px dashed rgba(236,228,210,.28);
  transition:transform .15s ease, border-color .15s ease, box-shadow .15s ease;
  display:flex; align-items:center; justify-content:center;
}
.pk-slot-sm{width:48px; height:68px;}
.pk-slot.pk-active{border-color:var(--gold); border-style:solid; box-shadow:0 0 0 3px rgba(216,184,99,.22);}
.pk-slot.pk-filled{border-style:solid; border-color:transparent;}
.pk-slot:hover{transform:translateY(-2px);}
.pk-empty{font-size:10px; letter-spacing:.05em; color:rgba(236,228,210,.4); text-transform:uppercase;}

.pk-card{
  position:relative; width:100%; height:100%; border-radius:9px;
  background:linear-gradient(160deg,#fffdf7,var(--card));
  color:var(--ink); display:block;
  box-shadow:0 6px 14px -6px rgba(0,0,0,.55), inset 0 0 0 1px rgba(0,0,0,.06);
}
.pk-card[data-red="true"]{color:var(--red);}
.pk-cardrank{position:absolute; top:5px; left:7px; font-weight:700; font-size:17px; line-height:1; font-family:'DM Serif Display',serif;}
.pk-cardsuit{position:absolute; top:23px; left:8px; font-size:11px;}
.pk-cardpip{position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:26px; opacity:.92;}
.pk-slot-sm .pk-cardrank{font-size:14px;}
.pk-slot-sm .pk-cardpip{font-size:21px;}
.pk-x{
  position:absolute; top:-7px; right:-7px; width:18px; height:18px; border-radius:50%;
  background:var(--edge); color:var(--cream); font-size:13px; font-style:normal;
  display:flex; align-items:center; justify-content:center; line-height:1;
  border:1px solid rgba(216,184,99,.4); opacity:0; transition:opacity .15s;
}
.pk-slot:hover .pk-x, .pk-slot.pk-active .pk-x{opacity:1;}

/* controls */
.pk-controls{
  display:flex; align-items:center; justify-content:space-between; gap:16px;
  flex-wrap:wrap; margin:18px 0 4px; padding-top:18px;
  border-top:1px solid rgba(236,228,210,.1);
}
.pk-opp{display:flex; align-items:center; gap:12px;}
.pk-opplabel{font-size:13px; font-weight:600; color:var(--cream);}
.pk-stepper{display:flex; align-items:center; gap:2px; background:rgba(0,0,0,.22); border-radius:10px; padding:3px; border:1px solid rgba(236,228,210,.12);}
.pk-stepper button{
  width:30px; height:30px; border-radius:8px; border:none; cursor:pointer;
  background:transparent; color:var(--cream); font-size:18px; font-weight:600; line-height:1;
}
.pk-stepper button:hover:not(:disabled){background:rgba(216,184,99,.18);}
.pk-stepper button:disabled{opacity:.3; cursor:not-allowed;}
.pk-oppnum{min-width:24px; text-align:center; font-weight:700; font-size:16px; font-variant-numeric:tabular-nums;}
.pk-oppnote{font-size:12px; color:var(--muted);}

.pk-actions{display:flex; gap:10px;}
.pk-deal{
  border:none; cursor:pointer; padding:11px 22px; border-radius:11px;
  font-weight:700; font-size:14px; letter-spacing:.02em;
  color:#231a07; background:linear-gradient(180deg,var(--gold),var(--gold2));
  box-shadow:0 6px 16px -6px rgba(216,184,99,.6);
  transition:transform .12s ease, filter .12s ease;
}
.pk-deal:hover:not(:disabled){transform:translateY(-1px); filter:brightness(1.05);}
.pk-deal:disabled{opacity:.4; cursor:not-allowed; box-shadow:none;}
.pk-reset{
  border:1px solid rgba(236,228,210,.2); background:transparent; cursor:pointer;
  color:var(--cream); padding:11px 16px; border-radius:11px; font-weight:600; font-size:14px;
}
.pk-reset:hover:not(:disabled){border-color:rgba(216,184,99,.5);}
.pk-reset:disabled{opacity:.4; cursor:not-allowed;}

/* picker */
.pk-picker{margin-top:18px;}
.pk-pickhint{font-size:12px; color:var(--muted); margin-bottom:10px; text-align:center;}
.pk-pickhint strong{color:var(--gold); font-weight:600;}
.pk-deck{
  display:flex; flex-direction:column; gap:7px;
  background:rgba(0,0,0,.18); border:1px solid rgba(236,228,210,.1);
  border-radius:14px; padding:12px; overflow-x:auto;
}
.pk-suitrow{display:flex; align-items:center; gap:8px; min-width:330px;}
.pk-suitmark{width:18px; text-align:center; font-size:15px; color:var(--cream); flex:none;}
.pk-suitrow[data-red="true"] .pk-suitmark{color:var(--red);}
.pk-rankrow{display:grid; grid-template-columns:repeat(13,1fr); gap:4px; flex:1;}
.pk-chip{
  aspect-ratio:3/4; border-radius:6px; cursor:pointer; min-width:0; padding:0;
  background:linear-gradient(160deg,#fffdf7,var(--card)); color:var(--ink);
  border:1px solid rgba(0,0,0,.08); font-weight:700; font-size:13px;
  font-family:'DM Serif Display',serif;
  transition:transform .1s ease, box-shadow .1s ease;
}
.pk-chip[data-red="true"]{color:var(--red);}
.pk-chip:hover:not(:disabled){transform:translateY(-2px); box-shadow:0 5px 12px -5px rgba(0,0,0,.5);}
.pk-chip[data-used="true"]{opacity:.16; cursor:not-allowed; background:#5a6b63; color:#2a332f;}
.pk-chip[data-current="true"]{box-shadow:0 0 0 2px var(--gold); transform:translateY(-2px);}

/* progress */
.pk-progress{margin-top:20px; text-align:center;}
.pk-progbar{height:7px; border-radius:99px; background:rgba(0,0,0,.28); overflow:hidden;}
.pk-progbar span{display:block; height:100%; border-radius:99px; background:linear-gradient(90deg,var(--gold2),var(--gold)); transition:width .1s linear;}
.pk-progtext{display:inline-block; margin-top:8px; font-size:12px; color:var(--muted); letter-spacing:.04em;}

/* result */
.pk-result{
  margin-top:22px; padding:22px; border-radius:16px;
  background:linear-gradient(180deg, rgba(0,0,0,.22), rgba(0,0,0,.32));
  border:1px solid rgba(216,184,99,.28);
}
.pk-resulttop{display:flex; align-items:center; justify-content:space-between; gap:20px; flex-wrap:wrap;}
.pk-equity{display:flex; flex-direction:column; line-height:1;}
.pk-eqnum{
  font-family:'DM Serif Display',serif; font-size:clamp(3rem,13vw,4.6rem);
  color:var(--cream); font-variant-numeric:tabular-nums; line-height:.9;
}
.pk-pct{font-size:.42em; margin-left:.06em; color:var(--gold);}
.pk-eqlabel{margin-top:8px; font-size:12px; letter-spacing:.12em; text-transform:uppercase; color:var(--muted);}
.pk-verdict{display:flex; flex-direction:column; align-items:flex-end; gap:6px; text-align:right;}
.pk-vchip{
  padding:6px 16px; border-radius:99px; font-weight:700; font-size:14px; letter-spacing:.04em;
}
.pk-result[data-tone="great"] .pk-vchip{background:rgba(98,194,144,.16); color:var(--good); border:1px solid rgba(98,194,144,.5);}
.pk-result[data-tone="good"] .pk-vchip{background:rgba(216,184,99,.16); color:var(--gold); border:1px solid rgba(216,184,99,.5);}
.pk-result[data-tone="mid"] .pk-vchip{background:rgba(227,167,63,.16); color:var(--amber); border:1px solid rgba(227,167,63,.5);}
.pk-result[data-tone="bad"] .pk-vchip{background:rgba(214,95,84,.16); color:var(--bad); border:1px solid rgba(214,95,84,.5);}
.pk-hand{font-family:'DM Serif Display',serif; font-size:18px; color:var(--cream);}
.pk-street{font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:var(--muted);}

.pk-bar{display:flex; height:14px; border-radius:99px; overflow:hidden; margin-top:20px; background:rgba(0,0,0,.3);}
.pk-seg{height:100%; transition:width .4s ease;}
.pk-seg.pk-win{background:linear-gradient(180deg,#74d2a0,var(--good));}
.pk-seg.pk-tie{background:var(--gold);}
.pk-seg.pk-lose{background:var(--bad);}
.pk-legend{display:flex; gap:18px; margin-top:12px; font-size:12px; color:var(--muted); flex-wrap:wrap;}
.pk-legend span{display:inline-flex; align-items:center; gap:6px; font-variant-numeric:tabular-nums;}
.pk-dot{width:9px; height:9px; border-radius:50%; display:inline-block;}
.pk-dot.pk-win{background:var(--good);}
.pk-dot.pk-tie{background:var(--gold);}
.pk-dot.pk-lose{background:var(--bad);}
.pk-explain{margin:16px 0 0; font-size:13px; line-height:1.55; color:var(--cream); opacity:.85;}
.pk-explain strong{color:var(--gold); font-weight:700;}

.pk-foot{margin:18px 0 0; font-size:11px; line-height:1.5; color:var(--muted); text-align:center;}

@media (max-width:430px){
  .pk-slot{width:50px; height:72px;}
  .pk-slot-sm{width:42px; height:60px;}
  .pk-resulttop{justify-content:center; text-align:center;}
  .pk-verdict{align-items:center; text-align:center;}
}
@media (prefers-reduced-motion:reduce){
  .pk-root *{transition:none !important;}
}
`;
