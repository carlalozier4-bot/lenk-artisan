/* Animations Petit théâtre de cire */
(function () {
  var calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var dejaVu = false;
  try { dejaVu = sessionStorage.getItem("ptc-rideau") === "1"; } catch (e) {}
  var accueil = /^\/(index\.html)?$/.test(location.pathname);
  /* Le lever de rideau : on allume la bougie pour ouvrir la scène (une fois par visite). */
  var BOUGIE = '<svg viewBox="0 0 200 260" aria-hidden="true"><defs><radialGradient id="lvF" cx="50%" cy="75%" r="70%"><stop offset="0" stop-color="#FFF3C4"/><stop offset=".45" stop-color="#FFC95E"/><stop offset=".8" stop-color="#F0782E"/><stop offset="1" stop-color="#C8401E" stop-opacity=".6"/></radialGradient><linearGradient id="lvC" x1="0" x2="1"><stop offset="0" stop-color="#F6E9D2"/><stop offset=".55" stop-color="#E8D3AE"/><stop offset="1" stop-color="#B89B6E"/></linearGradient></defs>' +
    '<ellipse cx="100" cy="248" rx="70" ry="9" fill="rgba(0,0,0,.55)"/><path d="M48 140 L48 228 Q48 246 100 246 Q152 246 152 228 L152 140Z" fill="url(#lvC)"/><ellipse cx="100" cy="140" rx="52" ry="13" fill="#F8EEDC"/>' +
    '<line x1="100" y1="140" x2="100" y2="118" stroke="#2A1A10" stroke-width="3" stroke-linecap="round"/>' +
    '<g class="lv-fumee"><path d="M100 116 C92 100 108 92 100 76 C94 64 104 56 100 44" fill="none" stroke="rgba(230,220,210,.5)" stroke-width="3" stroke-linecap="round"/></g>' +
    '<g transform="translate(100 120)"><g class="lv-flamme"><path d="M0 0 C-12 -12 -11 -32 0 -54 C11 -32 12 -12 0 0Z" fill="url(#lvF)"/><path d="M0 -3 C-6 -10 -5 -22 0 -34 C5 -22 6 -10 0 -3Z" fill="#FFF6DC"/></g></g></svg>';
  if (!calme && !dejaVu && accueil) {
    var ov = document.createElement("div");
    ov.className = "lever";
    ov.innerHTML = '<div class="lever-g"></div><div class="lever-d"></div>' +
      '<div class="lever-texte"><span>Petit théâtre de cire</span><em>présente</em>' +
      '<button class="lv-bougie" type="button" aria-label="Allumer la bougie et lever le rideau">' + BOUGIE + '</button>' +
      '<small class="lv-aide">Touche la mèche pour lever le rideau</small></div>';
    document.body.appendChild(ov);
    document.documentElement.classList.add("rideau-ferme");
    var parti = false;
    var lever = function () {
      if (parti) return; parti = true;
      ov.classList.add("allume");
      setTimeout(function () { ov.classList.add("ouvert"); document.documentElement.classList.remove("rideau-ferme"); }, 1100);
      setTimeout(function () { ov.remove(); }, 3000);
    };
    ov.addEventListener("click", lever);
    setTimeout(lever, 5200);
    try { sessionStorage.setItem("ptc-rideau", "1"); } catch (e) {}
  }

  /* Pluie de petites étoiles et de cœurs après une précommande ou un devis */
  window.PTCconfettis = function () {
    if (calme) return;
    var signes = ["✦", "✧", "♥", "★"], couleurs = ["#F0D9A4", "#D4AF6A", "#E8576B", "#FFF1C8"];
    for (var i = 0; i < 40; i++) {
      var s = document.createElement("span");
      s.className = "confetti";
      s.textContent = signes[i % signes.length];
      s.style.left = Math.random() * 100 + "vw";
      s.style.color = couleurs[i % couleurs.length];
      s.style.fontSize = (12 + Math.random() * 16) + "px";
      s.style.animationDuration = (2.2 + Math.random() * 2) + "s";
      s.style.animationDelay = (Math.random() * .6) + "s";
      document.body.appendChild(s);
      setTimeout(function (el) { el.remove(); }, 5200, s);
    }
  };

  document.addEventListener("DOMContentLoaded", function () {
    var heroImg = document.querySelector(".hero .wrap > img");
    if (heroImg) {
      var halo = document.createElement("div");
      halo.className = "halo";
      heroImg.parentNode.insertBefore(halo, heroImg);
      halo.appendChild(heroImg);
    }
    var hero = document.querySelector(".hero");
    if (hero && !calme) {
      var b = document.createElement("div");
      b.className = "braises";
      for (var i = 0; i < 36; i++) {
        var s = document.createElement("span");
        s.style.left = (8 + Math.random() * 84) + "%";
        s.style.animationDelay = (Math.random() * 9) + "s";
        s.style.animationDuration = (7 + Math.random() * 7) + "s";
        var t = 4 + Math.random() * 7;
        s.style.width = s.style.height = t + "px";
        b.appendChild(s);
      }
      hero.appendChild(b);
    }
    var coeurs = document.querySelector(".coeurs");
    if (coeurs && !calme) {
      for (var k = 0; k < 16; k++) {
        var h = document.createElement("span");
        h.textContent = "♥";
        h.style.left = (Math.random() * 100) + "%";
        h.style.fontSize = (10 + Math.random() * 22) + "px";
        h.style.animationDuration = (9 + Math.random() * 9) + "s";
        h.style.animationDelay = (Math.random() * 10) + "s";
        coeurs.appendChild(h);
      }
    }
    var cibles = document.querySelectorAll(".titre, .affiche > *, .coffret, .accessoire, .mesure-carte, .vitrine, .devis, .acte, .citation, .histoire p, .tuile, .carte-avis, .faq details, .reseaux, .merci-etapes > div, .parfums-dispo");
    cibles.forEach(function (el) {
      el.classList.add("revele");
      var frere = el.parentNode ? Array.prototype.indexOf.call(el.parentNode.children, el) : 0;
      el.style.transitionDelay = Math.min(frere * 0.12, 0.5) + "s";
    });
    if (calme || !("IntersectionObserver" in window)) {
      cibles.forEach(function (el) { el.classList.add("visible"); });
    } else {
      var io = new IntersectionObserver(function (entrees) {
        entrees.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("visible"); io.unobserve(e.target); } });
      }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
      cibles.forEach(function (el) { io.observe(el); });
    }
    if (!calme && window.matchMedia("(hover: hover)").matches) {
      document.querySelectorAll(".visuel, .scene-vedette").forEach(function (c) {
        c.addEventListener("mousemove", function (e) {
          var r = c.getBoundingClientRect();
          var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
          c.style.transform = "perspective(700px) rotateY(" + (x * 10) + "deg) rotateX(" + (-y * 10) + "deg)";
        });
        c.addEventListener("mouseleave", function () { c.style.transform = ""; });
      });
    }
    /* Les bougies des coffrets s'allument quand elles arrivent à l'écran */
    var flammes = document.querySelectorAll(".coffret .bougie-svg, .scene-vedette .bougie-svg");
    if (!calme && "IntersectionObserver" in window) {
      flammes.forEach(function (svg) { svg.classList.add("eteinte"); });
      var io2 = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          var svg = e.target; io2.unobserve(svg);
          setTimeout(function () { svg.classList.remove("eteinte"); svg.classList.add("allumage"); }, 350 + Math.random() * 500);
        });
      }, { threshold: 0.55 });
      flammes.forEach(function (svg) { io2.observe(svg); });
    }
    /* La lumière de scène suit la souris (ordinateur) */
    if (!calme && window.matchMedia("(hover: hover)").matches) {
      var spot = document.createElement("div");
      spot.className = "poursuite";
      document.body.appendChild(spot);
      var cx = innerWidth / 2, cy = innerHeight / 3, tx = cx, ty = cy;
      document.addEventListener("mousemove", function (e) { tx = e.clientX; ty = e.clientY; spot.classList.add("on"); });
      document.addEventListener("mouseleave", function () { spot.classList.remove("on"); });
      (function boucle() {
        cx += (tx - cx) * 0.12; cy += (ty - cy) * 0.12;
        spot.style.transform = "translate(" + (cx - 300) + "px," + (cy - 300) + "px)";
        requestAnimationFrame(boucle);
      })();
    }
    /* Bouton « Précommander » flottant, une fois le haut de page passé */
    var cta = document.querySelector(".cta-flottant");
    if (cta && hero) {
      var maj = function () {
        var bas = hero.getBoundingClientRect().bottom;
        var modalOuverte = document.getElementById("prevenir") && !document.getElementById("prevenir").hidden;
        cta.classList.toggle("visible", bas < 0 && !modalOuverte);
      };
      window.addEventListener("scroll", maj, { passive: true }); maj();
    }
    document.querySelectorAll("[data-s]").forEach(function (sec) {
      if (calme) return;
      new MutationObserver(function () {
        sec.classList.remove("bat"); void sec.offsetWidth; sec.classList.add("bat");
      }).observe(sec, { childList: true });
    });
  });
})();
