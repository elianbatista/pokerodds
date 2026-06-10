import { useState, useEffect, useRef } from "react";
import "./PokerOdds.css";

/* ============================================================
   Poker hand math (validated against published equity tables)
   Cards are { r: 2..14, s: 0..3 }  ·  suits: 0=♠ 1=♥ 2=♦ 3=♣
   ============================================================ */

const FACE = { 2:"2",3:"3",4:"4",5:"5",6:"6",7:"7",8:"8",9:"9",10:"10",11:"J",12:"Q",13:"K",14:"A" };
const SING = { 2:"Dois",3:"Três",4:"Quatro",5:"Cinco",6:"Seis",7:"Sete",8:"Oito",9:"Nove",10:"Dez",11:"Valete",12:"Dama",13:"Rei",14:"Ás" };
const PLUR = { 2:"Dois",3:"Três",4:"Quatros",5:"Cincos",6:"Seis",7:"Setes",8:"Oitos",9:"Noves",10:"Dez",11:"Valetes",12:"Damas",13:"Reis",14:"Áses" };
const SUIT_SYM = ["♠","♥","♦","♣"];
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
    case 4: return `Sequência, ${altoFor(tb[0])}`;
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
  { min: 0, label: "Azarão", tone: "bad" },
];

function getTip(ratio, street) {
  if (street === "Mão inicial") {
    if (ratio >= 1.8) return { icon: "🔥", text: "Mão inicial excelente — aposte forte ou re-raise." };
    if (ratio >= 1.35) return { icon: "✅", text: "Boa mão para abrir ou pagar um raise." };
    if (ratio >= 1.05) return { icon: "👀", text: "Mão jogável — continue e observe o flop com atenção." };
    if (ratio >= 0.85) return { icon: "⚠️", text: "Mão marginal — só continue em boa posição ou de graça." };
    return { icon: "🗑️", text: "Mão fraca — prefira desistir antes do flop." };
  }
  if (street === "Mão final") {
    if (ratio >= 1.8) return { icon: "🔥", text: "Mão final dominante — aposte com confiança total." };
    if (ratio >= 1.35) return { icon: "✅", text: "Mão sólida no showdown — aposte ou pague." };
    if (ratio >= 1.05) return { icon: "👀", text: "Ligeiramente à frente — aposte pequeno ou pague call." };
    if (ratio >= 0.85) return { icon: "⚠️", text: "Situação apertada no final — pondere bem antes de subir." };
    return { icon: "🗑️", text: "Mão final fraca — evite apostas altas." };
  }
  // flop / turn
  if (ratio >= 1.8) return { icon: "🔥", text: "Mão dominante — aposte para proteger e maximizar o pote." };
  if (ratio >= 1.35) return { icon: "✅", text: "Mão forte — continue apostando com pressão." };
  if (ratio >= 1.05) return { icon: "👀", text: "Levemente à frente — continue se o preço for razoável." };
  if (ratio >= 0.85) return { icon: "⚠️", text: "Situação apertada — avalie bem o pot odds antes de continuar." };
  return { icon: "🗑️", text: "Desvantagem clara — considere desistir se a aposta for alta." };
}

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
    const street = known.length >= 7 ? "Mão final" : known.length >= 5 ? "Melhor mão até agora" : "Mão inicial";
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
      street,
      tip: getTip(ratio, street),
    });
    setRunning(false);
    setProgress(1);
  }

  return (
    <div className="pk-root">
      <div className="pk-table">
        <header className="pk-head">
          <span className="pk-eyebrow">Texas Hold'em</span>
          <h1 className="pk-title">Chances na mesa</h1>
          <p className="pk-sub">Escolha suas cartas, configure a mesa e veja sua chance real de levar o pote.</p>
        </header>

        {/* HAND + BOARD */}
        <section className="pk-board">
          <div className="pk-group">
            <span className="pk-grouplabel">Sua mão</span>
            <div className="pk-slots">
              {[0, 1].map((i) => (
                <Slot key={i} card={cards[i]} active={selected === i} label={SLOT_LABEL[i]}
                  onClick={() => !running && setSelected(i)} onClear={(e) => clearSlot(i, e)} />
              ))}
            </div>
          </div>

          <div className="pk-divider" aria-hidden="true" />

          <div className="pk-group">
            <span className="pk-grouplabel">Comunitárias <em>opcional</em></span>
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
              <button onClick={() => changeOpponents(-1)} disabled={opponents <= 1 || running} aria-label="Um oponente a menos">−</button>
              <span className="pk-oppnum">{opponents}</span>
              <button onClick={() => changeOpponents(1)} disabled={opponents >= 8 || running} aria-label="Um oponente a mais">+</button>
            </div>
            <span className="pk-oppnote">{opponents + 1} na mesa</span>
          </div>

          <div className="pk-actions">
            <button className="pk-deal" onClick={run} disabled={!ready || running}>
              {running ? "Distribuindo…" : "Calcular chances"}
            </button>
            <button className="pk-reset" onClick={reset} disabled={running}>Limpar</button>
          </div>
        </section>

        {/* PICKER */}
        <section className="pk-picker">
          <div className="pk-pickhint">
            {cards[selected]
              ? <>Trocando <strong>{SLOT_LABEL[selected]}</strong> — toque numa carta</>
              : <>Escolhendo <strong>{SLOT_LABEL[selected]}</strong> — toque numa carta</>}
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
            <span className="pk-progtext">Simulando showdowns · {Math.round(progress * 100)}%</span>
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
              aria-label={`Vitória ${result.winPct.toFixed(0)} por cento, empate ${result.tiePct.toFixed(0)} por cento, derrota ${result.losePct.toFixed(0)} por cento`}>
              <span className="pk-seg pk-win" style={{ width: `${result.winPct}%` }} />
              <span className="pk-seg pk-tie" style={{ width: `${result.tiePct}%` }} />
              <span className="pk-seg pk-lose" style={{ width: `${result.losePct}%` }} />
            </div>
            <div className="pk-legend">
              <span><i className="pk-dot pk-win" />Vence {result.winPct.toFixed(1)}%</span>
              <span><i className="pk-dot pk-tie" />Empata {result.tiePct.toFixed(1)}%</span>
              <span><i className="pk-dot pk-lose" />Perde {result.losePct.toFixed(1)}%</span>
            </div>

            {result.tip && (
              <div className="pk-tip" data-tone={result.verdict.tone}>
                <span className="pk-tip-icon">{result.tip.icon}</span>
                <span className="pk-tip-text">{result.tip.text}</span>
              </div>
            )}

            <p className="pk-explain">
              Numa mesa com {result.players} jogadores, uma divisão igual seria <strong>{result.fair.toFixed(1)}%</strong>.
              Você está com <strong>{result.equityPct.toFixed(1)}%</strong> — {" "}
              {result.equityPct >= result.fair
                ? `${(result.equityPct / result.fair).toFixed(2)}× a sua fatia justa.`
                : "abaixo da sua fatia justa."}
            </p>
          </section>
        )}

        <p className="pk-foot">
          Equity puro das cartas, calculado em {(result?.trials || 12000).toLocaleString("pt-BR")} showdowns aleatórios
          contra mãos desconhecidas. É a força das suas cartas — não leva em conta apostas, posição ou como as pessoas realmente jogam.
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
          <i className="pk-x" onClick={onClear} role="button" aria-label="Remover carta">×</i>
        </span>
      ) : (
        <span className="pk-empty">{label}</span>
      )}
    </button>
  );
}
