/* The debate at the top of the page. 193 AI agents, one seat each, replayed
   from a recorded session (debate-data.js). It plays on a loop while it is in
   view, resting on the result each time, and can be paused, dragged or jumped
   by stage.
   The project card further down plays just the vote, in the same hall.
   Plain canvas, no libraries. If this never runs, the page still shows the
   result as text. */
(function () {
  "use strict";

  var box = document.querySelector(".debate");
  var data = window.debateData;
  if (!box || !data || !("ResizeObserver" in window) || !("IntersectionObserver" in window)) return;

  function find(q) { return box.querySelector(q); }
  var canvas = find("canvas");
  if (!canvas.getContext("2d")) return;
  var playBtn = find(".debate-play"), countEl = find(".hall-count b"), unitEl = find(".hall-count span");
  var whoEl = find(".debate-who"), wordsEl = find(".debate-words");
  var stageBtns = box.querySelectorAll(".debate-stages button"), slider = find(".debate-slider");

  var N = data.names.length;
  var yes = data.votes.split("y").length - 1, no = data.votes.split("n").length - 1;

  // ---- the clock ----
  // The slider runs from 0 to 6, one step per stage. START is the minute of the
  // recording at which each stage begins.
  var START = [0, 4, 16, 19, 22, 25, 26.5], RESULT = 5, END = 6;
  var UNITS = ["goals stated", "messages", "rival plans", "leaning yes", "votes for", "to " + no];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function stageOf(minute) { var s = 0; while (s < 4 && minute >= START[s + 1]) s++; return s; }
  function minuteAt(x) { var s = Math.min(RESULT, Math.floor(x)); return START[s] + (x - s) * (START[s + 1] - START[s]); }
  function positionOf(minute) { var s = stageOf(minute); return s + (minute - START[s]) / (START[s + 1] - START[s]); }

  // ---- the recording ----
  var messages = [];
  for (var c = 0; c < data.messages.length; c += 8) {
    var code = data.messages.substr(c, 8), to = code.slice(5, 7);
    messages.push({
      at: parseInt(code.slice(0, 3), 36) / 1000,
      from: parseInt(code.slice(3, 5), 36),
      to: to === "zz" ? -1 : parseInt(to, 36),
      refused: code[7] === "3"
    });
  }

  // when each agent first spoke in a stage, and when each stage's count goes up
  var first = [], tally = [];
  for (var s = 0; s < RESULT; s++) { first.push(new Array(N).fill(Infinity)); tally.push([]); }
  messages.forEach(function (m) {
    var s = stageOf(m.at), isFirst = first[s][m.from] === Infinity;
    if (isFirst) first[s][m.from] = m.at;
    var counts = s === 1 || (s < 3 && isFirst) ||
      (s === 3 && isFirst && data.leans[m.from] === "y") || (s === 4 && data.votes[m.from] === "y");
    if (counts) tally[s].push(m.at);
  });
  tally.forEach(function (list) { list.sort(function (a, b) { return a - b; }); });

  function countUpTo(list, minute) {
    var a = 0, b = list.length;
    while (a < b) { var mid = (a + b) >> 1; if (list[mid] <= minute) a = mid + 1; else b = mid; }
    return a;
  }
  var times = messages.map(function (m) { return m.at; });

  // ---- the seats ----
  // Eight curved rows, filled left to right from A to Z. At the end every agent
  // moves to a seat beside those who voted the same way.
  var seats = [], finalSeat = [];
  (function () {
    var ROWS = 8, INNER = 0.4, radii = [], sum = 0, left = N, r;
    for (r = 0; r < ROWS; r++) { radii.push(INNER + (1 - INNER) * r / (ROWS - 1)); sum += radii[r]; }
    var sizes = radii.map(function (rad) { var n = Math.floor(N * rad / sum); left -= n; return n; });
    for (r = ROWS - 1; left > 0; r--, left--) sizes[r]++;
    sizes.forEach(function (n, row) {
      for (var j = 0; j < n; j++) seats.push({ r: radii[row], a: Math.PI * (1 - j / (n - 1)) });
    });
    seats.sort(function (p, q) { return q.a - p.a || q.r - p.r; });

    var order = { y: 0, a: 1, n: 2 };
    data.names.map(function (_, i) { return i; }).sort(function (p, q) {
      return order[data.votes[p]] - order[data.votes[q]] || p - q;
    }).forEach(function (who, seat) { finalSeat[who] = seats[seat]; });
  })();

  // ---- the quotes ----
  // While it plays, each quote stays up for as long as it takes to read, and the
  // clock speeds up or slows down to match. That gives a list of beats.
  var beats = [];
  data.quotes.forEach(function (q, i) {
    if (!q[4]) return;
    var s = stageOf(q[0]), last = beats[beats.length - 1];
    beats.push({
      from: last && last.stage === s ? positionOf(q[0]) : s, stage: s, quote: i,
      seconds: q[3].split(" ").length / 4 + (q[2] < 0 ? 0.6 : 1.1)
    });
  });
  beats.push({ from: RESULT, stage: RESULT, quote: -1, seconds: 2.6 });
  beats.forEach(function (b, i) { b.to = i + 1 < beats.length ? beats[i + 1].from : END; });

  function beatAt(x) { var i = beats.length - 1; while (i > 0 && beats[i].from > x + 1e-6) i--; return beats[i]; }
  function quoteAt(x) {               // the newest quote at this point, for dragging
    var s = Math.floor(x), minute = minuteAt(x), found = -1;
    if (s >= RESULT) return -1;
    data.quotes.forEach(function (q, i) {
      if (stageOf(q[0]) === s && (found < 0 || q[0] <= minute + 0.02)) found = i;
    });
    return found;
  }

  // ---- a hall ----
  // Draws any moment of the debate, stays sharp at any size and follows the
  // theme. moment() says what to draw: x (slider position), quote and hot (the
  // quote on screen and the seat pointed at, or -1), and voteOnly.
  function makeHall(canvas, moment) {
    var g = canvas.getContext("2d"), W = 0, H = 0, ink = {}, spots = [];

    function readColours() {
      var css = getComputedStyle(canvas);
      ink.text = css.getPropertyValue("--text").trim();
      ink.faint = css.getPropertyValue("--text-faint").trim();
      ink.accent = css.getPropertyValue("--accent").trim();
    }

    function curve(p, q, bendX, bendY) {
      g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(bendX, bendY, q[0], q[1]); g.stroke();
    }

    function draw() {
      if (!W) return;
      var now = moment(), x = now.x, shown = now.quote, hot = now.hot;
      var s = Math.min(RESULT, Math.floor(x)), minute = minuteAt(x), i, k;
      var floor = H - 8, R = Math.min(W / 2, floor) * 0.95, size = R * 0.0255;
      var quote = s < RESULT && shown >= 0 ? data.quotes[shown] : null, voice = quote ? quote[1] : -1;
      g.clearRect(0, 0, W, H);

      spots = seats.map(function (from, i) {
        var move = x > RESULT ? ease(clamp((x - RESULT) / 0.75 - (from.a / Math.PI) * 0.2, 0, 1)) : 0, end = finalSeat[i];
        var r = (from.r + (end.r - from.r) * move) * R, a = from.a + (end.a - from.a) * move;
        return [W / 2 + Math.cos(a) * r, floor - Math.sin(a) * r];
      });

      // who has just spoken, and in the talks, to whom
      var glow = new Array(N).fill(0), span = [0.45, 1, 0.55, 0.45, 0.4][s];
      if (s < RESULT) for (k = countUpTo(times, minute) - 1; k >= 0 && messages[k].at > minute - span; k--) {
        var m = messages[k], fresh = 1 - (minute - m.at) / span;
        glow[m.from] = Math.max(glow[m.from], fresh);
        if (s === 1 && m.to >= 0 && k % 5 === 0) {
          var p = spots[m.from], q = spots[m.to];
          g.globalAlpha = 0.5 * fresh; g.lineWidth = 1; g.strokeStyle = m.refused ? ink.faint : ink.text;
          curve(p, q, (p[0] + q[0]) * 0.3 + W * 0.2, (p[1] + q[1]) * 0.3 + H * 0.4);   // bows towards the middle
        }
      }
      if (s === 1) {                    // keep the lines clear of the number
        var fade = g.createRadialGradient(W / 2, floor, R * 0.24, W / 2, floor, R * 0.38);
        fade.addColorStop(0, "#000"); fade.addColorStop(1, "transparent");
        g.globalAlpha = 1; g.globalCompositeOperation = "destination-out"; g.fillStyle = fade;
        g.fillRect(W / 2 - R * 0.4, floor - R * 0.4, R * 0.8, R * 0.4 + 8);
        g.globalCompositeOperation = "source-over";
      }

      for (i = 0; i < N; i++) {
        var spoke = s > 0 || first[0][i] <= minute;
        var lean = !now.voteOnly && (s > 3 || (s === 3 && first[3][i] <= minute)) ? data.leans[i] : "";
        var vote = s > 4 || (s === 4 && first[4][i] <= minute) ? data.votes[i] : "";
        var fill = Math.max(vote ? (vote === "y" ? 1 : 0) : lean === "y" ? 0.38 : 0, 0.85 * glow[i] * (vote === "n" ? 0.4 : 1));
        var picked = i === hot, talking = i === voice;
        g.strokeStyle = g.fillStyle = picked || talking ? ink.accent : ink.text;
        g.beginPath(); g.arc(spots[i][0], spots[i][1], size * (vote === "a" ? 0.6 : 1 + 0.22 * glow[i]), 0, 7);
        if (talking || fill > 0.01) { g.globalAlpha = talking ? 1 : fill; g.fill(); }
        g.globalAlpha = picked || talking || vote === "y" ? 1 : spoke ? 0.5 : 0.26;
        g.lineWidth = picked ? 2 : 1; g.stroke();
      }

      // the two agents in the quote on screen, joined by an arch over the hall
      if (quote && quote[2] >= 0) {
        var a1 = spots[quote[1]], a2 = spots[quote[2]];
        g.globalAlpha = 1; g.lineWidth = 1.5; g.strokeStyle = ink.accent;
        curve(a1, a2, (a1[0] + a2[0]) / 2, Math.min(a1[1], a2[1]) - Math.abs(a1[0] - a2[0]) * 0.55);
        g.beginPath(); g.arc(a2[0], a2[1], size * 1.7, 0, 7); g.stroke();
      }
      g.globalAlpha = 1;
    }

    function seatUnder(e) {
      var r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, best = -1, near = 14;
      spots.forEach(function (p, i) { var d = Math.hypot(p[0] - px, p[1] - py); if (d < near) { near = d; best = i; } });
      return best;
    }

    new ResizeObserver(function () {
      var ratio = clamp(window.devicePixelRatio || 1, 2, 3);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = Math.round(W * ratio); canvas.height = Math.round(H * ratio);
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    }).observe(canvas);
    window.addEventListener("themechange", function () { readColours(); draw(); });
    readColours();

    return { draw: draw, seatUnder: seatUnder };
  }

  // ---- state ----
  var calmQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  var calm = calmQuery.matches;
  var x = calm ? END : 0, playing = false, speed = 0, shown = calm ? -1 : beats[0].quote;
  var hot = -1, onScreen = false, started = calm, hotTimer = 0;
  var frame = 0, then = 0, sinceWords = 0;
  var rest = 0, REST = 5, FADE = 0.4, hallEl = find(".hall");   // seconds on the result between rounds
  var hall = makeHall(canvas, function () { return { x: x, quote: shown, hot: hot }; }), draw = hall.draw;

  function play() {
    var b = beatAt(x);
    speed = (b.to - (shown === b.quote ? b.from : x)) / b.seconds;
    shown = b.quote; playing = true; started = true; hot = -1; endRest();
    render(); wake();
  }
  function pause() { playing = false; endRest(); render(); }
  function goTo(to) { x = clamp(to, 0, END); playing = false; started = true; hot = -1; shown = quoteAt(x); endRest(); render(); draw(); }
  function endRest() { rest = 0; hallEl.style.opacity = ""; }

  // ---- words and controls ----
  function put(el, text) { if (el.textContent !== text) el.textContent = text; }
  function the(i) { return (data.the[i] === "1" ? "the " : "") + data.names[i]; }

  var ICONS = { play: "M8 5v14l11-7z", pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
    again: "M12 5V1.5L7 6.5l5 5v-4a5 5 0 1 1-5 5H4.5A7.5 7.5 0 1 0 12 5z" };

  function render() {
    var s = Math.min(RESULT, Math.floor(x)), q = data.quotes[shown], who, words;
    var count = s === RESULT ? yes : countUpTo(tally[s], minuteAt(x));
    put(countEl, String(count)); put(unitEl, UNITS[s]);

    if (hot >= 0) {
      who = "How it ended";
      words = the(hot) + { y: " voted yes.", n: " voted no.", a: " abstained." }[data.votes[hot]];
      words = words[0].toUpperCase() + words.slice(1);
    } else if (s === RESULT || !q) {
      who = "The result";
      words = "The plan won, and both chip suppliers, the US and China, agreed to it. It took the agents " + messages.length.toLocaleString("en") + " messages.";
    } else {
      who = data.names[q[1]] + (q[2] < 0 ? "" : " to " + the(q[2]));
      words = q[3];
    }
    if (wordsEl.textContent !== words) {
      wordsEl.textContent = words; whoEl.textContent = who;
      if (!calm && wordsEl.animate) wordsEl.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 450, easing: "ease" });
    }

    if (stageBtns[s].getAttribute("aria-pressed") !== "true") {
      stageBtns.forEach(function (b, i) { b.setAttribute("aria-pressed", String(i === s)); });
    }
    slider.value = x;
    slider.style.setProperty("--done", (x / END) * 100 + "%");
    slider.setAttribute("aria-valuetext", stageBtns[s].textContent + ": " + count + " " + UNITS[s]);

    var state = playing ? "pause" : x >= END ? "again" : "play";
    if (playBtn.dataset.state !== state) {
      playBtn.dataset.state = state;
      playBtn.setAttribute("aria-label", { play: "Play", pause: "Pause", again: "Play again" }[state]);
      playBtn.querySelector("path").setAttribute("d", ICONS[state]);
    }
  }

  // ---- the loop: only runs while it is playing and on screen ----
  function tick(now) {
    frame = 0;
    var gap = Math.min(0.05, (now - (then || now)) / 1000); then = now;
    if (!playing || !onScreen) { then = 0; return; }
    if (x >= END) { restOnResult(gap); wake(); return; }
    var b = beatAt(x);
    x += speed * gap;
    if (x >= b.to) {
      x = b.to;
      if (x < END) { b = beatAt(x); shown = b.quote; speed = (b.to - b.from) / b.seconds; }
    }
    draw();                           // the hall moves on every frame, the words and slider need less
    sinceWords += gap;
    if (sinceWords > 0.05 || x >= END || x === b.from) { sinceWords = 0; render(); }
    wake();
  }
  // Between rounds: stay on the result, fade the hall out, start again. It waits
  // while someone is pointing at a seat to see how that country voted.
  function restOnResult(gap) {
    if (hot < 0) rest += gap;
    if (rest > REST) hallEl.style.opacity = "0";
    if (rest > REST + FADE) { x = 0; shown = beats[0].quote; play(); draw(); }
  }
  function wake() { if (playing && onScreen && !frame) frame = requestAnimationFrame(tick); }

  // ---- input ----
  playBtn.addEventListener("click", function () {
    if (playing) return pause();
    if (x >= END) { x = 0; shown = beats[0].quote; }
    play();
  });
  stageBtns.forEach(function (b, i) {
    b.addEventListener("click", function () {
      if (i === RESULT) return goTo(END);
      if (calm) return goTo(i + 0.99);  // no movement: show how that stage ended
      x = i; shown = -1; play(); draw();
    });
  });
  slider.addEventListener("input", function () { goTo(+slider.value); });
  slider.addEventListener("keydown", function (e) {
    var step = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }[e.key];
    if (step) { e.preventDefault(); goTo(x + step); }
  });

  // point at a seat, or tap it, to see how that country voted
  function pick(i) { clearTimeout(hotTimer); if (i !== hot) { hot = i; render(); draw(); } }
  canvas.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse") pick(hall.seatUnder(e)); });
  canvas.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") pick(-1); });
  canvas.addEventListener("pointerup", function (e) {
    if (e.pointerType === "mouse") return;
    pick(hall.seatUnder(e)); hotTimer = setTimeout(function () { pick(-1); }, 3500);
  });

  // ---- when to run ----
  // starts once enough of the hall is in view, rests whenever none of this is on screen
  new IntersectionObserver(function (entries) {
    onScreen = entries[entries.length - 1].isIntersecting; wake();
  }).observe(box);
  var starter = new IntersectionObserver(function (entries) {
    if (entries[entries.length - 1].intersectionRatio < 0.39) return;
    starter.disconnect();
    if (!started) play();
  }, { threshold: 0.4 });
  starter.observe(canvas);

  calmQuery.addEventListener("change", function () { calm = calmQuery.matches; if (calm) { goTo(END); showVote(END); } });

  box.classList.add("is-live");
  render();

  // ---- the project card ----
  // Only the vote: each agent casts its vote, then they sit down together by how
  // they voted. Plays when it scrolls into view, and again when pointed at. It
  // stops by itself in under five seconds, so it needs no controls.
  var card = document.querySelector(".card-hall"), voteX = calm ? END : 4, voteFrame = 0, voteThen = 0, fresh = true;
  var cardHall = card && makeHall(card.querySelector("canvas"), function () { return { x: voteX, quote: -1, hot: -1, voteOnly: true }; });

  function showVote(to) {
    if (!card) return;
    voteX = to;
    put(card.querySelector("b"), String(voteX < RESULT ? countUpTo(tally[4], minuteAt(voteX)) : yes));
    put(card.querySelector("span"), UNITS[voteX < RESULT ? 4 : 5]);
    cardHall.draw();
  }
  function castVotes(now) {
    var gap = Math.min(0.05, (now - (voteThen || now)) / 1000); voteThen = now;
    showVote(Math.min(END, voteX + gap / (voteX < RESULT ? 2.8 : 1.9)));   // 2.8 seconds to vote, 1.9 to sit down
    if (voteX < END) voteFrame = requestAnimationFrame(castVotes); else voteFrame = voteThen = 0;
  }
  function playVote() {
    if (calm || voteFrame) return;
    voteX = 4; voteFrame = requestAnimationFrame(castVotes);
  }

  if (card) {
    showVote(voteX);
    new IntersectionObserver(function (entries) {
      var seen = entries[entries.length - 1].intersectionRatio;
      if (seen >= 0.59 && fresh) { fresh = false; playVote(); }
      if (seen > 0) return;
      cancelAnimationFrame(voteFrame); voteFrame = voteThen = 0;   // out of sight: stop, ready to play again
      fresh = true; if (!calm) showVote(4);
    }, { threshold: [0, 0.6] }).observe(card);
    card.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") playVote(); });
    card.addEventListener("click", playVote);
  }
})();
