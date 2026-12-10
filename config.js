/* Réglages du site Petit théâtre de cire.
   - reservations : adresse de la boutique LENK OS (précommandes, liste d'attente, devis, stock, paiement Stripe).
   - premiersEnvois : date des premiers envois des précommandes (compteur du haut de page).
   - saintValentin : compteur de la représentation spéciale Rideau rouge.
   - parfums : parfums disponibles pour le duo de fondants et le sur mesure.
   - combinaisons : suggestions proposées dans le formulaire de devis.
   - evenements : catalogue des pièces pour les événements. */
window.PTC = {
  reservations: "https://lenk-artisan.netlify.app/api/boutique?b=petit-theatre-de-cire",
  premiersEnvois: "2026-12-28T09:00:00+01:00",
  premiersEnvoisTexte: "lundi 28 décembre 2026",
  saintValentin: "2027-02-14T00:00:00+01:00",
  coffrets: {
    "rideau-rouge":   { nom: "Rideau rouge",   stock: 6, total: 6 },
    "zeste":          { nom: "Zeste",          stock: 3, total: 3 },
    "brioche-chaude": { nom: "Brioche chaude", stock: 3, total: 3 },
    "hammam-blanc":   { nom: "Hammam blanc",   stock: 3, total: 3 },
    "bruleur":        { nom: "Brûle-parfum",    prix: 14, accessoire: true, stock: 3, total: 3 },
    "eteignoir":      { nom: "Éteignoir",       prix: 9,  accessoire: true, stock: 3, total: 3 },
    "coupelle":       { nom: "Coupelle",        prix: 7,  accessoire: true, stock: 3, total: 3 },
    "duo-fondants":   { nom: "Duo de fondants", prix: 7,  accessoire: true, duo: true, stock: 6, total: 6 }
  },
  parfums: ["Café do Brasil", "Chocolat chaud", "Chocolat noisettes", "Citron vert", "Gingembre confit", "Linge propre",
    "Litchi", "Miel et avoine", "Orange", "Pamplemousse", "Pivoine", "Pure menthe", "Romarin", "Rose ancienne",
    "Rose d'amour", "Savon de Marseille", "Yuzu"],
  combinaisons: ["Chocolat chaud & Orange", "Litchi & Pivoine", "Gingembre confit & Citron vert", "Pure menthe & Romarin",
    "Pamplemousse & Yuzu", "Café do Brasil & Chocolat noisettes", "Chocolat noisettes & Miel et avoine",
    "Rose d'amour & Litchi", "Rose ancienne & Pivoine", "Linge propre & Savon de Marseille", "Orange & Citron vert"],
  evenements: [
    { cle: "mini-bougie", nom: "Mini-bougie cadeau d'invité", prix: "dès 4 € pièce", detail: "Petite bougie moulée, étiquette au prénom ou à la date." },
    { cle: "fondant-invite", nom: "Fondant cadeau d'invité", prix: "dès 2,50 € pièce", detail: "Un fondant parfumé dans un sachet fermé, à poser sur l'assiette." },
    { cle: "centre-table", nom: "Bougie centre de table", prix: "dès 18 €", detail: "Une grande bougie moulée aux couleurs de ton thème." },
    { cle: "bocal", nom: "Bougie en bocal", prix: "sur devis", detail: "Coulée dans un bocal, parfait pour les tables champêtres." },
    { cle: "coffret-temoin", nom: "Coffret témoin ou marraine", prix: "dès 45 €", detail: "Une bougie, deux fondants et une carte personnalisée." }
  ],
  paiementEnLigne: null, /* lu en direct sur la boutique : tant que Stripe n'est pas branché, on propose « Me prévenir ». */
  pseudo: "petit_theatre_de_cire",
  instagram: "https://www.instagram.com/petit_theatre_de_cire/",
  tiktok: "https://www.tiktok.com/@fruitora.stories",
  email: "petittheatredecire@gmail.com",
  retractation: "https://lenk-artisan.netlify.app/retractation?b=petit-theatre-de-cire"
};

