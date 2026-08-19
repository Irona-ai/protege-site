/* Protégé site behavior. No dependencies, no scroll listeners. */
(function () {
  "use strict";

  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  var reduce = motionQuery.matches;
  /* Toggling the OS setting mid-session used to leave the field, the tilt and
     the reveals in their old mode until a reload. Everything else on the page
     is pure CSS and re-evaluates on its own. */
  var onMotionChange = [];
  motionQuery.addEventListener("change", function (ev) {
    reduce = ev.matches;
    onMotionChange.forEach(function (fn) { try { fn(reduce); } catch (e) {} });
  });

  /* Nav hairline: the sentinel is 96px tall so it stays taller than the
     observer's negative rootMargin. A shorter sentinel can never intersect,
     which leaves the nav stuck in its scrolled state from first paint. */
  var sentinel = document.getElementById("navSentinel");
  var nav = document.querySelector(".nav");
  if (sentinel && nav && "IntersectionObserver" in window) {
    new IntersectionObserver(
      function (entries) {
        nav.classList.toggle("is-stuck", !entries[0].isIntersecting);
      },
      { rootMargin: "-60px 0px 0px 0px" }
    ).observe(sentinel);
  }

  /* Logo marquee: WCAG 2.2.2 wants a real control, not just :hover. */
  var marquee = document.querySelector(".logo-marquee");
  var toggle = document.querySelector("[data-marquee-toggle]");
  if (marquee && toggle) {
    /* The label names the NEXT action, which is a complete affordance on its
       own. aria-pressed alongside it inverts the meaning: a screen reader
       would say "Play, pressed" while the marquee is paused. */
    toggle.addEventListener("click", function () {
      var paused = marquee.classList.toggle("is-paused");
      toggle.textContent = paused ? "Play" : "Pause";
    });
    if (reduce) {
      marquee.classList.add("is-paused");
      toggle.textContent = "Play";
    }
  }

  /* The four-step loop.
     The orbiting nodes are tabs over one panel, so selection, arrow-key
     navigation and the roving tabindex all follow the standard pattern. With
     JS absent every panel is visible (they only carry [hidden] once this
     runs), so the section never ships as four icons and nothing else. */
  var loop = document.querySelector(".loop");
  if (loop) {
    var tabs = [].slice.call(loop.querySelectorAll(".onode"));
    var panes = [].slice.call(loop.querySelectorAll(".lp"));
    var panel = loop.querySelector(".loop-panel");

    function select(n, moveFocus) {
      tabs.forEach(function (t) {
        var on = t.getAttribute("data-step") === String(n);
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        if (on && moveFocus) t.focus();
        if (on && panel) panel.setAttribute("aria-labelledby", t.id);
      });
      panes.forEach(function (p) {
        p.hidden = p.getAttribute("data-step") !== String(n);
      });
    }

    /* Once the reader drives the loop themselves, scroll stops driving it.
       Otherwise a click would be undone by the next scroll event, which reads
       as the control fighting you. */
    var userDrove = false;

    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { userDrove = true; select(t.getAttribute("data-step")); });
      t.addEventListener("keydown", function (ev) {
        var k = ev.key, next = null;
        if (k === "ArrowRight" || k === "ArrowDown") next = (i + 1) % tabs.length;
        else if (k === "ArrowLeft" || k === "ArrowUp") next = (i - 1 + tabs.length) % tabs.length;
        else if (k === "Home") next = 0;
        else if (k === "End") next = tabs.length - 1;
        if (next === null) return;
        ev.preventDefault();
        userDrove = true;
        select(tabs[next].getAttribute("data-step"), true);
      });
    });

    /* Scroll-driven advance. The markers are laid over the pinned stage, one
       per step; a marker fires when it crosses the viewport centre, which is
       what the -50%/-50% rootMargin collapses the root to.

       Gated on the same conditions as the CSS pin, so the two can never
       disagree: wide viewport, motion allowed, markers present. */
    var scroller = loop.closest ? loop.closest(".loopscroll") : null;
    var marks = [].slice.call((scroller || document).querySelectorAll("[data-scroll-step]"));
    var wide = window.matchMedia("(min-width: 900px)");
    var still = window.matchMedia("(prefers-reduced-motion: reduce)");

    if (marks.length && "IntersectionObserver" in window && wide.matches && !still.matches) {
      var io = new IntersectionObserver(function (entries) {
        if (userDrove) return;
        entries.forEach(function (e) {
          if (e.isIntersecting) select(e.target.getAttribute("data-scroll-step"));
        });
      }, { rootMargin: "-50% 0px -50% 0px", threshold: 0 });

      marks.forEach(function (m) { io.observe(m); });
    }
  }

  /* Interactive dot field.
     Ported from the React/GSAP DotGrid behaviour without the libraries: dots
     tint toward heat inside `proximity`, a fast pointer shoves the ones it
     passes, and a click sends a shockwave. Instead of GSAP's inertia plugin
     each dot is a damped spring integrated per frame, which gives the same
     throw-and-settle for a few lines of arithmetic.

     Two things keep it cheap: untinted dots are drawn as ONE path with a
     single fill, and the loop parks itself when every dot is at rest and the
     pointer has left. */
  var canvas = document.querySelector(".hero .field");
  if (canvas && canvas.getContext) {
    var ctx = canvas.getContext("2d", { alpha: true });

    var GAP = 22;          // lattice pitch, css px
    var DOT = 1.6;         // dot radius at rest
    var PROXIMITY = 130;   // tint + shove radius around the pointer
    var SPEED_TRIGGER = 90;
    var MAX_SPEED = 4200;
    var SHOCK_RADIUS = 260;
    var SHOCK_STRENGTH = 6;
    var STIFF = 0.055;     // spring back toward home
    var DAMP = 0.86;       // velocity retained per frame

    var dots = [];         // flat: x, y, ox, oy, vx, vy
    var STRIDE = 6;
    var w = 0, h = 0, dpr = 1, raf = null, live = false;
    var box = { left: 0, top: 0 };   // cached rect: reading it per pointermove
    var parked = false;              // forces a layout flush page-wide
    var tint = new Float32Array(0);  // preallocated, so frame() allocates nothing
    var ptr = { x: -9999, y: -9999, vx: 0, vy: 0, speed: 0, t: 0, lx: 0, ly: 0, inside: false };

    function build() {
      var rect = canvas.getBoundingClientRect();
      box.left = rect.left + window.scrollX;
      box.top = rect.top + window.scrollY;
      w = rect.width; h = rect.height;
      if (!w || !h) return false;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dots.length = 0;
      var cols = Math.floor(w / GAP), rows = Math.floor(h / GAP);
      tint = new Float32Array(cols * rows * 3);   // reused every frame
      var padX = (w - (cols - 1) * GAP) / 2, padY = (h - (rows - 1) * GAP) / 2;
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          dots.push(padX + c * GAP, padY + r * GAP, 0, 0, 0, 0);
        }
      }
      return true;
    }

    function shove(cx, cy, radius, strength, vx, vy) {
      var r2 = radius * radius;
      for (var i = 0; i < dots.length; i += STRIDE) {
        var dx = dots[i] - cx, dy = dots[i + 1] - cy;
        var d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        var d = Math.sqrt(d2) || 0.001;
        var falloff = 1 - d / radius;
        var f = falloff * falloff * strength;
        dots[i + 4] += (dx / d) * f + (vx || 0) * 0.00035 * falloff;
        dots[i + 5] += (dy / d) * f + (vy || 0) * 0.00035 * falloff;
      }
      wake();
    }

    function frame() {
      ctx.clearRect(0, 0, w, h);
      var px = ptr.x, py = ptr.y, prox2 = PROXIMITY * PROXIMITY;
      var moving = false;
      var tn = 0;

      ctx.beginPath();
      for (var i = 0; i < dots.length; i += STRIDE) {
        // damped spring back to the lattice position
        var ox = dots[i + 2], oy = dots[i + 3];
        var vx = (dots[i + 4] - ox * STIFF) * DAMP;
        var vy = (dots[i + 5] - oy * STIFF) * DAMP;
        ox += vx; oy += vy;
        dots[i + 2] = ox; dots[i + 3] = oy; dots[i + 4] = vx; dots[i + 5] = vy;
        if (!moving && (Math.abs(vx) > 0.02 || Math.abs(vy) > 0.02 ||
                        Math.abs(ox) > 0.05 || Math.abs(oy) > 0.05)) moving = true;

        var x = dots[i] + ox, y = dots[i + 1] + oy;
        var ddx = dots[i] - px, ddy = dots[i + 1] - py;
        var d2 = ddx * ddx + ddy * ddy;

        if (ptr.inside && d2 <= prox2 && tn + 3 <= tint.length) {
          tint[tn++] = x; tint[tn++] = y; tint[tn++] = 1 - Math.sqrt(d2) / PROXIMITY;
        } else {
          ctx.moveTo(x + DOT, y);
          ctx.arc(x, y, DOT, 0, 6.2832);
        }
      }
      ctx.fillStyle = "rgba(38,38,38,0.16)";
      ctx.fill();

      for (var k = 0; k < tn; k += 3) {
        var t = tint[k + 2];
        ctx.beginPath();
        ctx.arc(tint[k], tint[k + 1], DOT + t * 1.6, 0, 6.2832);
        ctx.fillStyle = "rgba(250,93,25," + (0.16 + t * 0.72).toFixed(3) + ")";
        ctx.fill();
      }

      return moving || ptr.inside;
    }

    function loop() {
      var busy = frame();
      if (busy) { raf = requestAnimationFrame(loop); }
      else { raf = null; live = false; }
    }

    function wake() {
      if (reduce) { frame(); return; }
      if (!raf) { live = true; raf = requestAnimationFrame(loop); }
    }

    function start() {
      if (!build()) return;
      if (raf) { cancelAnimationFrame(raf); raf = null; }
      frame();
      if (!reduce) wake();
    }

    start();

    if (!reduce && !window.matchMedia("(pointer: coarse)").matches) {
      window.addEventListener("pointermove", function (ev) {
        if (parked) return;          // hero off screen: do no work at all
        var now = ev.timeStamp || performance.now();
        var dt = ptr.t ? now - ptr.t : 16;
        var dx = ev.clientX - ptr.lx, dy = ev.clientY - ptr.ly;
        var vx = (dx / dt) * 1000, vy = (dy / dt) * 1000;
        var speed = Math.hypot(vx, vy);
        if (speed > MAX_SPEED) { var s = MAX_SPEED / speed; vx *= s; vy *= s; speed = MAX_SPEED; }
        if (!ptr.t) {                // first move: record, do not shove
          ptr.t = now; ptr.lx = ev.clientX; ptr.ly = ev.clientY;
          ptr.x = ev.clientX + window.scrollX - box.left;
          ptr.y = ev.clientY + window.scrollY - box.top;
          ptr.inside = ptr.x > -PROXIMITY && ptr.x < w + PROXIMITY &&
                       ptr.y > -PROXIMITY && ptr.y < h + PROXIMITY;
          if (ptr.inside) wake();
          return;
        }
        ptr.t = now; ptr.lx = ev.clientX; ptr.ly = ev.clientY;
        ptr.vx = vx; ptr.vy = vy; ptr.speed = speed;
        ptr.x = ev.clientX + window.scrollX - box.left;
        ptr.y = ev.clientY + window.scrollY - box.top;
        ptr.inside = ptr.x > -PROXIMITY && ptr.x < w + PROXIMITY &&
                     ptr.y > -PROXIMITY && ptr.y < h + PROXIMITY;
        if (ptr.inside && speed > SPEED_TRIGGER) {
          shove(ptr.x, ptr.y, PROXIMITY, 0.55, vx, vy);
        } else if (ptr.inside) wake();
      }, { passive: true });

      window.addEventListener("pointerdown", function (ev) {
        if (parked) return;
        var cx = ev.clientX + window.scrollX - box.left;
        var cy = ev.clientY + window.scrollY - box.top;
        if (cy < -SHOCK_RADIUS || cy > h + SHOCK_RADIUS) return;
        shove(cx, cy, SHOCK_RADIUS, SHOCK_STRENGTH * 0.9, 0, 0);
      }, { passive: true });
    }

    /* ResizeObserver, not a window resize listener: if the hero is laid out at
       zero width when this runs (hidden tab, a collapsed pane, a slow font),
       build() bails and a window resize may never come. The observer fires as
       soon as the box has a real size, so the field always recovers. */
    var rt;
    function reflow() { clearTimeout(rt); rt = setTimeout(start, 150); }
    window.addEventListener("scroll", function () {
      var r = canvas.getBoundingClientRect();
      box.left = r.left + window.scrollX;
      box.top = r.top + window.scrollY;
    }, { passive: true });
    if ("ResizeObserver" in window) {
      new ResizeObserver(reflow).observe(canvas);
    } else {
      window.addEventListener("resize", reflow, { passive: true });
    }
    /* ResizeObserver does not fire when a window moves between a Retina and a
       non-Retina display: the CSS box is unchanged, only the device ratio is,
       so the canvas would stay blurry. */
    try {
      window.matchMedia("(resolution: " + (window.devicePixelRatio || 1) + "dppx)")
        .addEventListener("change", reflow);
    } catch (e) {}

    onMotionChange.push(function (isReduced) {
      if (isReduced) {
        if (raf) { cancelAnimationFrame(raf); raf = null; }
        frame();
      } else if (!parked) { wake(); }
    });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        if (!entries[0].isIntersecting) {
          parked = true;
          if (raf) { cancelAnimationFrame(raf); raf = null; live = false; }
          ptr.inside = false;
        } else {
          parked = false;
          wake();                    // dots may be frozen mid-throw; settle them
        }
      }, { threshold: 0 }).observe(canvas);
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        if (raf) { cancelAnimationFrame(raf); raf = null; live = false; }
      } else if (!parked) {
        wake();
      }
    });
  }

  /* Tilted card.
     The TiltedCard behaviour without motion/react: track the pointer inside
     the figure, convert its offset from centre into rotateX/rotateY, and ease
     toward that target each frame. The spring is a plain lerp, which is
     indistinguishable at these amplitudes and costs nothing. */
  var tiltEl = document.querySelector(".hero-fig");
  if (tiltEl && !reduce && !window.matchMedia("(pointer: coarse)").matches) {
    var AMP = 9;           // max degrees
    var LIFT = 1.014;      // scale on hover
    var cur = { rx: 0, ry: 0, s: 1 };
    var tgt = { rx: 0, ry: 0, s: 1 };
    var tRaf = null;

    function tiltStep() {
      cur.rx += (tgt.rx - cur.rx) * 0.12;
      cur.ry += (tgt.ry - cur.ry) * 0.12;
      cur.s += (tgt.s - cur.s) * 0.12;
      tiltEl.style.willChange = "transform";
      tiltEl.style.transform =
        "perspective(900px) rotateX(" + cur.rx.toFixed(3) + "deg) rotateY(" +
        cur.ry.toFixed(3) + "deg) scale(" + cur.s.toFixed(4) + ")";
      var settled = Math.abs(tgt.rx - cur.rx) < 0.01 && Math.abs(tgt.ry - cur.ry) < 0.01 &&
                    Math.abs(tgt.s - cur.s) < 0.0005;
      if (settled) { tRaf = null; tiltEl.style.willChange = "auto"; }
      else { tRaf = requestAnimationFrame(tiltStep); }
    }
    function tiltWake() { if (!tRaf) tRaf = requestAnimationFrame(tiltStep); }

    tiltEl.addEventListener("pointermove", function (ev) {
      var r = tiltEl.getBoundingClientRect();
      var ox = ev.clientX - r.left - r.width / 2;
      var oy = ev.clientY - r.top - r.height / 2;
      tgt.rx = (oy / (r.height / 2)) * -AMP;
      tgt.ry = (ox / (r.width / 2)) * AMP;
      tgt.s = LIFT;
      tiltWake();
    }, { passive: true });

    function tiltReset() { tgt.rx = 0; tgt.ry = 0; tgt.s = 1; tiltWake(); }
    onMotionChange.push(function (isReduced) {
      if (isReduced) { cur.rx = cur.ry = 0; cur.s = 1; tiltEl.style.transform = ""; }
    });
    tiltEl.addEventListener("pointerleave", tiltReset, { passive: true });
    tiltEl.addEventListener("pointercancel", tiltReset, { passive: true });
    window.addEventListener("blur", tiltReset, { passive: true });
  }

  /* Scroll reveals. */
  var targets = document.querySelectorAll(".reveal");
  if (targets.length && !reduce && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("in");
          io.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    targets.forEach(function (el) {
      io.observe(el);
    });
  } else {
    targets.forEach(function (el) {
      el.classList.add("in");
    });
  }
  /* Last statement on purpose: the head watchdog reads this to decide whether
     site.js finished. Setting it early would satisfy the watchdog even if the
     code that reveals content threw on the way here. */
  window.__protegeReady = true;
})();
