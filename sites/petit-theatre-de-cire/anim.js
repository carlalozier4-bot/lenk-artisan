/* Animations Petit théâtre de cire */
(function () {
  var calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var dejaVu = false;
  try { dejaVu = sessionStorage.getItem("ptc-rideau") === "1"; } catch (e) {}
  var accueil = /^\/(index\.html)?$/.test(location.pathname);
  if (!calme && !dejaVu && accueil) {
    var ov = document.createElement("div");
    ov.className = "lever";
    ov.innerHTML = '<div class="lever-g"></div><div class="lever-d"></div>' +
      '<div class="lever-texte"><span>Petit théâtre de cire</span><em>présente</em></div>';
    document.body.appendChild(ov);
    document.documentElement.classList.add("rideau-ferme");
    setTimeout(function () { ov.classList.add("ouvert"); document.documentElement.classList.remove("rideau-ferme"); }, 1300);
    setTimeout(function () { ov.remove(); }, 3000);
    ov.addEventListener("click", function () { ov.classList.add("ouvert"); setTimeout(function () { ov.remove(); }, 900); });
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