document.addEventListener("DOMContentLoaded", function () {
  var c = window.PTC;
  var modal = document.getElementById("prevenir");
  var form = modal && modal.querySelector("form");
  var courant = null;
  var echapper = function (t) { return String(t).replace(/[&<>"]/g, function (x) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[x]; }); };
  function noms(l) { return l.map(function (k) { return c.coffrets[k].nom; }).join(", "); }
  function enAttente(co) { return co.stock <= 0 || c.paiementEnLigne === false; }

  /* Boutons et mention « Épuisé » : plus de décompte affiché. */
  function afficher() {
    document.querySelectorAll("[data-coffret]").forEach(function (a) {
      var co = c.coffrets[a.getAttribute("data-coffret")];
      if (!co) return;
      a.classList.toggle("epuise", co.stock <= 0);
      if (!a.hasAttribute("data-texte")) a.setAttribute("data-texte", a.textContent);
      a.textContent = co.stock <= 0 ? "Prévenez-moi du retour" : a.getAttribute("data-texte");
    });
    document.querySelectorAll("[data-stock]").forEach(function (s) {
      var co = c.coffrets[s.getAttribute("data-stock")];
      if (!co) return;
      s.textContent = co.stock <= 0 ? "Épuisé · liste d'attente ouverte" : "";
      s.classList.toggle("rouge", co.stock <= 0);
      s.hidden = co.stock > 0;
    });
  }
  function appliquerStock(stock) {
    if (!stock) return;
    Object.keys(stock).forEach(function (k) { if (c.coffrets[k]) c.coffrets[k].stock = stock[k]; });
    afficher();
  }
  afficher();
  if (c.reservations) {
    fetch(c.reservations).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.stock) appliquerStock(d.stock);
      if (d && typeof d.paiement_en_ligne === "boolean") c.paiementEnLigne = d.paiement_en_ligne;
    }).catch(function () {});
  }

  /* Listes de parfums (duo de fondants, sur mesure) */
  function remplir(sel, liste, vide) {
    if (!sel) return;
    sel.innerHTML = (vide ? '<option value="">' + vide + "</option>" : "") +
      liste.map(function (p) { return '<option value="' + echapper(p) + '">' + echapper(p) + "</option>"; }).join("");
  }
  if (form) { remplir(form.parfum1, c.parfums, "Choisis un parfum"); remplir(form.parfum2, c.parfums, "Choisis un parfum"); }
  var listeParfums = document.querySelector("[data-liste-parfums]");
  if (listeParfums) listeParfums.innerHTML = c.parfums.map(function (p) { return "<li>" + echapper(p) + "</li>"; }).join("");

  function ouvrir(cle) {
    if (!modal) return;
    var co = c.coffrets[cle]; courant = cle;
    var attente = enAttente(co);
    var fermePaiement = co.stock > 0 && c.paiementEnLigne === false;
    modal.classList.toggle("mode-attente", attente);
    modal.classList.toggle("mode-accessoire", !!co.accessoire);
    modal.classList.toggle("mode-duo", !!co.duo && !attente);
    modal.querySelector("[data-nom]").textContent = co.nom;
    modal.querySelector("[data-titre]").textContent = attente ? (fermePaiement ? "Bientôt en précommande" : "Liste d'attente") : "Précommander";
    modal.querySelector("[data-intro]").textContent = fermePaiement
      ? "Le paiement en ligne ouvre dans quelques jours. Laisse ton e-mail : je te préviens dès que tu peux précommander."
      : attente
        ? "Épuisé pour l'instant. Laisse ton e-mail : je te préviens en premier dès qu'une nouvelle série sort de l'atelier."
        : "Remplis ces quelques lignes, puis règle ta précommande par carte sur la page sécurisée Stripe. Premiers envois à partir du " + c.premiersEnvoisTexte + ".";
    var bloc = form.querySelector("[data-options]");
    if (bloc) {
      bloc.querySelectorAll("label").forEach(function (l) { l.remove(); });
      var dispo = Object.keys(c.coffrets).filter(function (k) { return c.coffrets[k].accessoire && c.coffrets[k].stock > 0; });
      dispo.forEach(function (k) {
        var l = document.createElement("label");
        l.innerHTML = '<input type="checkbox" name="options" value="' + k + '"> ' + echapper(c.coffrets[k].nom) + " (+" + c.coffrets[k].prix + " €)";
        bloc.appendChild(l);
      });
      bloc.hidden = attente || !!co.accessoire || !dispo.length;
    }
    var sel = form.querySelector("[name=quantite]");
    sel.innerHTML = "";
    for (var i = 1; i <= Math.max(1, Math.min(5, co.stock)); i++) { var o = document.createElement("option"); o.value = i; o.textContent = i; sel.appendChild(o); }
    form.querySelector("[data-bouton]").textContent = attente ? "Me prévenir" : "Payer ma précommande";
    form.querySelector("[data-note]").textContent = attente
      ? "Aucun paiement : tu reçois juste un e-mail quand c'est ouvert."
      : "Paiement par carte sur la page sécurisée Stripe. Je ne vois jamais tes données bancaires.";
    form.hidden = false;
    modal.querySelector("[data-merci]").hidden = true;
    modal.querySelector("[data-erreur]").hidden = true;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    setTimeout(function () { var f = form.querySelector("[name=prenom]"); if (f) f.focus(); }, 50);
  }
  function fermer() { if (modal) { modal.hidden = true; document.body.style.overflow = ""; } }

  document.querySelectorAll("[data-coffret]").forEach(function (a) {
    a.addEventListener("click", function (e) { e.preventDefault(); ouvrir(a.getAttribute("data-coffret")); });
  });
  if (modal) {
    modal.addEventListener("click", function (e) { if (e.target === modal || e.target.hasAttribute("data-fermer")) fermer(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") fermer(); });
  }

  function envoyer(donnees) {
    return fetch(c.reservations, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(donnees) })
      .then(function (r) { return r.json(); });
  }

  if (form) form.addEventListener("submit", function (e) {
    e.preventDefault();
    var co = c.coffrets[courant];
    var attente = enAttente(co);
    var erreur = modal.querySelector("[data-erreur]");
    var bouton = form.querySelector("[data-bouton]");
    var message = form.message.value;
    if (co.duo && !attente) {
      if (!form.parfum1.value || !form.parfum2.value) { erreur.textContent = "Choisis les deux parfums de ton duo."; erreur.hidden = false; return; }
      message = "Parfums du duo : " + form.parfum1.value + " + " + form.parfum2.value + (message ? ". " + message : "");
    }
    var donnees = {
      type: attente ? "attente" : "precommande",
      coffret: courant,
      quantite: form.quantite.value,
      prenom: form.prenom.value,
      email: form.email.value,
      pour: co.accessoire ? "" : form.pour.value,
      message: message,
      site_web: form.site_web.value,
      options: attente || co.accessoire ? [] : Array.prototype.map.call(form.querySelectorAll("[name=options]:checked"), function (i) { return i.value; })
    };
    if (!donnees.prenom.trim()) { erreur.textContent = "Indique ton prénom."; erreur.hidden = false; return; }
    bouton.disabled = true; bouton.textContent = "Envoi…"; erreur.hidden = true;
    envoyer(donnees).then(function (d) {
      bouton.disabled = false;
      if (d.ok && d.paiement) { bouton.textContent = "Vers le paiement…"; window.location.href = d.paiement; return; }
      if (d.ok) {
        form.hidden = true; form.reset();
        modal.querySelector("[data-merci]").hidden = false;
        modal.querySelector("[data-merci-texte]").textContent = attente
          ? (co.stock <= 0 ? "Tu es sur la liste d'attente de " + co.nom + ". Je t'écris dès qu'il revient." : "C'est noté : je t'écris dès que tu peux précommander " + co.nom + ".")
          : "Ta précommande " + co.nom + " est notée. Je t'envoie le lien de paiement par e-mail.";
        appliquerStock(d.stock);
        if (window.PTCconfettis) window.PTCconfettis();
      } else if (d.raison === "paiement") {
        c.paiementEnLigne = false; ouvrir(courant);
      } else if (d.raison === "stock") {
        appliquerStock(d.stock); ouvrir(courant);
        erreur.textContent = "Il n'en reste plus assez. Change la quantité, retire un accessoire épuisé ou inscris-toi sur la liste d'attente.";
        erreur.hidden = false;
      } else {
        erreur.textContent = d.raison === "email" ? "L'adresse e-mail ne semble pas valide." : "Un souci est survenu. Réessaie ou écris-moi sur Instagram.";
        erreur.hidden = false; bouton.textContent = "Réessayer";
      }
    }).catch(function () { bouton.disabled = false; bouton.textContent = "Réessayer"; erreur.textContent = "Un souci de connexion. Réessaie ou écris-moi sur Instagram."; erreur.hidden = false; });
  });

  /* Catalogue des événements */
  var cat = document.querySelector("[data-catalogue]");
  if (cat) cat.innerHTML = c.evenements.map(function (x) {
    return '<label class="piece-evt"><input type="checkbox" name="catalogue" value="' + echapper(x.nom) + '"><span class="coche"></span>' +
      "<b>" + echapper(x.nom) + "</b><em>" + echapper(x.prix) + "</em><small>" + echapper(x.detail) + "</small></label>";
  }).join("");

  /* Demande de devis : sur mesure et événements */
  var devis = document.querySelector("[data-devis]");
  if (devis) {
    remplir(devis.combinaison, c.combinaisons.concat(["Un seul parfum (je précise)", "Autre idée (je précise)"]), "Choisis une combinaison");
    var delai = function () { return devis.demande.value === "Événement" ? 28 : 21; };
    var majDevis = function () {
      var evt = devis.demande.value === "Événement";
      devis.classList.toggle("mode-evenement", evt);
      var min = new Date(Date.now() + delai() * 864e5).toISOString().slice(0, 10);
      devis.date.min = min;
      devis.pieces.min = evt ? 20 : 1;
      if (evt && Number(devis.pieces.value) < 20) devis.pieces.value = 20;
    };
    devis.demande.addEventListener("change", majDevis); majDevis();
    document.querySelectorAll("[data-vers-devis]").forEach(function (b) {
      b.addEventListener("click", function () { devis.demande.value = b.getAttribute("data-vers-devis"); majDevis(); });
    });
    devis.addEventListener("submit", function (e) {
      e.preventDefault();
      var err = devis.querySelector("[data-erreur]"), ok = devis.querySelector("[data-ok]"), bt = devis.querySelector("[data-bouton]");
      err.hidden = true; ok.hidden = true;
      var choix = Array.prototype.map.call(devis.querySelectorAll("[name=catalogue]:checked"), function (i) { return i.value; });
      var idee = devis.idee.value.trim();
      var entete = [];
      if (devis.combinaison.value) entete.push("Parfums : " + devis.combinaison.value);
      if (devis.demande.value === "Événement" && choix.length) entete.push("Catalogue : " + choix.join(", "));
      var d = {
        type: "devis", demande: devis.demande.value, occasion: devis.occasion.value, date: devis.date.value,
        pieces: devis.pieces.value, idee: (entete.length ? entete.join(" · ") + (idee ? " — " : "") : "") + idee, budget: devis.budget.value,
        prenom: devis.prenom.value, email: devis.email.value, site_web: devis.site_web.value
      };
      var probleme = "";
      if (!d.prenom.trim()) probleme = "Indique ton prénom.";
      else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) probleme = "L'adresse e-mail ne semble pas valide.";
      else if (!d.idee.trim()) probleme = "Choisis une combinaison ou dis-moi en quelques mots ce que tu imagines.";
      else if (d.demande === "Événement" && Number(d.pieces) < 20) probleme = "Pour un événement, c'est à partir de 20 pièces.";
      else if (d.date && d.date < devis.date.min) probleme = "Il faut compter " + (delai() / 7) + " semaines de délai. Choisis une date plus tard, ou écris-moi sur Instagram si c'est urgent.";
      if (probleme) { err.textContent = probleme; err.hidden = false; return; }
      bt.disabled = true; bt.textContent = "Envoi…";
      envoyer(d).then(function (r) {
        bt.disabled = false; bt.textContent = "Envoyer ma demande";
        if (r.ok) { devis.reset(); majDevis(); ok.textContent = "Merci " + d.prenom + ", ta demande est bien arrivée. Je te réponds par e-mail sous 48 h avec ton devis."; ok.hidden = false; if (window.PTCconfettis) window.PTCconfettis(); }
        else { err.textContent = "Un souci est survenu. Réessaie ou écris-moi sur Instagram."; err.hidden = false; }
      }).catch(function () { bt.disabled = false; bt.textContent = "Envoyer ma demande"; err.textContent = "Un souci de connexion. Réessaie ou écris-moi sur Instagram."; err.hidden = false; });
    });
  }

  /* Compteurs : premiers envois des précommandes (tout le site) et Saint-Valentin (Rideau rouge) */
  function compteur(el, date) {
    if (!el) return;
    var cible = new Date(date).getTime();
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    var tick = function () {
      var d = cible - Date.now();
      if (d <= 0) { el.hidden = true; return; }
      el.querySelector("[data-j]").textContent = Math.floor(d / 864e5);
      el.querySelector("[data-h]").textContent = p(Math.floor(d / 36e5) % 24);
      el.querySelector("[data-m]").textContent = p(Math.floor(d / 6e4) % 60);
      el.querySelector("[data-s]").textContent = p(Math.floor(d / 1e3) % 60);
    };
    tick(); setInterval(tick, 1000);
  }
  compteur(document.getElementById("rebours"), c.premiersEnvois);
  compteur(document.getElementById("rebours-sv"), c.saintValentin);
  document.querySelectorAll("[data-date-envoi]").forEach(function (s) { s.textContent = c.premiersEnvoisTexte; });

  document.querySelectorAll("[data-lien]").forEach(function (a) {
    var cle = a.getAttribute("data-lien");
    if (cle === "email") {
      if (c.email) { a.href = "mailto:" + c.email; if (!a.hasAttribute("data-garder")) a.textContent = c.email; } else { a.style.display = "none"; }
    } else if (cle === "avis") {
      a.href = "https://ig.me/m/" + c.pseudo;
    } else if (c[cle]) { a.href = c[cle]; }
  });
  /* Bouton « Me rétracter » en bas de chaque page (obligatoire depuis le 19 juin 2026). */
  if (c.retractation) {
    document.querySelectorAll("footer nav").forEach(function (nav) {
      if (nav.querySelector("[data-retractation]")) return;
      var a = document.createElement("a");
      a.href = c.retractation; a.textContent = "Me rétracter"; a.setAttribute("data-retractation", "");
      a.target = "_blank"; a.rel = "noopener";
      nav.appendChild(a);
    });
  }
  var an = document.getElementById("annee");
  if (an) an.textContent = new Date().getFullYear();
});
