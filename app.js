// Navigation
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const page = document.getElementById('page-' + id);
  if (page) page.classList.add('active');
  const navItem = document.querySelector(`[data-page="${id}"]`);
  if (navItem) navItem.classList.add('active');
  localStorage.setItem('pullup_last_page', id);
  if (id === 'events') {
    renderCalendar();
    if (typeof loadAndRenderTasks === 'function') loadAndRenderTasks().then(() => {
      if (typeof loadAndRenderEvents === 'function') loadAndRenderEvents();
    });
    else if (typeof loadAndRenderEvents === 'function') loadAndRenderEvents();
  }
  if (id === 'finances') {
    // Onglet unique « Finances & Charges » (fusion demandée par Romain le 16/08) :
    // les sections Rapports et Charges s'affichent à la suite, tout au réel Qonto
    renderFinanceAnalyse().catch(console.error);
    if (typeof renderReports === 'function') renderReports().catch(console.error);
    if (typeof loadCharges === 'function') loadCharges();
    ['page-reports', 'page-charges'].forEach(pid => {
      const s = document.getElementById(pid);
      if (s) s.classList.add('active');
    });
  }
  if (id === 'dashboard') { renderDashboardCA().catch(console.error); renderMiniCalendar(); }
  if (id === 'reports') renderReports().catch(console.error);
  if (id === 'leaves') loadAndRenderLeaves();
  if (id === 'flora') loadAndRenderFlora();
  if (id === 'charges' && typeof loadCharges === 'function') loadCharges();
  if (id === 'mileage' && typeof loadMileageCalendar === 'function') loadMileageCalendar();
  if (id === 'devis-requests' && typeof loadDevisRequests === 'function') loadDevisRequests();
  if (id === 'personnel' && typeof loadPersonnelLeaveStats === 'function') loadPersonnelLeaveStats();
  if (id === 'editorial' && typeof loadAndRenderEditorial === 'function') loadAndRenderEditorial();
  if (id === 'improvements' && typeof loadImprovements === 'function') loadImprovements();
  if (id === 'links' && typeof loadAndRenderLinks === 'function') loadAndRenderLinks();
  if (id === 'audit' && typeof loadAuditLog === 'function') loadAuditLog();
  if (id === 'positions' && typeof loadPositionsGoogle === 'function') loadPositionsGoogle();
  if (id === 'acquisition' && typeof loadAcquisition === 'function') loadAcquisition();
  if (id === 'citations' && typeof loadCitationsNap === 'function') loadCitationsNap();
  if (id === 'gposts' && typeof loadPostsGoogle === 'function') loadPostsGoogle();
  if (id === 'a-valider' && typeof avCharger === 'function') avCharger();
  if (id === 'relances' && typeof loadRelancesDevis === 'function') loadRelancesDevis();
  if (id === 'animateurs' && typeof loadAnimateurs === 'function') loadAnimateurs();
  if (id === 'dashboard' && typeof renderAvisBandeau === 'function') renderAvisBandeau();
  if (typeof initChatDrop === 'function') initChatDrop();
}

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', () => {
    showPage(item.dataset.page);
    if (window.innerWidth <= 900) closeSidebar();
  });
});

// ===== RÉORGANISATION DES ONGLETS PAR DRAG & DROP =====
(function initNavDrag() {
  const nav = document.querySelector('.sidebar-nav');
  if (!nav) return;

  // Restaurer l'ordre sauvegardé
  const allPages = [...nav.querySelectorAll('.nav-item')].map(el => el.dataset.page);
  const saved = localStorage.getItem('pullup_nav_order');
  if (saved) {
    try {
      const order = JSON.parse(saved);
      // Si des onglets manquent dans l'ordre sauvegardé, on efface et on repart de zéro
      // 08/12/2026 : un nouvel onglet ne fait plus perdre l'ordre choisi.
      // Les onglets connus reprennent leur place ; un onglet nouveau reste en tête.
      order.forEach(page => {
        const el = nav.querySelector(`[data-page="${page}"]`);
        if (el) nav.appendChild(el);
      });
    } catch(e) {
      localStorage.removeItem('pullup_nav_order');
    }
  }

  let dragEl = null;
  let touchDragEl = null;
  let touchClone = null;
  let holdTimer = null;
  let dragReady = false; // vrai seulement après 2 secondes d'appui

  function saveNavOrder() {
    const order = [...nav.querySelectorAll('.nav-item')].map(el => el.dataset.page);
    localStorage.setItem('pullup_nav_order', JSON.stringify(order));
  }

  function getNavItemAt(y) {
    return [...nav.querySelectorAll('.nav-item')].find(el => {
      if (el === touchDragEl) return false;
      const r = el.getBoundingClientRect();
      return y >= r.top && y <= r.bottom;
    });
  }

  nav.querySelectorAll('.nav-item').forEach(item => {
    // === Desktop : délai 2s avant d'activer le drag ===
    item.setAttribute('draggable', 'false'); // désactivé par défaut

    item.addEventListener('mousedown', () => {
      holdTimer = setTimeout(() => {
        item.setAttribute('draggable', 'true');
        item.style.cursor = 'grab';
      }, 2000);
    });
    item.addEventListener('mouseup', () => {
      clearTimeout(holdTimer);
      // Remettre non-draggable après un court délai
      setTimeout(() => { item.setAttribute('draggable', 'false'); item.style.cursor = ''; }, 300);
    });
    item.addEventListener('mouseleave', () => {
      clearTimeout(holdTimer);
    });

    item.addEventListener('dragstart', e => {
      if (item.getAttribute('draggable') !== 'true') { e.preventDefault(); return; }
      dragEl = item;
      item.style.opacity = '.4';
      e.dataTransfer.effectAllowed = 'move';
    });
    item.addEventListener('dragend', () => {
      dragEl = null;
      item.style.opacity = '';
      item.setAttribute('draggable', 'false');
      item.style.cursor = '';
      nav.querySelectorAll('.nav-item').forEach(i => { i.style.borderTop = ''; i.style.borderBottom = ''; });
      saveNavOrder();
    });
    item.addEventListener('dragover', e => {
      e.preventDefault();
      if (!dragEl || dragEl === item) return;
      const r = item.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      nav.querySelectorAll('.nav-item').forEach(i => { i.style.borderTop = ''; i.style.borderBottom = ''; });
      if (after) { item.style.borderBottom = '2px solid var(--gold)'; }
      else { item.style.borderTop = '2px solid var(--gold)'; }
      if (after) item.after(dragEl); else item.before(dragEl);
    });
    item.addEventListener('dragleave', () => {
      item.style.borderTop = '';
      item.style.borderBottom = '';
    });

    // === Touch : délai 2s avant d'activer le drag ===
    item.addEventListener('touchstart', e => {
      dragReady = false;
      const touch = e.touches[0];
      holdTimer = setTimeout(() => {
        dragReady = true;
        touchDragEl = item;
        // Vibration feedback si dispo
        if (navigator.vibrate) navigator.vibrate(80);
        // Clone visuel
        touchClone = item.cloneNode(true);
        touchClone.style.cssText = `position:fixed;left:0;width:${item.offsetWidth}px;opacity:.9;z-index:9999;background:var(--bg4);border:1px solid var(--gold);border-radius:8px;pointer-events:none;padding:9px 16px;color:var(--gold);font-size:13px;box-shadow:0 4px 20px rgba(0,0,0,.5)`;
        touchClone.style.top = item.getBoundingClientRect().top + 'px';
        document.body.appendChild(touchClone);
        item.style.opacity = '.3';
      }, 2000);
    }, { passive: true });

    item.addEventListener('touchmove', e => {
      if (!dragReady || !touchDragEl) {
        // Pas encore prêt : annuler le timer si l'utilisateur bouge
        clearTimeout(holdTimer);
        return;
      }
      e.preventDefault();
      const y = e.touches[0].clientY;
      if (touchClone) touchClone.style.top = (y - 20) + 'px';
      const target = getNavItemAt(y);
      nav.querySelectorAll('.nav-item').forEach(i => { i.style.borderTop = ''; i.style.borderBottom = ''; });
      if (target) {
        const r = target.getBoundingClientRect();
        if (y > r.top + r.height / 2) { target.style.borderBottom = '2px solid var(--gold)'; target.after(touchDragEl); }
        else { target.style.borderTop = '2px solid var(--gold)'; target.before(touchDragEl); }
      }
    }, { passive: false });

    item.addEventListener('touchend', () => {
      clearTimeout(holdTimer);
      if (!touchDragEl) return;
      touchDragEl.style.opacity = '';
      if (touchClone) { touchClone.remove(); touchClone = null; }
      nav.querySelectorAll('.nav-item').forEach(i => { i.style.borderTop = ''; i.style.borderBottom = ''; });
      if (dragReady) saveNavOrder();
      touchDragEl = null;
      dragReady = false;
    });
  });
})();

// Sidebar mobile
const menuBtn = document.getElementById('menuBtn');
const sidebar = document.getElementById('sidebar');
menuBtn.addEventListener('click', () => sidebar.classList.toggle('open'));
function closeSidebar() { sidebar.classList.remove('open'); }
// Ouvre le menu au démarrage sur mobile
if (window.innerWidth <= 900) sidebar.classList.add('open');

// Date
const d = new Date();
const dateEl = document.getElementById('currentDate');
if (dateEl) dateEl.textContent = d.toLocaleDateString('fr-FR', { weekday:'long', day:'numeric', month:'long', year:'numeric' });

// Tabs
function switchTab(btn, contentId) {
  const parent = btn.closest('.page') || btn.closest('.card') || document.body;
  parent.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  parent.querySelectorAll('.tab-content').forEach(tc => tc.classList.remove('active'));
  btn.classList.add('active');
  const tc = document.getElementById(contentId);
  if (tc) tc.classList.add('active');
}

// Modals
function openModal(id) {
  const el = document.getElementById('modal-' + id);
  if (el) el.classList.add('open');
}
function closeModal(id) {
  const el = document.getElementById('modal-' + id);
  if (el) el.classList.remove('open');
}
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.classList.remove('open'); });
});

// Event detail panel
function openEventDetail() {
  document.getElementById('eventDetailPanel').classList.add('open');
}
function closeEventDetail() {
  document.getElementById('eventDetailPanel').classList.remove('open');
}

// Toast
function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2800);
}

// Copy mail
function copyMail(btn) {
  const preview = btn.previousElementSibling.textContent;
  navigator.clipboard.writeText(preview).catch(() => {});
  btn.textContent = '✅ COPIÉ !';
  btn.classList.add('copied');
  setTimeout(() => { btn.textContent = '📋 COPIER LE TEXTE'; btn.classList.remove('copied'); }, 2000);
  showToast('Texte copié dans le presse-papier');
}

// Copy link
function copyLink(url) {
  navigator.clipboard.writeText(url).catch(() => {});
  showToast('Lien copié dans le presse-papier');
}

// Calendar
const calState = { year: new Date().getFullYear(), month: new Date().getMonth() };

function renderCalendar() {
  const wrap = document.getElementById('calendarWrap');
  if (!wrap) return;
  wrap.innerHTML = '';
  const { year, month } = calState;
  const now = new Date();
  const monthNames = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

  let html = `<div class="cal-header">
    <div class="cal-month-nav">
      <button class="btn-icon" onclick="calNav(-1)">‹</button>
      <h3>${monthNames[month]} ${year}</h3>
      <button class="btn-icon" onclick="calNav(1)">›</button>
    </div>
  </div>`;
  html += '<div class="cal-grid">';
  ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].forEach(d => html += `<div class="cal-day-name">${d}</div>`);

  const firstDay = new Date(year, month, 1).getDay();
  const offset = (firstDay === 0) ? 6 : firstDay - 1;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevDays = new Date(year, month, 0).getDate();

  for (let i = offset - 1; i >= 0; i--) {
    html += `<div class="cal-cell other-month"><div class="cal-num">${prevDays - i}</div></div>`;
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday = d === now.getDate() && month === now.getMonth() && year === now.getFullYear();
    const cellDate = new Date(year, month, d);
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const evts = (window.calendarEvents || []).filter(e => {
      if (!e.event_date) return false;
      const [sy, sm, sd] = e.event_date.split('-').map(Number);
      const start = new Date(sy, sm - 1, sd);
      let end = start;
      if (e.end_date) {
        const [ey, em, ed] = e.end_date.split('-').map(Number);
        end = new Date(ey, em - 1, ed);
      }
      return cellDate >= start && cellDate <= end;
    });
    html += `<div class="cal-cell${isToday ? ' today' : ''}" onclick="calAddEvent('${dateStr}')" title="Cliquer pour ajouter un événement"><div class="cal-num">${d}</div>${evts.map(e => {
      const c = typeof eventColor === 'function' ? eventColor(e) : (typeof clientColor === 'function' ? clientColor(e.client || e.name) : { bg:'var(--gold)', border:'var(--gold)', text:'#000' });
      return `<div class="cal-event" style="background:${c.bg};border-left:3px solid ${c.border};color:${c.text}" title="${e.client||e.name||''} — cliquer pour modifier" onclick="event.stopPropagation();openEventDetailById('${e.id}')">${e.name}</div>`;
    }).join('')}</div>`;
  }
  const remaining = 42 - offset - daysInMonth;
  for (let d = 1; d <= remaining; d++) {
    html += `<div class="cal-cell other-month"><div class="cal-num">${d}</div></div>`;
  }
  html += '</div>';
  wrap.innerHTML = html;
}

// Clic sur une case du calendrier : ouvre « Nouvel événement » avec la date déjà remplie
function calAddEvent(dateStr) {
  const form = document.getElementById('form-newEvent');
  if (form) {
    form.reset();
    const champ = form.querySelector('[name=event_date]');
    if (champ) champ.value = dateStr;
  }
  openModal('newEvent');
}

function calNav(dir) {
  calState.month += dir;
  if (calState.month > 11) { calState.month = 0; calState.year++; }
  if (calState.month < 0) { calState.month = 11; calState.year--; }
  renderCalendar();
}

function renderMiniCalendar() {
  const wrap = document.getElementById('dash-mini-cal');
  if (!wrap) return;
  const now = new Date();
  const year = now.getFullYear(), month = now.getMonth();
  const monthNames = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();
  const offset = firstDay === 0 ? 6 : firstDay - 1;
  const prevDays = new Date(year, month, 0).getDate();

  let html = `<div style="text-align:center;font-weight:700;color:var(--gold);margin-bottom:10px;font-size:.9rem">${monthNames[month]} ${year}</div>`;
  html += '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;font-size:.72rem">';
  ['L','M','M','J','V','S','D'].forEach(d => html += `<div style="text-align:center;color:var(--text2);padding:3px 0;font-weight:600">${d}</div>`);

  for (let i = offset - 1; i >= 0; i--) {
    html += `<div style="text-align:center;color:var(--text2);opacity:.3;padding:4px 2px">${prevDays - i}</div>`;
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday = d === now.getDate();
    const cellDate = new Date(year, month, d);
    const evts = (window.calendarEvents || []).filter(e => {
      if (!e.event_date) return false;
      const [sy, sm, sd] = e.event_date.split('-').map(Number);
      const start = new Date(sy, sm - 1, sd);
      const end = e.end_date ? (() => { const [ey,em,ed]=e.end_date.split('-').map(Number); return new Date(ey,em-1,ed); })() : start;
      return cellDate >= start && cellDate <= end;
    });
    const dots = evts.slice(0,3).map(e => {
      const c = typeof eventColor === 'function' ? eventColor(e) : { border: 'var(--gold)' };
      return `<span style="display:inline-block;width:5px;height:5px;border-radius:50%;background:${c.border};margin:0 1px"></span>`;
    }).join('');
    const todayStyle = isToday ? 'background:var(--gold);color:#000;border-radius:50%;font-weight:700;' : '';
    const hasEvt = evts.length > 0 ? 'color:var(--text);' : 'color:var(--text2);';
    html += `<div style="text-align:center;padding:3px 2px;${todayStyle}${!isToday ? hasEvt : ''}">
      <div>${d}</div>${dots ? `<div style="margin-top:1px">${dots}</div>` : ''}
    </div>`;
  }
  const remaining = 42 - offset - daysInMonth;
  for (let d = 1; d <= remaining; d++) {
    html += `<div style="text-align:center;color:var(--text2);opacity:.3;padding:4px 2px">${d}</div>`;
  }
  html += '</div>';
  wrap.innerHTML = html;
}

// AI Assistant
const aiResponses = {
  mail: `Bonjour,

Nous avons eu le plaisir d'échanger avec vous lors du Salon du CSE à la Nordev et nous vous remercions pour ce moment.
Nous revenons vers vous concernant votre projet de [ex : Arbre de Noël / Team building / Soirée d'entreprise].

Nous serions ravis de vous accompagner sur cette prestation et de vous proposer une formule adaptée à vos attentes, à votre budget ainsi qu'à vos contraintes logistiques.

Afin d'avancer, nous pouvons :
– organiser un échange rapide par téléphone
– fixer un rendez-vous
– ou vous transmettre directement une proposition détaillée

Vous trouverez en fin de mail quelques vidéos de nos réalisations similaires :

Team building :
https://www.youtube.com/watch?v=UZ2BUXB7fwQ
https://youtu.be/ZLohkAyWL4I
https://youtu.be/Rmqa9AVUDK0

Bien cordialement,

Romain Capdepont — Président
Pull Up Événements — SAS
147 Bis. Rte Gabriel Macé, 97490 Sainte-Clotilde`,

  devis: `DEVIS — Animation galerie commerciale

Pull Up Événements
📧 contact@pullup-evenements.fr

CLIENT : [Nom société]
DATE : [Date]
DURÉE : 4 heures
PUBLIC : ~200 personnes

━━━━━━━━━━━━━━━━━━━━━━━━━━
PRESTATIONS                    MONTANT
━━━━━━━━━━━━━━━━━━━━━━━━━━
Animation micro + animateur      400 €
Sonorisation portable             150 €
Jeux interactifs public           200 €
Installation / démontage          100 €
Déplacement                        50 €
━━━━━━━━━━━━━━━━━━━━━━━━━━
TOTAL HT                         900 €
TVA 20%                          180 €
TOTAL TTC                      1 080 €
━━━━━━━━━━━━━━━━━━━━━━━━━━
Validité : 30 jours`,

  checklist: `✅ CHECKLIST ARCHERY TAG — EXTÉRIEUR

📋 J-7 :
□ Confirmation client et nombre participants
□ Vérification terrain / superficie disponible
□ Contrôle état des arcs (20 arcs)
□ Contrôle flèches mousses (150 pièces min.)
□ Réservation véhicule de transport
□ Envoi ordre de mission à l'équipe

📋 J-1 :
□ Chargement matériel dans le véhicule
□ Impression plan terrain et brief équipe
□ Confirmation horaires avec le client
□ Vérification météo

📋 JOUR J — Montage (J-2h) :
□ Délimitation terrain avec filets
□ Installation zones d'équipes
□ Briefing sécurité participants
□ Test équipements

📋 PENDANT :
□ Respect règles de sécurité
□ Animation tournoi en équipes
□ Photos/vidéos pour réseaux

📋 DÉMONTAGE :
□ Récupération tous les arcs
□ Comptage flèches
□ Chargement véhicule
□ Rapport fin d'animation`,

  facebook: `🎉 Pull Up Événements — Animation Archery Tag !

Vous cherchez une activité originale pour fédérer vos équipes ou dynamiser votre événement ? 🏹

Nous avons organisé une session Archery Tag pour [CLIENT] et le bilan est incroyable !

✅ 80 participants
✅ 4h d'animation non-stop
✅ 100% des participants satisfaits

L'Archery Tag, c'est le mélange parfait entre le tir à l'arc et le paintball — sans douleur, avec 100% d'adrénaline ! 💥

📩 Contactez-nous pour un devis gratuit !
🌐 www.pullup-evenements.fr

#PullUpÉvénements #ArcheryTag #TeamBuilding #Animation #Événementiel #Lyon`,

  instagram: `🏹 Une soirée qui marquera les esprits !

Archery Tag avec [CLIENT] × Pull Up Événements ✨

80 guerriers. 4h d'intensité. Des souvenirs inoubliables. 🔥

📩 DM pour un devis

#pullup #archery #teambuilding #evenement #lyon #animation #corporate #event #fun`,

  conducteur: `🎬 CONDUCTEUR ÉVÉNEMENTIEL
Soirée d'entreprise — 150 personnes

━━━━━━━━━━━━━━━━
TIMING DÉTAILLÉ
━━━━━━━━━━━━━━━━
14h00 — Arrivée équipe Pull Up
14h30 — Montage sonorisation & éclairages
16h00 — Test son et lumières
16h30 — Briefing équipe complète
17h30 — Accueil traiteur
18h00 — Ouverture portes, accueil guests
18h30 — Mot de bienvenue dirigeant
18h45 — Cocktail dinatoire
20h00 — Discours officiels
20h30 — Animation / spectacle
21h30 — Remise de récompenses
22h00 — Soirée dansante (DJ)
00h00 — Fin officielle
00h30 — Début démontage`,

  reunion: `📅 ORDRE DU JOUR — Réunion hebdo Pull Up

Date : [DATE] à [HEURE]
Lieu : Bureau Pull Up / Visio
Participants : Romain, Ketsia, Flora, Gloria

━━━━━━━━━━━━━━━━━━━━━━
1. POINT OPÉRATIONNEL (15 min)
   • Événements de la semaine
   • Avancement tâches en cours
   • Problèmes rencontrés

2. COMMERCIAL (10 min)
   • Devis envoyés et relances
   • Nouveaux prospects
   • Objectifs du mois

3. PLANNING (10 min)
   • Événements à venir
   • Répartition des équipes
   • Besoins matériels

4. DIVERS (5 min)
   • Points RH
   • Suggestions équipe
   • Next steps

━━━━━━━━━━━━━━━━━━━━━━
Prochain RDV : [DATE+7]`,

  default: `Je suis l'IA Pull Up. Je peux vous aider à rédiger des mails professionnels, générer des devis, créer des checklists, préparer des conducteurs événementiels et bien plus encore.

Essayez les boutons d'actions rapides à gauche ou posez-moi directement votre question ! 🚀`
};

function getAIResponse(msg) {
  const m = msg.toLowerCase();
  if (m.includes('mail') || m.includes('relance') || m.includes('email')) return aiResponses.mail;
  if (m.includes('devis') || m.includes('facture') || m.includes('tarif')) return aiResponses.devis;
  if (m.includes('checklist') || m.includes('archery') || m.includes('liste')) return aiResponses.checklist;
  if (m.includes('facebook') || m.includes('fb')) return aiResponses.facebook;
  if (m.includes('instagram') || m.includes('insta')) return aiResponses.instagram;
  if (m.includes('conducteur') || m.includes('timing') || m.includes('planning')) return aiResponses.conducteur;
  if (m.includes('réunion') || m.includes('meeting') || m.includes('ordre du jour')) return aiResponses.reunion;
  if (m.includes('compte rendu') || m.includes('rapport')) return `📋 COMPTE RENDU — [NOM ÉVÉNEMENT]\n\nDate : [DATE]\nLieu : [ADRESSE]\nOrganisateur : Pull Up Événements\nClient : [CLIENT]\n\n1. DÉROULEMENT\nL'événement s'est tenu de [HEURE_DEBUT] à [HEURE_FIN] dans les meilleures conditions. [NOMBRE] participants étaient présents.\n\n2. POINTS POSITIFS\n• Bonne ambiance générale\n• Prestataires ponctuels\n• Matériel fonctionnel\n\n3. POINTS D'AMÉLIORATION\n• [À COMPLÉTER]\n\n4. CONCLUSION\nL'événement a été une réussite. Nous remercions [CLIENT] pour sa confiance.`;
  return aiResponses.default;
}

function sendAIPrompt(prompt) {
  showPage('ai');
  setTimeout(() => {
    addAIMsg(prompt, 'user');
    setTimeout(() => addAIMsg(getAIResponse(prompt), 'assistant'), 600);
  }, 100);
}

function addAIMsg(text, role) {
  const container = document.getElementById('aiMessages');
  if (!container) return;
  const div = document.createElement('div');
  div.className = `ai-msg ${role}`;
  div.innerHTML = role === 'user'
    ? `<div class="ai-bubble">${text}</div><div class="ai-avatar">👤</div>`
    : `<div class="ai-avatar">🤖</div><div class="ai-bubble" style="white-space:pre-line">${text}</div>`;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function sendAIMessage() {
  const input = document.getElementById('aiInput');
  const msg = input.value.trim();
  if (!msg) return;
  addAIMsg(msg, 'user');
  input.value = '';
  setTimeout(() => addAIMsg(getAIResponse(msg), 'assistant'), 700);
}

document.getElementById('aiInput')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') sendAIMessage();
});

// Kanban drag & drop
let dragging = null;
document.querySelectorAll('.kanban-card').forEach(card => {
  card.addEventListener('dragstart', () => { dragging = card; card.style.opacity = '.4'; });
  card.addEventListener('dragend', () => { dragging = null; card.style.opacity = '1'; });
});
document.querySelectorAll('.kanban-cards').forEach(col => {
  col.addEventListener('dragover', e => e.preventDefault());
  col.addEventListener('drop', () => {
    if (dragging) { col.appendChild(dragging); showToast('Tâche déplacée'); }
  });
});

// Global search
document.querySelector('.topbar-search input')?.addEventListener('input', function() {
  const val = this.value.toLowerCase().trim();
  if (!val) return;
  const pages = { 'événement': 'events', 'tâche': 'tasks', 'message': 'messages', 'finance': 'finances', 'facture': 'finances', 'devis': 'finances', 'client': 'crm', 'fournisseur': 'suppliers', 'matériel': 'inventory', 'personnel': 'personnel', 'km': 'mileage', 'ia': 'ai', 'rapport': 'reports', 'position': 'positions', 'google': 'positions', 'seo': 'positions' };
  for (const [keyword, page] of Object.entries(pages)) {
    if (val.includes(keyword)) { showPage(page); this.value = ''; return; }
  }
});

// ─── Finance Analyse ───────────────────────────────────────────────────────────
// (Les anciens tableaux statiques FINANCE_2025/FINANCE_2026 ont été supprimés le 16/08/2026 :
//  tout vient désormais de banque_factures, banque_transactions et finance_monthly.)

const MNAMES_FR = ['','Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'];
let CHARGES_FIXES_MOIS = 6432;   // mis à jour dynamiquement depuis Supabase
let CHARGES_VARS_MOIS  = 2985;
let OBJECTIF_CA_ANNUEL = CHARGES_FIXES_MOIS * 12;

function fmt(n) {
  return n > 0 ? n.toLocaleString('fr-FR') + ' €' : '—';
}

// Factures d'années précédentes dont l'ÉVÉNEMENT a eu lieu en 2026 (facturation anticipée) :
// numéro → mois 2026 de l'événement. MIO F-2025-093 = services aux Portois, réalisé en janvier 2026.
const FACTURES_ANTERIEURES_EVENEMENT_2026 = { 'F-2025-093': 1 };

// Factures 2026 émises AVANT leur prestation : numéro → mois réel de l'événement (l'inverse du cas
// habituel « je facture le lendemain »). Insee ×6 du 06/08 = soirée des 60 ans du 3 SEPTEMBRE 2026
// (précision Romain 23/08) → leur CA compte en septembre, pas en août.
const FACTURES_PRESTATION_DECALEE_2026 = {
  'F-2026-056': 9, 'F-2026-057': 9, 'F-2026-058': 9, 'F-2026-059': 9, 'F-2026-060': 9, 'F-2026-061': 9
};

// Impôts payés en 2026 qui concernent l'exercice 2025 (ou avant) — validé transaction par transaction
// avec Romain le 23/08/2026 : TVA déc. 2025 (4 000 €), DRFIP janv./mars (880,52 €), saisie administrative
// (700 €), avis de mise en recouvrement du 27/04 (995 €), Teledec liasse 2025 (118,80 €), IS 52 €,
// solde annuel de TVA CA12 (6 706 €). Restent « exercice 2026 » : CFE 693 € et acompte TVA 10 293 €.
const IMPOTS_EXERCICE_PRECEDENT = new Set([
  'sas-capdepont-romain-3520-1-transaction-019bb62a-3b31-75ad-b178-4bec9e-cee22a',
  'sas-capdepont-romain-3520-1-transaction-019bfe3d-f1f9-741f-be4a-3ec2ec-dabdb7',
  'sas-capdepont-romain-3520-1-transaction-019bfeff-df08-71a5-b17e-f280f0-0d91ea',
  'pull-up-evenements-7698-1-transaction-019caee3-0260-7385-8711-988877-be824f',
  'pull-up-evenements-7698-1-transaction-019d9ab2-df00-7ccb-aed9-996cb8-728894',
  'pull-up-evenements-7698-1-transaction-019dcd7c-5500-74c1-91a6-b635ff-a273f8',
  'pull-up-evenements-7698-1-transaction-019dcda2-eae9-78d8-a525-2a28b9-905752',
  'pull-up-evenements-7698-1-transaction-019dcd80-93f6-73da-bfba-64b4ad-1a6b00',
  'pull-up-evenements-7698-1-transaction-019dcd80-282f-733d-9890-7114f2-addcc4',
  'pull-up-evenements-7698-1-transaction-019dcd98-7f65-774d-af38-15beb9-64d082',
  'pull-up-evenements-7698-1-transaction-019e2a39-a046-7671-869b-9e36ec-8671dc',
  'pull-up-evenements-7698-1-transaction-019e81da-accb-78d1-8de6-6e7f48-9c4bdc',
  'pull-up-evenements-7698-1-transaction-019f267f-6ec1-77d9-a5b7-a712fa-a3d297'
]);

// Un impôt payé l'année N concerne-t-il l'exercice précédent ? Liste validée ci-dessus + deux règles
// génériques pour les paiements futurs : la TVA de décembre payée en janvier (réf TVA-12AAAA) et le
// solde annuel de TVA (réf CA12, déclaré en mai) soldent l'exercice précédent. Par défaut : exercice en cours.
function impotExercicePrecedent(t, annee) {
  if (IMPOTS_EXERCICE_PRECEDENT.has(t.transaction_id)) return true;
  const ref = (t.reference || '').toUpperCase();
  const mTva = ref.match(/TVA-?12(20\d\d)/);
  if (mTva && parseInt(mTva[1]) < annee) return true;
  if (ref.includes('CA12')) return true;
  return false;
}

// Classification d'un paiement « Impôts & TVA » (affinée le 23/08 après la question de Romain sur ses marges) :
//  'prec'   → solde un exercice antérieur : à part.
//  'tva'    → TVA reversée de l'exercice en cours (acomptes TVA1/TVA2…) : PAS une charge — c'est la TVA
//             collectée auprès des clients puis restituée à l'État, alors que le CA affiché est HT.
//             La compter en dépense écrasait artificiellement la rentabilité (~10 300 € en 2026) : à part.
//  'charge' → vrai impôt de l'année (CFE…) : compté dans les dépenses du mois.
function classifierImpot(t, annee) {
  if (impotExercicePrecedent(t, annee)) return 'prec';
  if (((t.reference || '')).toUpperCase().includes('TVA')) return 'tva';
  return 'charge';
}

// Charge les données réelles de l'année (factures Qonto + banque) — source de vérité depuis le 16/08/2026.
// Fournit aussi la vue « opérationnelle » (23/08/2026, demande Romain) : CA des événements du mois
// (Romain facture dans la foulée → facturé du mois = événements du mois, corrigé des décalages Noël),
// dépenses hors « Impôts & TVA » (souvent l'exercice précédent, ex. solde SIE 2025 payé en juillet 2026),
// et les impôts payés montrés à part.
async function fetchReel(annee) {
  const numsAnt = Object.keys(FACTURES_ANTERIEURES_EVENEMENT_2026);
  const [rFac, rTx, rAnt] = await Promise.all([
    sb.from('banque_factures').select('numero,mois,client,ht,tva,ttc,statut,date_emission').eq('annee', annee),
    selectTout(() => sb.from('banque_transactions').select('transaction_id,mois,debit,credit,categorie,reference').eq('annee', annee).order('transaction_id')),
    (annee === 2026 && numsAnt.length) ? sb.from('banque_factures').select('numero,ht,tva,statut').in('numero', numsAnt) : Promise.resolve({ data: [] })
  ]);
  const factures = rFac.data || [], txs = rTx.data || [];
  const facMois = {}, encMois = {}, depMois = {}, depOpMois = {}, impotsPrecMois = {}, tvaReverseeMois = {}, impotsChargeMois = {}, caOpMois = {};
  // CA « vitrine » en TTC (demande Romain 23/08 : le CA et l'objectif se lisent en TTC ;
  // les bénéfices et marges restent en HT pour ne pas être gonflés par la TVA collectée)
  let totFacTTC = 0, totCaOpTTC = 0;
  factures.forEach(f => {
    if (f.statut === 'canceled') return;
    const ttcReel = (parseFloat(f.ht) || 0) + (parseFloat(f.tva) || 0);
    totFacTTC += ttcReel;
    if (annee !== 2026 || !FACTURES_EVENEMENTS_2025.includes(f.numero)) totCaOpTTC += ttcReel;
  });
  factures.forEach(f => { if (f.statut !== 'canceled') facMois[f.mois] = (facMois[f.mois] || 0) + (parseFloat(f.ht) || 0); });
  txs.forEach(t => {
    if (t.credit) encMois[t.mois] = (encMois[t.mois] || 0) + parseFloat(t.credit);
    if (t.debit) {
      const d = parseFloat(t.debit);
      depMois[t.mois] = (depMois[t.mois] || 0) + d;
      if (t.categorie === 'Impôts & TVA') {
        const c = classifierImpot(t, annee);
        if (c === 'prec') impotsPrecMois[t.mois] = (impotsPrecMois[t.mois] || 0) + d;
        else if (c === 'tva') tvaReverseeMois[t.mois] = (tvaReverseeMois[t.mois] || 0) + d;
        else impotsChargeMois[t.mois] = (impotsChargeMois[t.mois] || 0) + d;
      } else depOpMois[t.mois] = (depOpMois[t.mois] || 0) + d;
    }
  });
  Object.keys(facMois).forEach(m => { caOpMois[m] = facMois[m]; });
  if (annee === 2026) {
    // Les Noëls de décembre 2025 facturés en janvier sortent de janvier ; la MIO (événement janvier) y entre.
    factures.forEach(f => {
      if (f.statut !== 'canceled' && FACTURES_EVENEMENTS_2025.includes(f.numero)) caOpMois[f.mois] -= parseFloat(f.ht) || 0;
    });
    (rAnt.data || []).forEach(f => {
      if (f.statut !== 'canceled') {
        const m = FACTURES_ANTERIEURES_EVENEMENT_2026[f.numero];
        caOpMois[m] = (caOpMois[m] || 0) + (parseFloat(f.ht) || 0);
        totCaOpTTC += (parseFloat(f.ht) || 0) + (parseFloat(f.tva) || 0);
      }
    });
    // Prestations facturées en avance : le CA passe du mois d'émission au mois de l'événement
    factures.forEach(f => {
      const mCible = FACTURES_PRESTATION_DECALEE_2026[f.numero];
      if (mCible && f.statut !== 'canceled') {
        const ht = parseFloat(f.ht) || 0;
        caOpMois[f.mois] -= ht;
        caOpMois[mCible] = (caOpMois[mCible] || 0) + ht;
      }
    });
  }
  const sum = o => Object.values(o).reduce((s, v) => s + v, 0);
  return {
    factures, facMois, encMois, depMois, depOpMois, impotsPrecMois, tvaReverseeMois, impotsChargeMois, caOpMois,
    totFac: sum(facMois), totFacTTC, totCaOpTTC, totEnc: sum(encMois), totDep: sum(depMois),
    totCaOp: sum(caOpMois), totDepOp: sum(depOpMois),
    totImpotsPrec: sum(impotsPrecMois), totTvaReversee: sum(tvaReverseeMois), totImpotsCharge: sum(impotsChargeMois)
  };
}

const fmtEur = v => Math.round(v).toLocaleString('fr-FR') + ' €';
const fmtSigne = v => (v >= 0 ? '+' : '') + Math.round(v).toLocaleString('fr-FR') + ' €';

// Factures émises en 2026 mais dont l'événement a eu lieu en 2025 (animations de Noël de décembre 2025,
// facturées en janvier 2026 — identifiées par leur objet le 23/08/2026). Liste fixe, à compléter à la main
// si une nouvelle facture « événement 2025 » apparaissait.
// F-2026-037 ajoutée le 23/08 (précision Romain) : « Diego Fête Noël » CILAM, événement de décembre 2025,
// refacturé le 18/05/2026 après annulation de la F-2026-001, payé 10 524,50 € le 10/06/2026.
const FACTURES_EVENEMENTS_2025 = ['F-2026-002', 'F-2026-003', 'F-2026-005', 'F-2026-006', 'F-2026-007', 'F-2026-009', 'F-2026-037'];

// Corrections du 23/08/2026 après rapprochement avec les virements bancaires réels (validé avec Romain) :
// le « payee_le » de Qonto est la date de POINTAGE du statut, pas celle du virement. Ces factures ont en
// réalité été payées en 2025 : F-2025-068/069 (Halloween — virement Mercialys 1 230,40 € du 03/12/2025),
// F-2025-081/082 (arbre de Noël CILAM — acompte 6 900 € le 06/11/2025 + solde 7 252,76 € le 10/12/2025),
// F-2025-084 (Lolipop — 1 996,40 € le 24/12/2025), F-2025-092 (Ravate — acompte 3 800 € le 12/11/2025
// + solde 3 719,05 € le 23/12/2025). Et F-2025-093 (MIO) : facturée en 2025 mais l'événement (mise en
// avant des services aux Portois) a eu lieu en JANVIER 2026 → ce n'est pas un héritage 2025.
const HERITAGE_EXCLUSIONS = ['F-2025-068', 'F-2025-069', 'F-2025-081', 'F-2025-082', 'F-2025-084', 'F-2025-092', 'F-2025-093'];
// Montant réellement encaissé en 2026 quand une partie l'avait déjà été en 2025 :
// Testoni F-2025-086 = acompte 4 120,22 € encaissé le 12/09/2025, solde 9 613,84 € encaissé le 24/02/2026.
const HERITAGE_ENCAISSE_2026 = { 'F-2025-086': 9613.84 };

// « Héritage 2025 » = argent encaissé en 2026 qui vient d'événements réalisés en 2025 :
// ① factures 2024/2025 payées en 2026 (colonne payee_le) + ② factures 2026 de la liste ci-dessus.
// Le TTC de banque_factures = « restant dû à l'émission » (acomptes déjà déduits) = ce qui a réellement
// été encaissé en 2026 pour ces factures.
async function fetchHeritage2025(reel) {
  const { data } = await sb.from('banque_factures')
    .select('numero,client,ttc,objet,payee_le')
    .lt('annee', 2026).gte('payee_le', '2026-01-01').neq('statut', 'canceled');
  const anciennes = (data || [])
    .filter(f => !HERITAGE_EXCLUSIONS.includes(f.numero))
    .map(f => HERITAGE_ENCAISSE_2026[f.numero] != null ? { ...f, ttc: HERITAGE_ENCAISSE_2026[f.numero] } : f);
  const noel = (reel.factures || []).filter(f => FACTURES_EVENEMENTS_2025.includes(f.numero) && f.statut === 'paid');
  const encAncien = anciennes.reduce((s, f) => s + (parseFloat(f.ttc) || 0), 0);
  const encNoel = noel.reduce((s, f) => s + (parseFloat(f.ttc) || 0), 0);
  const htNoel = noel.reduce((s, f) => s + (parseFloat(f.ht) || 0), 0);
  return {
    anciennes, noel,
    encaisse: encAncien + encNoel,        // hérité de 2025, encaissé en 2026
    caPur: reel.totFac - htNoel,          // CA facturé pour des événements 2026 (HT)
    encPur: reel.totEnc - encAncien - encNoel,
    resultatPur: (reel.totEnc - reel.totDep) - encAncien - encNoel
  };
}

// Carte « Est-ce que le mois est rentable ? » de l'onglet Finances (demande Romain 23/08/2026) :
// événements facturés dans le mois (HT, corrigés des décalages Noël) vs dépenses du mois hors impôts.
function renderRentabiliteMensuelle(reel) {
  const box = document.getElementById('rentab-body');
  if (!box) return;
  const vert = '#4CAF50', rouge = '#f44336';
  const moisActifs = [...new Set([...Object.keys(reel.caOpMois), ...Object.keys(reel.depOpMois), ...Object.keys(reel.impotsPrecMois), ...Object.keys(reel.tvaReverseeMois), ...Object.keys(reel.impotsChargeMois)])].map(Number).sort((a, b) => a - b);
  let totCa = 0, totDep = 0, totImpP = 0, totTva = 0;
  const lignes = moisActifs.map(m => {
    const ca = reel.caOpMois[m] || 0;
    const dep = (reel.depOpMois[m] || 0) + (reel.impotsChargeMois[m] || 0);
    const impP = reel.impotsPrecMois[m] || 0, tva = reel.tvaReverseeMois[m] || 0, cfe = reel.impotsChargeMois[m] || 0;
    const res = ca - dep;
    totCa += ca; totDep += dep; totImpP += impP; totTva += tva;
    return `<tr>
      <td style="font-weight:600">${MNAMES_FR[m]}</td>
      <td style="color:var(--gold);font-weight:700">${fmtEur(ca)}</td>
      <td style="color:#f44336">${fmtEur(dep)}${cfe > 0 ? ` <span style="font-size:.7rem;color:var(--text2)">(dont CFE : ${fmtEur(cfe)})</span>` : ''}</td>
      <td style="font-weight:700;color:${res >= 0 ? vert : rouge}">${res >= 0 ? '✅' : '🔴'} ${fmtSigne(res)}</td>
      <td style="color:var(--text2)">${tva > 0 ? fmtEur(tva) : '—'}</td>
      <td style="color:var(--text2)">${impP > 0 ? fmtEur(impP) : '—'}</td>
    </tr>`;
  }).join('');
  const totRes = totCa - totDep;
  box.innerHTML = `
    <p style="font-size:.85rem;color:var(--text2);margin:0 0 12px">
      Tu factures dans la foulée de tes prestations : <strong>le facturé du mois = les événements du mois</strong>
      (corrigé : les Noëls de décembre 2025 facturés en janvier comptent en 2025, la MIO de janvier compte en janvier,
      l'Insee du 3 septembre compte en septembre). Deux choses sont montrées <strong>à part</strong> :
      la <strong>TVA reversée</strong> (collectée auprès des clients pour l'État — ce n'est pas une charge, alors que
      ton facturé est HT) et les <strong>impôts qui soldent 2025</strong>. La CFE, vrai impôt de l'année, reste dans les dépenses.
    </p>
    <div style="overflow-x:auto">
      <table class="data-table fin-monthly-table">
        <thead><tr><th>Mois</th><th style="color:var(--gold)">Événements facturés (HT)</th><th style="color:#f44336">Dépenses du mois</th><th>Rentable ?</th><th style="color:var(--text2)">TVA reversée (à part)</th><th style="color:var(--text2)">Impôts 2025 (à part)</th></tr></thead>
        <tbody>${lignes}</tbody>
        <tfoot><tr style="font-weight:700;border-top:2px solid var(--border)">
          <td>TOTAL</td>
          <td style="color:var(--gold)">${fmtEur(totCa)}</td>
          <td style="color:#f44336">${fmtEur(totDep)}</td>
          <td style="color:${totRes >= 0 ? vert : rouge}">${fmtSigne(totRes)}</td>
          <td style="color:var(--text2)">${fmtEur(totTva)}</td>
          <td style="color:var(--text2)">${fmtEur(totImpP)}</td>
        </tr></tfoot>
      </table>
    </div>`;
}

// Carte « 2026 en propre » de l'onglet Finances
async function renderHeritage2025(reel) {
  const box = document.getElementById('heritage-2025-body');
  if (!box) return;
  const h = await fetchHeritage2025(reel);
  const vert = '#4CAF50', rouge = '#f44336';
  const pct = reel.totEnc > 0 ? Math.round((h.encaisse / reel.totEnc) * 100) : 0;
  const lignes = [
    ...h.anciennes.map(f => ({ num: f.numero, client: f.client, objet: f.objet, ttc: parseFloat(f.ttc) || 0, paye: f.payee_le })),
    ...h.noel.map(f => ({ num: f.numero, client: f.client, objet: 'Animation de Noël — décembre 2025', ttc: parseFloat(f.ttc) || 0, paye: null }))
  ].sort((a, b) => a.num.localeCompare(b.num));
  box.innerHTML = `
    <p style="font-size:.85rem;color:var(--text2);margin:0 0 14px">
      Ton modèle : les événements de fin d'année sont payés au début de l'année suivante. Cette carte sépare
      ce que <strong>2026 a gagné toute seule</strong> de l'argent hérité des événements de 2025.
    </p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;margin-bottom:14px">
      <div style="background:var(--bg3);border-radius:10px;padding:12px 14px">
        <div style="font-size:.75rem;color:var(--text2);text-transform:uppercase;letter-spacing:.5px">CA facturé — événements 2026</div>
        <div style="font-size:1.25rem;font-weight:700;color:var(--gold)">${fmtEur(h.caPur)} <span style="font-size:.72rem;font-weight:400;color:var(--text2)">HT</span></div>
        <div style="font-size:.72rem;color:var(--text2)">sur ${fmtEur(reel.totFac)} facturés au total</div>
      </div>
      <div style="background:var(--bg3);border-radius:10px;padding:12px 14px">
        <div style="font-size:.75rem;color:var(--text2);text-transform:uppercase;letter-spacing:.5px">Encaissé — événements 2026</div>
        <div style="font-size:1.25rem;font-weight:700;color:${vert}">${fmtEur(h.encPur)}</div>
        <div style="font-size:.72rem;color:var(--text2)">sur ${fmtEur(reel.totEnc)} encaissés au total</div>
      </div>
      <div style="background:var(--bg3);border-radius:10px;padding:12px 14px">
        <div style="font-size:.75rem;color:var(--text2);text-transform:uppercase;letter-spacing:.5px">Hérité des événements 2025</div>
        <div style="font-size:1.25rem;font-weight:700;color:var(--gold)">${fmtEur(h.encaisse)}</div>
        <div style="font-size:.72rem;color:var(--text2)">${pct} % de l'encaissé 2026 (${lignes.length} factures)</div>
      </div>
      <div style="background:var(--bg3);border-radius:10px;padding:12px 14px">
        <div style="font-size:.75rem;color:var(--text2);text-transform:uppercase;letter-spacing:.5px">Trésorerie 2026 sans l'héritage</div>
        <div style="font-size:1.25rem;font-weight:700;color:${h.resultatPur >= 0 ? vert : rouge}">${fmtSigne(h.resultatPur)}</div>
        <div style="font-size:.72rem;color:var(--text2)">résultat réel : ${fmtSigne(reel.totEnc - reel.totDep)}</div>
      </div>
    </div>
    <p style="font-size:.78rem;color:var(--text2);margin:0 0 10px;line-height:1.55">
      ⚠️ À lire sans paniquer : ce chiffre « sans héritage » est sévère, car les dépenses des événements 2025 payées
      début 2026 (artistes des Noëls…) ne sont pas retirées, et surtout <strong>tes Noëls 2026 joueront exactement le même
      rôle pour 2027</strong>. L'important : que le CA « événements 2026 » (${fmtEur(h.caPur)} HT) continue de grossir,
      et que l'héritage de Noël soit provisionné, pas dépensé.
    </p>
    <details>
      <summary style="cursor:pointer;font-size:.82rem;color:var(--gold)">Voir les ${lignes.length} factures d'événements 2025 encaissées en 2026 (${fmtEur(h.encaisse)})</summary>
      <div style="margin-top:8px">
        ${lignes.map(l => `<div style="display:flex;flex-wrap:wrap;gap:2px 10px;align-items:center;padding:6px 4px;border-bottom:1px solid var(--border);font-size:.82rem">
          <span style="color:var(--text2)">${l.num}</span>
          <span style="flex:1;min-width:120px">${l.client || '—'}</span>
          ${l.paye ? `<span style="font-size:.72rem;color:var(--text2)">payée ${new Date(l.paye).toLocaleDateString('fr-FR')}</span>` : ''}
          <strong style="color:var(--gold);white-space:nowrap">${fmtEur(l.ttc)}</strong>
          ${l.objet ? `<span style="width:100%;color:var(--text2);font-size:.74rem">${l.objet.slice(0, 80)}</span>` : ''}
        </div>`).join('')}
      </div>
    </details>`;
}

async function renderDashboardCA() {
  const container = document.getElementById('dashboard-ca-bars');
  if (!container) return;
  const MONTHS = ['','Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const TARGET = (window.CHARGES_FIXES_MOIS || 6432) + (window.CHARGES_VARS_MOIS || 2985);
  document.querySelectorAll('[data-charges-label]').forEach(el => {
    el.textContent = TARGET.toLocaleString('fr-FR') + ' €/mois';
  });

  const reel = await fetchReel(2026);
  const resultat = reel.totEnc - reel.totDep;

  // Créances visibles dès le tableau de bord
  renderCreancesReelles(reel.factures);

  // La situation en un coup d'œil (revue finances du 16/08/2026)
  renderBilanClair(reel);

  const caStatEl = document.getElementById('stat-ca-count');
  if (caStatEl) caStatEl.textContent = fmtEur(reel.totFacTTC);
  const benefLabelEl = document.getElementById('stat-benef-label');
  if (benefLabelEl) {
    const resOpStat = reel.totCaOp - reel.totDepOp - reel.totImpotsCharge;
    benefLabelEl.innerHTML = `
      <span style="color:#aaa">Rentabilité événements : <strong style="color:${resOpStat >= 0 ? 'var(--gold)' : '#f44336'}">${fmtSigne(resOpStat)}</strong></span><br>
      <span style="color:#aaa">Encaissé : <strong style="color:#4CAF50">${fmtEur(reel.totEnc)}</strong></span><br>
      <span style="color:#aaa">Dépensé : <strong style="color:#f44336">${fmtEur(reel.totDep)}</strong></span><br>
      <span style="color:#aaa">Résultat tréso : <strong style="color:${resultat >= 0 ? '#4CAF50' : '#f44336'}">${fmtSigne(resultat)}</strong></span>`;
    benefLabelEl.style.color = '';
  }

  // Tableau mensuel Facturé vs Dépensé (demande Romain 23/08/2026) : le facturé du mois = les
  // événements du mois ; les dépenses du mois INCLUENT les impôts de l'exercice 2026 mais EXCLUENT
  // ceux qui soldent 2025 (montrés à part) — « comme ça j'ai vraiment une vision claire ».
  const moisActifs = [...new Set([...Object.keys(reel.caOpMois), ...Object.keys(reel.depOpMois)])].map(Number).sort((a, b) => a - b);
  let html = '';
  let tCa = 0, tDep = 0, tAPart = 0;
  for (const m of moisActifs) {
    const ca = reel.caOpMois[m] || 0;
    const dep = (reel.depOpMois[m] || 0) + (reel.impotsChargeMois[m] || 0);
    const aPart = (reel.impotsPrecMois[m] || 0) + (reel.tvaReverseeMois[m] || 0);
    const res = ca - dep;
    tCa += ca; tDep += dep; tAPart += aPart;
    html += `<tr>
      <td style="font-weight:600;white-space:nowrap">${MONTHS[m]}</td>
      <td style="color:var(--gold);font-weight:700;text-align:right">${fmtEur(ca)}</td>
      <td style="color:#f44336;font-weight:700;text-align:right">${fmtEur(dep)}</td>
      <td style="font-weight:700;text-align:right;color:${res >= 0 ? '#4CAF50' : '#f44336'}">${res >= 0 ? '✅' : '🔴'} ${fmtSigne(res)}</td>
      <td style="color:var(--text2);text-align:right;font-size:.8rem">${aPart > 0 ? fmtEur(aPart) : '—'}</td>
    </tr>`;
  }
  const tRes = tCa - tDep;
  container.innerHTML = html ? `<div style="overflow-x:auto;grid-column:1/-1">
    <table class="data-table" style="width:100%">
      <thead><tr>
        <th>Mois</th>
        <th style="color:var(--gold);text-align:right">Facturé (HT)</th>
        <th style="color:#f44336;text-align:right">Dépensé</th>
        <th style="text-align:right">Résultat</th>
        <th style="color:var(--text2);text-align:right;font-size:.72rem">TVA reversée &amp; impôts 2025 (à part)</th>
      </tr></thead>
      <tbody>${html}</tbody>
      <tfoot><tr style="font-weight:700;border-top:2px solid var(--border)">
        <td>TOTAL</td>
        <td style="color:var(--gold);text-align:right">${fmtEur(tCa)}</td>
        <td style="color:#f44336;text-align:right">${fmtEur(tDep)}</td>
        <td style="text-align:right;color:${tRes >= 0 ? '#4CAF50' : '#f44336'}">${fmtSigne(tRes)}</td>
        <td style="color:var(--text2);text-align:right;font-size:.8rem">${fmtEur(tAPart)}</td>
      </tr></tfoot>
    </table>
  </div>` : '<p style="color:var(--text2);padding:1rem">Aucune opération bancaire 2026 — importe un export Qonto dans l\'onglet Charges</p>';

  // Jauges dashboard : mêmes chiffres que le tableau Facturé vs Dépensé ci-dessus
  // (facturé = événements 2026 ; dépensé = dépenses du mois CFE comprise, hors TVA reversée et impôts 2025)
  const depTab = reel.totDepOp + reel.totImpotsCharge;
  const couvPct = depTab > 0 ? Math.min(100, Math.round((reel.totCaOp / depTab) * 100)) : 0;
  const caPct = Math.min(100, Math.round((reel.totCaOpTTC / 300000) * 100));
  const dSub1 = document.getElementById('dash-gauge-charges-sub');
  if (dSub1) dSub1.innerHTML = `Facturé : <strong>${fmtEur(reel.totCaOp)}</strong> / Dépensé : <strong>${fmtEur(depTab)}</strong>`;
  const dSub2 = document.getElementById('dash-gauge-ca-sub');
  if (dSub2) dSub2.innerHTML = `CA facturé TTC (événements 2026) : <strong>${fmtEur(reel.totCaOpTTC)}</strong> / objectif 300 000 € TTC`;
  const dH = document.getElementById('dash-gauge-charges-half');
  if (dH) dH.textContent = fmtEur(depTab / 2);
  const dF = document.getElementById('dash-gauge-charges-full');
  if (dF) dF.textContent = fmtEur(depTab);

  setTimeout(() => {
    const dg1 = document.getElementById('dash-gauge-charges'); const dp1 = document.getElementById('dash-gauge-charges-pct');
    const dg2 = document.getElementById('dash-gauge-ca');      const dp2 = document.getElementById('dash-gauge-ca-pct');
    if (dg1) { dg1.style.width = couvPct + '%'; if (dp1) dp1.textContent = couvPct + '%'; }
    if (dg2) { dg2.style.width = caPct + '%';   if (dp2) dp2.textContent = caPct + '%'; }
  }, 120);
}

// ---- La situation en un coup d'œil : rentable ?, CA vs objectif, ce qui coûte, impayés, à prévoir ----
async function renderBilanClair(reel) {
  const box = document.getElementById('bilan-clair');
  if (!box) return;
  const maj = document.getElementById('bilan-maj');
  if (maj) maj.textContent = 'Chiffres réels Qonto — ' + new Date().toLocaleDateString('fr-FR');

  const resultat = reel.totEnc - reel.totDep;
  const moisEcoules = Math.max(1, Object.keys(reel.encMois).length);
  const parMois = resultat / moisEcoules;

  // Ce qui coûte : familles de dépenses 2026 (Impôts + Cotisations regroupés pour la lecture)
  const rCat = await selectTout(() => sb.from('banque_transactions').select('categorie,debit').eq('annee', 2026).gt('debit', 0).order('transaction_id'));
  const fam = {};
  (rCat.data || []).forEach(t => {
    let c = t.categorie || 'Autres';
    if (c === 'Impôts & TVA' || c === 'Cotisations & retraite') c = 'Impôts & cotisations';
    fam[c] = (fam[c] || 0) + parseFloat(t.debit);
  });
  const topFam = Object.entries(fam).sort((a, b) => b[1] - a[1]).slice(0, 4);

  // Impayés : factures unpaid, en retard si émises depuis plus de 30 jours
  const auj = new Date();
  const impayees = (reel.factures || []).filter(f => f.statut === 'unpaid');
  const enRetard = impayees.filter(f => (auj - new Date(f.date_emission)) / 86400000 > 30);
  const totImp = impayees.reduce((s, f) => s + (parseFloat(f.ttc) || 0), 0);
  const totRetard = enRetard.reduce((s, f) => s + (parseFloat(f.ttc) || 0), 0);
  const nomsRetard = enRetard.map(f => `${(f.client || '?').split(' ').slice(0, 3).join(' ')} (${fmtEur(parseFloat(f.ttc) || 0)})`).join(' · ');

  const vert = '#4CAF50', rouge = '#f44336';
  // Objectif 300 k€ mesuré sur le CA des événements 2026 (même définition que le tableau Facturé vs Dépensé)
  const caPct = Math.min(100, Math.round((reel.totCaOpTTC / 300000) * 100));

  // Pot impôts : 17 % de l'encaissé du trimestre en cours (ratio réel impôts+cotisations/encaissements 2026 ≈ 16,5 %)
  const moisCourant = auj.getMonth() + 1;
  const debutTrim = moisCourant - ((moisCourant - 1) % 3);
  let encTrim = 0;
  for (let m = debutTrim; m <= moisCourant; m++) encTrim += reel.encMois[m] || 0;
  const potImpots = encTrim * 0.17;

  // Avant / après impôts (vision trésorerie : impôts & cotisations réellement payés)
  const impotsPayes = fam['Impôts & cotisations'] || 0;
  const avantImpots = resultat + impotsPayes;

  // 2026 en propre : sans l'argent hérité des événements 2025 (détail dans l'onglet Finances)
  const herit = await fetchHeritage2025(reel).catch(() => null);

  const depOp2026 = reel.totDepOp + reel.totImpotsCharge;
  const resOp = reel.totCaOp - depOp2026;
  const moisOp = Math.max(1, Object.keys(reel.caOpMois).length);
  const cotisations = Math.max(0, impotsPayes - reel.totImpotsPrec - reel.totTvaReversee - reel.totImpotsCharge);
  // À provisionner d'ici la fin d'année : pot impôts du trimestre + CGSS oct. (~3 000) + 2ᵉ acompte TVA déc. (~7 500)
  const aProvisionner = potImpots + 3000 + 7500;
  const tuile = (valeur, couleurVal, titre, sous, couleurSous) => `
    <div style="background:var(--bg3);border-radius:12px;padding:14px 16px;text-align:center">
      <div style="font-size:1.45rem;font-weight:800;color:${couleurVal};white-space:nowrap">${valeur}</div>
      <div style="font-size:.8rem;font-weight:600;margin-top:2px">${titre}</div>
      <div style="font-size:.72rem;color:${couleurSous || 'var(--text2)'};margin-top:2px">${sous}</div>
    </div>`;
  box.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:12px;margin-bottom:12px">
      ${tuile((resOp >= 0 ? '✅ ' : '🔴 ') + fmtSigne(resOp), resOp >= 0 ? vert : rouge, 'Bénéfice 2026', 'événements facturés − dépenses')}
      ${tuile(caPct + ' %', 'var(--gold)', 'de l’objectif 300 000 € TTC', fmtEur(reel.totCaOpTTC) + ' TTC facturés (événements 2026)')}
      ${tuile(fmtEur(totImp), totRetard > 0 ? rouge : 'var(--text)', 'à encaisser (impayés)', totRetard > 0 ? 'dont ' + fmtEur(totRetard) + ' en retard +30 j' : 'aucun retard de +30 j 👍', totRetard > 0 ? rouge : vert)}
      ${tuile('≈ ' + fmtEur(aProvisionner), 'var(--gold)', 'à garder pour les impôts', 'CGSS, acompte TVA et pot du trimestre')}
    </div>
    <details>
    <summary style="cursor:pointer;font-size:.82rem;color:var(--gold)">Voir le détail (trésorerie, impôts, héritage 2025, coûts, à prévoir)</summary>
    <div style="margin:12px 0">
      <div style="font-size:.82rem;color:var(--text2)">
        🎯 Rentabilité : facturé ${fmtEur(reel.totCaOp)} − dépenses ${fmtEur(depOp2026)} (CFE comprise, hors TVA reversée et impôts 2025) = <strong style="color:${resOp >= 0 ? vert : rouge}">${fmtSigne(resOp)}</strong> · ≈ ${fmtSigne(resOp / moisOp)}/mois
      </div>
      <div style="font-size:.82rem;color:var(--text2);margin-top:4px">
        💶 Trésorerie réelle : <strong style="color:${resultat >= 0 ? vert : rouge}">${fmtSigne(resultat)}</strong>
        <span style="font-size:.75rem">(encaissé − dépensé, héritage 2025 et impôts compris · avant impôts & cotisations : ${fmtSigne(avantImpots)})</span>
      </div>
      <div style="font-size:.82rem;color:var(--text2);margin-top:3px">
        🧾 Payé au fisc en 2026 : <strong>${fmtEur(reel.totImpotsPrec)}</strong> soldent l'exercice 2025 ·
        TVA reversée <strong>${fmtEur(reel.totTvaReversee)}</strong> (collectée pour l'État, pas une charge) ·
        CFE <strong>${fmtEur(reel.totImpotsCharge)}</strong> ·
        cotisations sociales <strong>${fmtEur(cotisations)}</strong>
      </div>
      ${herit ? `<div style="font-size:.82rem;color:var(--text2);margin-top:3px">
        🎄 Encaissements hérités des événements 2025 : <strong style="color:var(--gold)">${fmtEur(herit.encaisse)}</strong>
        &nbsp;→&nbsp; trésorerie 2026 seule : <strong style="color:${herit.resultatPur >= 0 ? vert : rouge}">${fmtSigne(herit.resultatPur)}</strong>
        <span style="font-size:.72rem">(détail dans Finances & Charges — les Noëls 2026 feront pareil pour 2027)</span>
      </div>` : ''}
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px">
      <div>
        <div style="font-size:.78rem;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">Chiffre d'affaires</div>
        <div style="font-size:1.1rem;font-weight:700;color:var(--gold)">${fmtEur(reel.totFacTTC)} <span style="font-size:.75rem;color:var(--text2);font-weight:400">TTC facturé (${fmtEur(reel.totFac)} HT)</span></div>
        <div style="font-size:.78rem;color:var(--text2);margin-top:4px">Objectif 300 000 € TTC : <strong style="color:var(--gold)">${caPct} %</strong> <span style="font-size:.7rem">(sur les événements 2026)</span></div>
        <div style="font-size:.78rem;color:var(--text2)">Encaissé ${fmtEur(reel.totEnc)} · Dépensé ${fmtEur(reel.totDep)}</div>
        ${herit ? `<div style="font-size:.78rem;color:var(--text2)">dont événements 2026 : <strong>${fmtEur(herit.caPur)}</strong> HT · Noëls 2025 : ${fmtEur(reel.totFac - herit.caPur)} HT</div>` : ''}
      </div>
      <div>
        <div style="font-size:.78rem;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">Ce qui coûte le plus</div>
        ${topFam.map(([c, v]) => `<div style="display:flex;justify-content:space-between;font-size:.82rem;margin-bottom:3px"><span style="color:var(--text2)">${c}</span><strong>${fmtEur(v)}</strong></div>`).join('')}
      </div>
      <div>
        <div style="font-size:.78rem;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">Impayés</div>
        <div style="font-size:1.1rem;font-weight:700">${fmtEur(totImp)} <span style="font-size:.75rem;color:var(--text2);font-weight:400">TTC en attente</span></div>
        ${totRetard > 0
          ? `<div style="font-size:.8rem;color:${rouge};font-weight:600;margin-top:4px">dont ${fmtEur(totRetard)} en retard (+30 j)</div>
             <div style="font-size:.74rem;color:var(--text2);margin-top:2px;line-height:1.5">${nomsRetard}</div>`
          : `<div style="font-size:.8rem;color:${vert};margin-top:4px">Aucun retard de plus de 30 jours 👍</div>`}
      </div>
      <div>
        <div style="font-size:.78rem;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">À prévoir</div>
        <div style="font-size:.8rem;color:var(--text2);line-height:1.6">
          💰 Pot impôts conseillé : <strong style="color:var(--gold)">${fmtEur(potImpots)}</strong>
          <span style="font-size:.72rem">(17 % de l'encaissé du trimestre — à garder sur le sous-compte Qonto « Impôts & TVA »)</span><br>
          · CGSS trimestre juil-sept : <strong style="color:var(--text)">≈ 3 000 €</strong> vers octobre<br>
          · TVA : 2ᵉ acompte <strong style="color:var(--text)">≈ 7 500 €</strong> en décembre, TVA de décembre en janv. 2027 (l'an passé : 4 000 €), solde 2026 à l'été 2027 — CA en hausse de 47 %, prévoir large<br>
          · Retraite salariés (CRR) : ≈ 215 €/mois<br>
          <span style="font-size:.72rem">Rappel : l'argent du Noël N finance l'année N+1 — ne pas tout dépenser en janvier.</span>
        </div>
      </div>
    </div>
    </details>`;
}

let _finMonthlyData = {}; // cache: { '2026-1': {ca,benef}, ... }

async function renderFinanceAnalyse() {
  const body26 = document.getElementById('fin-monthly-2026-body');
  const foot26 = document.getElementById('fin-monthly-2026-total');
  const body25 = document.getElementById('fin-monthly-2025-body');
  const foot25 = document.getElementById('fin-monthly-2025-total');
  if (!body26) return;

  // 2026 : données réelles (factures Qonto + banque) — plus de saisie manuelle
  const reel = await fetchReel(2026);
  renderRentabiliteMensuelle(reel);
  renderHeritage2025(reel).catch(console.error);
  // 2025 : référence saisie (finance_monthly)
  const rows = await fetchFinanceMonthly();
  _finMonthlyData = {};
  rows.forEach(r => { _finMonthlyData[`${r.year}-${r.month}`] = r; });

  let total26fac = 0, total25ca = 0;
  let html26 = '', html25 = '';

  for (let m = 1; m <= 12; m++) {
    const fac = reel.facMois[m] || 0;
    const enc = reel.encMois[m] || 0;
    const dep = reel.depMois[m] || 0;
    const res = enc - dep;
    const aBanque = (m in reel.encMois) || (m in reel.depMois);
    const ca25 = parseFloat(_finMonthlyData[`2025-${m}`]?.ca) || 0;
    total26fac += fac; total25ca += ca25;

    if (fac || aBanque) {
      html26 += `<tr class="month-done">
        <td><strong>${MNAMES_FR[m]}</strong></td>
        <td style="color:var(--gold);font-weight:700">${fac ? fmt(fac) : '<span style="color:var(--text2)">—</span>'}</td>
        <td style="color:#4CAF50">${aBanque ? fmt(enc) : '<span style="color:var(--text2)">—</span>'}</td>
        <td style="color:#f44336">${aBanque ? fmt(dep) : '<span style="color:var(--text2)">—</span>'}</td>
        <td style="font-weight:700;color:${res >= 0 ? '#4CAF50' : '#f44336'}">${aBanque ? fmtSigne(res) : '<span style="color:var(--text2)">—</span>'}</td>
      </tr>`;
    }

    let evol = '';
    const fac26 = fac;
    if (ca25 > 0 && fac26 > 0) {
      const pct = Math.round(((fac26 - ca25) / ca25) * 100);
      evol = `<span class="${pct >= 0 ? 'fin-evol-up' : 'fin-evol-down'}">${pct >= 0 ? '+' : ''}${pct}%</span>`;
    } else if (fac26 > 0 && ca25 === 0) {
      evol = `<span class="fin-evol-up">Nouveau</span>`;
    }
    html25 += `<tr><td><strong>${MNAMES_FR[m]}</strong></td>
      <td class="fin-editable" onclick="editFinanceCell(2025,${m},'ca',${ca25})" style="cursor:pointer" title="Cliquer pour modifier">
        ${ca25 > 0 ? fmt(ca25) : '<span style="color:var(--text2)">—</span>'}
      </td>
      <td style="color:var(--gold);font-weight:700">${fac26 > 0 ? fmt(fac26) : '<span style="color:var(--text2)">—</span>'}</td>
      <td>${evol}</td></tr>`;
  }

  const totRes = reel.totEnc - reel.totDep;
  body26.innerHTML = html26 || '<tr><td colspan="5" style="text-align:center;color:var(--text2);padding:1.5rem">Aucune donnée réelle — importe tes exports Qonto dans l\'onglet Charges</td></tr>';
  body25.innerHTML = html25;
  foot26.innerHTML = `<td>TOTAL</td><td style="color:var(--gold)"><strong>${fmtEur(total26fac)}</strong></td><td style="color:#4CAF50"><strong>${fmtEur(reel.totEnc)}</strong></td><td style="color:#f44336"><strong>${fmtEur(reel.totDep)}</strong></td><td style="color:${totRes >= 0 ? '#4CAF50' : '#f44336'}"><strong>${fmtSigne(totRes)}</strong></td>`;
  // Évolution globale sur les mois comparables (CA présent dans les deux années)
  let cmp25 = 0, cmp26 = 0;
  for (let m = 1; m <= 12; m++) {
    const a = parseFloat(_finMonthlyData[`2025-${m}`]?.ca) || 0, b = reel.facMois[m] || 0;
    if (a > 0 && b > 0) { cmp25 += a; cmp26 += b; }
  }
  const evolTot = cmp25 > 0 ? Math.round(((cmp26 - cmp25) / cmp25) * 100) : 0;
  foot25.innerHTML = `<td>TOTAL</td><td><strong>${total25ca.toLocaleString('fr-FR')} €</strong></td>` +
    `<td style="color:var(--gold)"><strong>${total26fac.toLocaleString('fr-FR')} €</strong></td>` +
    `<td><span class="${evolTot >= 0 ? 'fin-evol-up' : 'fin-evol-down'}" title="Sur les mois présents dans les deux années">${evolTot >= 0 ? '+' : ''}${evolTot}%</span></td>`;
  const tot25El = document.getElementById('ca-2025-total');
  if (tot25El) tot25El.textContent = fmtEur(total25ca);

  // KPI réels du haut de page
  const kpi = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  kpi('fkpi-facture', fmtEur(total26fac));
  kpi('fkpi-encaisse', fmtEur(reel.totEnc));
  kpi('fkpi-depense', fmtEur(reel.totDep));
  const resEl = document.getElementById('fkpi-resultat');
  if (resEl) { resEl.textContent = fmtSigne(totRes); resEl.style.color = totRes >= 0 ? '#4CAF50' : '#f44336'; }

  // Créances : factures Qonto non payées
  renderCreancesReelles(reel.factures);
  // Trésorerie : solde du compte, âge des créances, projection (09/09/2026)
  renderTresorerie(reel.factures).catch(console.error);

  // Jauge 1 : dépenses couvertes par le FACTURÉ — mêmes chiffres que le tableau Facturé vs Dépensé
  const depTab = reel.totDepOp + reel.totImpotsCharge;
  const resTab = reel.totCaOp - depTab;
  const couvPct = depTab > 0 ? Math.min(100, Math.round((reel.totCaOp / depTab) * 100)) : 0;
  const gSub1 = document.getElementById('gauge-charges-subtitle');
  if (gSub1) gSub1.innerHTML = `Facturé : <strong>${fmtEur(reel.totCaOp)}</strong> / Dépensé : <strong>${fmtEur(depTab)}</strong> → résultat <strong style="color:${resTab >= 0 ? '#4CAF50' : '#f44336'}">${fmtSigne(resTab)}</strong>`;
  document.querySelectorAll('.gauge-label-half-charges').forEach(el => el.textContent = fmtEur(depTab / 2));
  document.querySelectorAll('.gauge-label-full-charges').forEach(el => el.textContent = fmtEur(depTab));

  // Jauge 2 : CA facturé (événements 2026) vs objectif 300 000 €
  const caPct = Math.min(100, Math.round((reel.totCaOpTTC / 300000) * 100));
  const gSub2 = document.getElementById('gauge-ca-subtitle');
  if (gSub2) gSub2.innerHTML = `Objectif annuel : <strong>300 000 € TTC</strong> | CA événements 2026 : <strong>${fmtEur(reel.totCaOpTTC)} TTC</strong>`;
  document.querySelectorAll('.gauge-label-half-ca').forEach(el => el.textContent = '150 000 €');
  document.querySelectorAll('.gauge-label-full-ca').forEach(el => el.textContent = '300 000 €');

  setTimeout(() => {
    const gc  = document.getElementById('gauge-charges'); const gcp  = document.getElementById('gauge-charges-pct');
    const gca = document.getElementById('gauge-ca');      const gcap = document.getElementById('gauge-ca-pct');
    if (gc)  { gc.style.width  = couvPct + '%'; if (gcp)  gcp.textContent  = couvPct + '%'; }
    if (gca) { gca.style.width = caPct + '%';   if (gcap) gcap.textContent = caPct + '%'; }
  }, 120);
}

// ===== TRÉSORERIE (ajouté le 09/09/2026) =====
// Le solde réel du compte = cumul de TOUTES les opérations Qonto depuis l'ouverture (08/08/2022,
// compte parti de 0). Vérifié le 09/09/2026 sur l'export : le cumul retombe exactement sur le solde
// affiché par Qonto (42 512,47 €). Supabase renvoie 1 000 lignes maxi par requête → on pagine.
async function fetchToutesTransactionsBanque() {
  const out = [];
  let debut = 0;
  for (;;) {
    const { data, error } = await sb.from('banque_transactions')
      .select('date_op,debit,credit,categorie').order('date_op').range(debut, debut + 999);
    if (error || !data || !data.length) break;
    out.push(...data);
    if (data.length < 1000) break;
    debut += 1000;
  }
  return out;
}

// Tableau de bord trésorerie : solde en caisse, âge des créances, projection sur 4 mois.
// Volontairement prudent : la projection ne compte QUE les factures déjà émises (rien d'espéré).
async function renderTresorerie(factures) {
  const body = document.getElementById('treso-body');
  if (!body) return;
  const txs = await fetchToutesTransactionsBanque();
  if (!txs.length) {
    body.innerHTML = '<p style="color:var(--text2)">Aucune opération bancaire — importe un export Qonto dans l\'onglet Charges.</p>';
    return;
  }
  const solde = txs.reduce((s, t) => s + (parseFloat(t.credit) || 0) - (parseFloat(t.debit) || 0), 0);
  const derniere = txs[txs.length - 1].date_op;
  const majEl = document.getElementById('treso-maj');
  if (majEl) majEl.textContent = 'Dernière opération : ' + new Date(derniere + 'T00:00:00').toLocaleDateString('fr-FR');

  // Charges mensuelles réelles = moyenne des sorties des 6 mois complets précédents
  const auj = new Date();
  const clefMois = d => d.getFullYear() * 12 + d.getMonth();
  const moisCourant = clefMois(auj);
  const sorties = {};
  txs.forEach(t => {
    const d = new Date(t.date_op + 'T00:00:00');
    const k = clefMois(d);
    if (k < moisCourant && k >= moisCourant - 6) sorties[k] = (sorties[k] || 0) + (parseFloat(t.debit) || 0);
  });
  const moisRef = Object.values(sorties);
  const chargeMens = moisRef.length ? moisRef.reduce((a, b) => a + b, 0) / moisRef.length : 0;

  // Créances : âge et mois d'encaissement attendu (échéance = 30 j après émission, usage Pull Up)
  const impayees = (factures || []).filter(f => f.statut === 'unpaid');
  const tranches = { 'À échoir': 0, 'En retard 1 à 30 j': 0, 'En retard 31 à 60 j': 0, 'En retard + de 60 j': 0 };
  const attenduParMois = {};
  impayees.forEach(f => {
    const ech = new Date(f.date_emission + 'T00:00:00');
    ech.setDate(ech.getDate() + 30);
    const jours = Math.floor((auj - ech) / 86400000);
    const ttc = parseFloat(f.ttc) || 0;
    if (jours <= 0) tranches['À échoir'] += ttc;
    else if (jours <= 30) tranches['En retard 1 à 30 j'] += ttc;
    else if (jours <= 60) tranches['En retard 31 à 60 j'] += ttc;
    else tranches['En retard + de 60 j'] += ttc;
    // Une facture déjà échue est attendue sur le mois en cours
    const k = Math.max(moisCourant, clefMois(ech));
    attenduParMois[k] = (attenduParMois[k] || 0) + ttc;
  });
  const totalCreances = impayees.reduce((s, f) => s + (parseFloat(f.ttc) || 0), 0);
  const enRetard = tranches['En retard 1 à 30 j'] + tranches['En retard 31 à 60 j'] + tranches['En retard + de 60 j'];
  // La TVA (8,5 % à La Réunion) contenue dans les créances appartient au fisc dès l'encaissement :
  // elle transite par le compte, elle n'est jamais à nous. On la calcule facture par facture quand
  // le HT est connu, sinon on la reconstitue au taux de 8,5 %.
  const tvaCreances = impayees.reduce((s, f) => {
    const ttc = parseFloat(f.ttc) || 0, ht = parseFloat(f.ht) || 0;
    return s + (ht > 0 ? ttc - ht : ttc - ttc / 1.085);
  }, 0);

  // Projection sur le mois en cours + 3 mois (rien d'autre que les factures déjà émises en entrée)
  const MOIS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  const joursDuMois = new Date(auj.getFullYear(), auj.getMonth() + 1, 0).getDate();
  const partMoisEnCours = (joursDuMois - auj.getDate()) / joursDuMois;
  let courant = solde;
  const lignes = [];
  for (let i = 0; i < 4; i++) {
    const k = moisCourant + i;
    const entrees = attenduParMois[k] || 0;
    const charges = chargeMens * (i === 0 ? partMoisEnCours : 1);
    courant += entrees - charges;
    lignes.push({ label: MOIS_FR[k % 12] + ' ' + Math.floor(k / 12), entrees, charges, fin: courant });
  }
  const creuse = lignes.find(l => l.fin < 15000);
  const passeParDecembre = lignes.some(l => l.label.startsWith('Décembre'));

  const bloc = (titre, val, couleur, sous) => `<div style="flex:1;min-width:150px;background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:12px 14px">
      <div style="font-size:.72rem;color:var(--text2);text-transform:uppercase;letter-spacing:.4px">${titre}</div>
      <div style="font-size:1.25rem;font-weight:700;color:${couleur};margin-top:3px">${fmtEur(val)}</div>
      ${sous ? `<div style="font-size:.72rem;color:var(--text2);margin-top:2px">${sous}</div>` : ''}
    </div>`;

  body.innerHTML = `
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px">
      ${bloc('Sur le compte', solde, solde > 0 ? 'var(--gold)' : '#f44336', 'Opérations en cours comprises')}
      ${bloc('Argent dehors', totalCreances, '#f44336', impayees.length + ' facture' + (impayees.length > 1 ? 's' : '') + ' non payée' + (impayees.length > 1 ? 's' : ''))}
      ${bloc('Dont en retard', enRetard, enRetard > 0 ? '#f44336' : '#4CAF50', enRetard > 0 ? 'À relancer maintenant' : 'Rien en retard')}
      ${bloc('Compte + créances', solde + totalCreances, '#4CAF50', 'Si tout rentre')}
      ${bloc('Charges par mois', chargeMens, 'var(--text1)', 'Moyenne des 6 derniers mois')}
    </div>

    <div style="background:var(--bg2);border:1px solid rgba(201,150,46,.35);border-radius:10px;padding:12px 14px;margin-bottom:18px">
      <div style="font-weight:700;font-size:.85rem;margin-bottom:8px">Si tout l'argent dehors rentrait aujourd'hui, ce qui serait vraiment à toi</div>
      <table style="width:100%;font-size:.85rem;border-collapse:collapse">
        <tr><td style="padding:3px 0">Sur le compte</td><td style="text-align:right">${fmtEur(solde)}</td></tr>
        <tr><td style="padding:3px 0">+ les ${impayees.length} factures impayées</td><td style="text-align:right;color:#4CAF50">+${fmtEur(totalCreances)}</td></tr>
        <tr style="border-top:1px solid var(--border)"><td style="padding:5px 0;font-weight:600">= trésorerie brute</td><td style="text-align:right;font-weight:600">${fmtEur(solde + totalCreances)}</td></tr>
        <tr><td style="padding:3px 0">− TVA 8,5 % contenue dans ces factures</td><td style="text-align:right;color:#f44336">−${fmtEur(tvaCreances)}</td></tr>
        <tr style="border-top:1px solid var(--border)"><td style="padding:5px 0;font-weight:700">= à toi, avant impôt sur les bénéfices</td><td style="text-align:right;font-weight:700;color:var(--gold)">${fmtEur(solde + totalCreances - tvaCreances)}</td></tr>
      </table>
      <div style="font-size:.72rem;color:var(--text2);margin-top:8px;line-height:1.5">
        Reste ensuite l'impôt sur les bénéfices, que seul le comptable peut arrêter : à titre indicatif, 15 % jusqu'à 42 500 € de bénéfice puis 25 % au-delà. Sur le bénéfice acquis au 09/09/2026, l'ordre de grandeur est de 20 000 €, mais les charges de Noël du dernier trimestre le feront baisser.
      </div>
    </div>

    <div style="font-weight:700;font-size:.85rem;margin:6px 0 8px">Âge des créances</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:18px">
      ${Object.entries(tranches).map(([k, v]) => `<div style="flex:1;min-width:130px;background:var(--bg2);border:1px solid ${v > 0 && k !== 'À échoir' ? 'rgba(244,67,54,.4)' : 'var(--border)'};border-radius:9px;padding:10px 12px">
        <div style="font-size:.72rem;color:var(--text2)">${k}</div>
        <div style="font-weight:700;color:${v === 0 ? 'var(--text2)' : (k === 'À échoir' ? '#4CAF50' : '#f44336')}">${fmtEur(v)}</div>
      </div>`).join('')}
    </div>

    <div style="font-weight:700;font-size:.85rem;margin:6px 0 8px">Projection du compte (prudente : uniquement les factures déjà émises)</div>
    <table class="data-table" style="margin-bottom:8px">
      <thead><tr><th>Mois</th><th style="color:#4CAF50">Ce qui rentre</th><th style="color:#f44336">Charges estimées</th><th>Compte en fin de mois</th></tr></thead>
      <tbody>${lignes.map(l => `<tr>
        <td>${l.label}</td>
        <td style="color:#4CAF50">${l.entrees ? '+' + fmtEur(l.entrees) : '—'}</td>
        <td style="color:#f44336">−${fmtEur(l.charges)}</td>
        <td style="font-weight:700;color:${l.fin < 0 ? '#f44336' : l.fin < 10000 ? '#ff9800' : '#4CAF50'}">${fmtEur(l.fin)}</td>
      </tr>`).join('')}</tbody>
    </table>
    <p style="font-size:.75rem;color:var(--text2);line-height:1.5">
      Aucune facture future n'est comptée dans « ce qui rentre » : tout devis signé d'ici là améliore la projection.
      ${creuse ? `<br><strong style="color:#ff9800">⚠️ Point de vigilance : ${creuse.label}</strong> — le compte descend à ${fmtEur(creuse.fin)} sans nouvelle rentrée.` : ''}
      ${passeParDecembre ? `<br><strong style="color:#ff9800">🎄 Décembre est structurellement dans le rouge</strong> : sur les 4 dernières années, il coûte toujours plus qu'il ne rapporte (décembre 2025 : −35 300 € de trésorerie) parce que les prestataires et les achats de Noël se paient en décembre alors que les Noëls s'encaissent en janvier (janvier 2025 : +74 000 € encaissés). Prévoir le matelas avant fin novembre.` : ''}
    </p>`;
}

// Créances : factures Qonto au statut "unpaid" (échéance = émission + 30 jours)
function renderCreancesReelles(factures) {
  const impayees = (factures || []).filter(f => f.statut === 'unpaid')
    .sort((a, b) => (a.date_emission < b.date_emission ? -1 : 1));
  const total = impayees.reduce((s, f) => s + (parseFloat(f.ttc) || 0), 0);

  // Carte du dashboard : seulement les VRAIS retards (échéance 30 j dépassée) —
  // les factures récentes (Insee, IMPro…) sont normales, pas des alertes (demande Romain 16/08)
  const aujC = new Date();
  const enRetardC = impayees.filter(f => (aujC - new Date(f.date_emission)) / 86400000 > 30);
  const totalRetard = enRetardC.reduce((s, f) => s + (parseFloat(f.ttc) || 0), 0);
  const statEl = document.getElementById('stat-creances-count');
  if (statEl) statEl.textContent = enRetardC.length;
  const dashTotalEl = document.getElementById('stat-creances-total');
  if (dashTotalEl) {
    dashTotalEl.textContent = enRetardC.length
      ? 'En retard : ' + fmtEur(totalRetard) + (total > totalRetard ? ' · à venir : ' + fmtEur(total - totalRetard) : '')
      : (total > 0 ? 'Rien en retard · à venir : ' + fmtEur(total) : '');
  }
  const totalEl = document.getElementById('creances-total');
  if (totalEl) totalEl.textContent = fmtEur(total);

  const kpiMontant = document.getElementById('fkpi-creances-montant');
  const kpiLabel = document.getElementById('fkpi-creances-label');
  if (kpiMontant && kpiLabel) {
    if (!impayees.length) {
      kpiMontant.textContent = '✅ 0 €';
      kpiMontant.className = 'fkpi-val success';
      kpiLabel.textContent = 'Toutes les factures sont payées';
    } else {
      const clients = [...new Set(impayees.map(f => f.client).filter(Boolean))];
      kpiMontant.textContent = fmtEur(total);
      kpiMontant.className = 'fkpi-val danger';
      kpiLabel.innerHTML = `${impayees.length} facture${impayees.length > 1 ? 's' : ''} en attente<br><span style="font-size:.72rem;color:var(--text2)">${clients.slice(0, 3).map(c => c.split(' ').slice(0, 3).join(' ')).join(', ')}${clients.length > 3 ? '…' : ''}</span>`;
    }
  }

  const tbody = document.getElementById('creances-tbody');
  if (!tbody) return;
  if (!impayees.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text2);padding:2rem">✅ Aucune créance — toutes les factures sont payées</td></tr>';
    return;
  }
  const now = new Date();
  window._creancesCourantes = {};
  tbody.innerHTML = impayees.map((f, i) => {
    const emise = new Date(f.date_emission + 'T00:00:00');
    const echeance = new Date(emise); echeance.setDate(echeance.getDate() + 30);
    const retard = Math.floor((now - echeance) / 86400000);
    window._creancesCourantes[i] = { ...f, retard, echeance: echeance.toLocaleDateString('fr-FR') };
    const badge = retard > 0
      ? `<span style="font-size:.75rem;background:rgba(244,67,54,.15);color:#f44336;border-radius:6px;padding:2px 8px;font-weight:700">⚠ ${retard} j de retard</span>`
      : `<span style="font-size:.75rem;background:rgba(76,175,80,.15);color:#4CAF50;border-radius:6px;padding:2px 8px">échéance le ${echeance.toLocaleDateString('fr-FR')}</span>`;
    return `<tr>
      <td style="color:var(--text2)">${f.numero}</td>
      <td>${f.client || '—'}</td>
      <td style="font-weight:700;color:var(--gold)">${fmtEur(parseFloat(f.ttc) || 0)}</td>
      <td>${emise.toLocaleDateString('fr-FR')}</td>
      <td>${badge}</td>
      <td>${retard > 0
        ? `<button class="btn-sm" onclick="toggleRelanceFacture(${i})">Relance ▾</button>`
        : '<span style="font-size:.78rem;color:var(--text2)">on attend</span>'}</td>
    </tr>
    ${retard > 0 ? `<tr id="relance-fac-${i}" style="display:none"><td colspan="6" style="background:var(--bg2)">
      <div style="padding:6px 4px">
        <div style="font-size:.78rem;color:var(--text2);margin-bottom:6px">${texteEnteteRelance(retard)} Texte à copier puis coller dans un mail.</div>
        <textarea id="relance-fac-txt-${i}" readonly style="width:100%;min-height:180px;background:var(--bg3);border:1px solid var(--border);border-radius:8px;padding:10px;color:var(--text1);font-size:.85rem;line-height:1.5;font-family:inherit;resize:vertical">${genererRelanceFacture(window._creancesCourantes[i])}</textarea>
        <div style="margin-top:8px"><button class="btn-primary" onclick="copierRelanceFacture(${i})">📋 Copier la relance</button></div>
      </div></td></tr>` : ''}`;
  }).join('');
}

// ---- Relances de paiement (09/09/2026) ----
// Trois paliers selon le retard. Toujours poli : la plupart des clients de Pull Up sont des
// collectivités et des CSE qui paient en fin de circuit administratif, pas des mauvais payeurs.
function texteEnteteRelance(retard) {
  if (retard <= 15) return 'Palier 1 (retard récent) : rappel simple et courtois.';
  if (retard <= 45) return 'Palier 2 : rappel ferme, on redemande une date de paiement.';
  return 'Palier 3 (plus de 45 jours) : dernier rappel avant mise en demeure.';
}

function genererRelanceFacture(f) {
  const montant = (parseFloat(f.ttc) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2 }) + ' €';
  const emise = new Date(f.date_emission + 'T00:00:00').toLocaleDateString('fr-FR');
  const base = `Objet : Facture ${f.numero} (${montant}) : point de règlement\n\nBonjour,\n\n`;
  const pied = `\n\nSi le règlement est déjà parti, merci de ne pas tenir compte de ce message et de m'indiquer simplement la date d'envoi.\n\nBien cordialement,\n\nRomain Capdepont\nPull Up Événements\n0693 81 78 82 / romain@pullup.re`;
  if (f.retard <= 15) {
    return base + `Je me permets un petit rappel au sujet de la facture ${f.numero} d'un montant de ${montant}, émise le ${emise} et arrivée à échéance le ${f.echeance}.\n\nPourriez-vous me confirmer qu'elle est bien engagée au paiement ?` + pied;
  }
  if (f.retard <= 45) {
    return base + `Sauf erreur de ma part, la facture ${f.numero} (${montant}), émise le ${emise}, reste impayée à ce jour. Son échéance était fixée au ${f.echeance}, soit ${f.retard} jours de retard.\n\nPourriez-vous me communiquer la date de règlement prévue ? Si un document vous manque (RIB, bon de commande, procès-verbal de service fait), dites-le moi, je vous l'envoie dans la journée.` + pied;
  }
  return base + `La facture ${f.numero} d'un montant de ${montant}, émise le ${emise} et échue depuis le ${f.echeance}, accuse aujourd'hui ${f.retard} jours de retard, malgré mes précédentes relances.\n\nJe vous remercie de bien vouloir procéder à son règlement sous huitaine. Passé ce délai, je serai contraint d'adresser une mise en demeure et d'appliquer les pénalités de retard prévues à l'article L441-10 du code de commerce (indemnité forfaitaire de 40 € pour frais de recouvrement).\n\nJe reste bien entendu disponible pour en échanger par téléphone.` + pied;
}

function toggleRelanceFacture(i) {
  const tr = document.getElementById('relance-fac-' + i);
  if (tr) tr.style.display = tr.style.display === 'none' ? '' : 'none';
}

function copierRelanceFacture(i) {
  const ta = document.getElementById('relance-fac-txt-' + i);
  if (!ta) return;
  navigator.clipboard.writeText(ta.value).then(() => showToast('Relance copiée, prête à coller dans un mail'))
    .catch(() => { ta.select(); document.execCommand('copy'); showToast('Relance copiée'); });
}

function editFinanceCell(year, month, field, currentVal) {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:300;display:flex;align-items:center;justify-content:center';
  const label = field === 'ca' ? 'CA' : 'Bénéfice';
  const MONTHS_FR = ['','Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  overlay.innerHTML = `
    <div style="background:var(--bg2);border:1px solid var(--border);border-radius:14px;padding:24px 28px;min-width:300px;box-shadow:0 20px 60px rgba(0,0,0,.5)">
      <div style="font-weight:700;font-size:1rem;margin-bottom:16px">Modifier — ${MONTHS_FR[month]} ${year}</div>
      <label style="font-size:.85rem;color:var(--text2);display:block;margin-bottom:6px">${label} (€)</label>
      <input id="fin-edit-input" type="number" step="1" value="${currentVal || ''}" placeholder="0"
        style="width:100%;background:var(--bg3);border:1px solid var(--border);color:var(--text);border-radius:8px;padding:10px 14px;font-size:1rem;margin-bottom:16px;box-sizing:border-box">
      <div style="display:flex;gap:10px;justify-content:flex-end">
        <button onclick="this.closest('[style*=fixed]').remove()" style="background:var(--bg3);border:1px solid var(--border);color:var(--text);border-radius:8px;padding:8px 16px;cursor:pointer">Annuler</button>
        <button id="fin-edit-save" style="background:var(--gold);color:#000;border:none;border-radius:8px;padding:8px 18px;font-weight:700;cursor:pointer">Enregistrer</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const input = overlay.querySelector('#fin-edit-input');
  input.focus(); input.select();
  const save = async () => {
    const val = input.value.trim() === '' ? null : (parseFloat(input.value) ?? 0);
    try {
      await upsertFinanceMonthly(year, month, field, val);
      overlay.remove();
      showToast('Sauvegardé ✓');
      renderFinanceAnalyse();
      if (year === 2026) renderDashboardCA();
    } catch(err) { showToast('Erreur : ' + err.message); }
  };
  overlay.querySelector('#fin-edit-save').addEventListener('click', save);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') overlay.remove(); });
}

// ===== RAPPORTS — tout calculé depuis les factures et la banque Qonto =====
async function renderReports() {
  const reel = await fetchReel(2026);
  const actives = reel.factures.filter(f => f.statut !== 'canceled');

  const kpi = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  kpi('rkpi-factures', actives.length);
  kpi('rkpi-ca', fmtEur(reel.totFacTTC));
  kpi('rkpi-clients', new Set(actives.map(f => (f.client || '').trim()).filter(Boolean)).size);

  // Barres CA facturé par mois
  const bars = document.getElementById('rpt-ca-bars');
  if (bars) {
    const MOIS_C = ['', 'Janv', 'Févr', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];
    const maxCa = Math.max(1, ...Object.values(reel.facMois));
    let html = '';
    for (let m = 1; m <= 12; m++) {
      const ca = reel.facMois[m];
      if (ca === undefined) continue;
      const h = Math.max(6, Math.round((ca / maxCa) * 90));
      html += `<div class="bar-group" title="${MOIS_C[m]} : ${fmtEur(ca)}"><div class="bar ${ca === maxCa ? 'gold' : ''}" style="height:${h}px"></div><span>${MOIS_C[m]}</span></div>`;
    }
    bars.innerHTML = html;
  }

  // Top clients (CA HT facturé)
  const tcEl = document.getElementById('rpt-top-clients');
  if (tcEl) {
    const parClient = {};
    actives.forEach(f => {
      const c = (f.client || '—').trim().split(' ').slice(0, 4).join(' ');
      parClient[c] = (parClient[c] || 0) + (parseFloat(f.ht) || 0);
    });
    const top = Object.entries(parClient).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxC = top.length ? top[0][1] : 1;
    tcEl.innerHTML = top.map(([c, v]) =>
      `<div class="tc-row"><span>${c}</span><div class="tc-bar-wrap"><div class="tc-bar" style="width:${Math.round((v / maxC) * 100)}%"></div></div><span>${fmtEur(v)}</span></div>`
    ).join('');
  }

  // Top prestataires & artistes (montants payés, depuis la banque)
  const tpEl = document.getElementById('rpt-top-prestas');
  if (tpEl) {
    const { data } = await selectTout(() => sb.from('banque_transactions').select('libelle,debit')
      .eq('annee', 2026).eq('categorie', 'Artistes & prestataires').not('debit', 'is', null).order('transaction_id'));
    const parPresta = {};
    (data || []).forEach(t => {
      const p = (t.libelle || '—').trim();
      parPresta[p] = (parPresta[p] || 0) + (parseFloat(t.debit) || 0);
    });
    const top = Object.entries(parPresta).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxP = top.length ? top[0][1] : 1;
    tpEl.innerHTML = top.map(([p, v]) =>
      `<div class="tc-row"><span>${p}</span><div class="tc-bar-wrap"><div class="tc-bar" style="width:${Math.round((v / maxP) * 100)}%"></div></div><span>${fmtEur(v)}</span></div>`
    ).join('') || '<p style="color:var(--text2);font-size:.85rem">Aucune donnée</p>';
  }

  // Panier moyen
  const pEl = document.getElementById('rpt-panier');
  if (pEl && actives.length) {
    pEl.textContent = fmtEur(reel.totFacTTC / actives.length);
    const sub = document.getElementById('rpt-panier-sub');
    if (sub) sub.textContent = `${fmtEur(reel.totFacTTC)} TTC facturés ÷ ${actives.length} factures`;
  }
}

// PWA Service Worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
}

// Init géré par supabase.js (boot → login ou app)

// Focus plein écran d'une colonne de tâches
let _focusedCol = null;
function focusPersonCol(name) {
  const board = document.getElementById('person-board');
  const col = document.getElementById('col-' + name);
  if (!board || !col) return;

  if (_focusedCol === name) {
    // Retour à la vue normale
    _focusedCol = null;
    board.classList.remove('focus-mode');
    board.querySelectorAll('.person-col').forEach(c => { c.style.display = ''; });
    const btn = document.getElementById('tasks-focus-back');
    if (btn) btn.remove();
  } else {
    // Mode focus grille
    _focusedCol = name;
    board.classList.add('focus-mode');
    board.querySelectorAll('.person-col').forEach(c => {
      c.style.display = (c.id === 'col-' + name) ? '' : 'none';
    });
    // Bouton retour
    if (!document.getElementById('tasks-focus-back')) {
      const btn = document.createElement('button');
      btn.id = 'tasks-focus-back';
      btn.textContent = '← Voir tous';
      btn.className = 'btn-outline';
      btn.style.cssText = 'margin-bottom:12px;display:block';
      btn.onclick = () => focusPersonCol(name);
      board.parentNode.insertBefore(btn, board);
    }
  }
}

// Drag & drop tableau de bord désactivé
/* (function initDashboardDrag() {
  const grid = document.getElementById('dashboard-grid');
  if (!grid) return;

  // Restaurer l'ordre sauvegardé
  const saved = localStorage.getItem('pullup_dashboard_order');
  if (saved) {
    try {
      JSON.parse(saved).forEach(id => {
        const el = grid.querySelector(`[data-dash-id="${id}"]`);
        if (el) grid.appendChild(el);
      });
    } catch(e) {}
  }

  function saveDashOrder() {
    const order = [...grid.querySelectorAll('[data-dash-id]')].map(el => el.dataset.dashId);
    localStorage.setItem('pullup_dashboard_order', JSON.stringify(order));
  }

  let dragEl = null, touchEl = null, touchClone = null;

  grid.querySelectorAll('[data-dash-id]').forEach(card => {
    // Desktop
    card.setAttribute('draggable', 'true');
    card.addEventListener('dragstart', e => {
      dragEl = card;
      card.style.opacity = '.4';
      e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => {
      dragEl = null;
      card.style.opacity = '';
      grid.querySelectorAll('[data-dash-id]').forEach(c => c.style.outline = '');
      saveDashOrder();
    });
    card.addEventListener('dragover', e => {
      e.preventDefault();
      if (!dragEl || dragEl === card) return;
      const r = card.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      grid.querySelectorAll('[data-dash-id]').forEach(c => c.style.outline = '');
      card.style.outline = '2px solid var(--gold)';
      if (after) card.after(dragEl); else card.before(dragEl);
    });
    card.addEventListener('dragleave', () => card.style.outline = '');

    // Touch
    card.addEventListener('touchstart', e => {
      touchEl = card;
      touchClone = card.cloneNode(true);
      const r = card.getBoundingClientRect();
      touchClone.style.cssText = `position:fixed;top:${r.top}px;left:${r.left}px;width:${r.width}px;opacity:.85;z-index:9999;pointer-events:none;border-radius:12px;background:var(--bg3);box-shadow:0 8px 32px rgba(0,0,0,.5)`;
      document.body.appendChild(touchClone);
      card.style.opacity = '.3';
    }, { passive: true });

    card.addEventListener('touchmove', e => {
      if (!touchEl) return;
      e.preventDefault();
      const t = e.touches[0];
      if (touchClone) { touchClone.style.top = (t.clientY - 40) + 'px'; touchClone.style.left = touchClone.style.left; }
      const target = [...grid.querySelectorAll('[data-dash-id]')].find(c => {
        if (c === touchEl) return false;
        const r = c.getBoundingClientRect();
        return t.clientY >= r.top && t.clientY <= r.bottom && t.clientX >= r.left && t.clientX <= r.right;
      });
      grid.querySelectorAll('[data-dash-id]').forEach(c => c.style.outline = '');
      if (target) {
        const r = target.getBoundingClientRect();
        target.style.outline = '2px solid var(--gold)';
        if (t.clientY > r.top + r.height / 2) target.after(touchEl); else target.before(touchEl);
      }
    }, { passive: false });

    card.addEventListener('touchend', () => {
      if (!touchEl) return;
      touchEl.style.opacity = '';
      if (touchClone) { touchClone.remove(); touchClone = null; }
      grid.querySelectorAll('[data-dash-id]').forEach(c => c.style.outline = '');
      saveDashOrder();
      touchEl = null;
    });
  });
})(); */

// ===== DRAG & DROP STATS GRID (cartes du haut) désactivé =====
/* (function initStatsDrag() {
  const grid = document.getElementById('stats-grid');
  if (!grid) return;

  const saved = localStorage.getItem('pullup_stats_order');
  if (saved) {
    try {
      JSON.parse(saved).forEach(id => {
        const el = grid.querySelector(`[data-stat-id="${id}"]`);
        if (el) grid.appendChild(el);
      });
    } catch(e) {}
  }

  function saveOrder() {
    const order = [...grid.querySelectorAll('[data-stat-id]')].map(el => el.dataset.statId);
    localStorage.setItem('pullup_stats_order', JSON.stringify(order));
  }

  let dragEl = null, touchEl = null, touchClone = null;

  grid.querySelectorAll('[data-stat-id]').forEach(card => {
    card.setAttribute('draggable', 'true');

    card.addEventListener('dragstart', e => {
      dragEl = card; card.style.opacity = '.4';
      e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => {
      dragEl = null; card.style.opacity = '';
      grid.querySelectorAll('[data-stat-id]').forEach(c => c.style.outline = '');
      saveOrder();
    });
    card.addEventListener('dragover', e => {
      e.preventDefault();
      if (!dragEl || dragEl === card) return;
      grid.querySelectorAll('[data-stat-id]').forEach(c => c.style.outline = '');
      card.style.outline = '2px solid var(--gold)';
      const r = card.getBoundingClientRect();
      if (e.clientX > r.left + r.width / 2) card.after(dragEl); else card.before(dragEl);
    });
    card.addEventListener('dragleave', () => card.style.outline = '');

    card.addEventListener('touchstart', e => {
      touchEl = card;
      const r = card.getBoundingClientRect();
      touchClone = card.cloneNode(true);
      touchClone.style.cssText = `position:fixed;top:${r.top}px;left:${r.left}px;width:${r.width}px;height:${r.height}px;opacity:.85;z-index:9999;pointer-events:none;border-radius:12px;background:var(--bg3);box-shadow:0 8px 32px rgba(0,0,0,.5)`;
      document.body.appendChild(touchClone);
      card.style.opacity = '.3';
    }, { passive: true });

    card.addEventListener('touchmove', e => {
      if (!touchEl) return;
      e.preventDefault();
      const t = e.touches[0];
      if (touchClone) { touchClone.style.top = (t.clientY - 40) + 'px'; touchClone.style.left = (t.clientX - 80) + 'px'; }
      const target = [...grid.querySelectorAll('[data-stat-id]')].find(c => {
        if (c === touchEl) return false;
        const r = c.getBoundingClientRect();
        return t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom;
      });
      grid.querySelectorAll('[data-stat-id]').forEach(c => c.style.outline = '');
      if (target) {
        target.style.outline = '2px solid var(--gold)';
        const r = target.getBoundingClientRect();
        if (t.clientX > r.left + r.width / 2) target.after(touchEl); else target.before(touchEl);
      }
    }, { passive: false });

    card.addEventListener('touchend', () => {
      if (!touchEl) return;
      touchEl.style.opacity = '';
      if (touchClone) { touchClone.remove(); touchClone = null; }
      grid.querySelectorAll('[data-stat-id]').forEach(c => c.style.outline = '');
      saveOrder();
      touchEl = null;
    });
  });
})(); */

// ---- Repère de version visible (09/09/2026) ----
// Flora ne voyait pas un déploiement : son navigateur avait gardé l'ancien supabase.js, car son
// adresse (?v=…) n'avait pas changé. deploy.sh horodate désormais les scripts à chaque envoi ;
// ici on affiche cette empreinte en bas du menu pour que chacun puisse vérifier sa version.
function versionChargee() {
  const s = (document.querySelector('script[src*="app.js?v="]') || {}).src || '';
  return (s.match(/v=([0-9a-zA-Z._-]+)/) || [])[1] || '';
}

// 20260909t0930 → « 09/09/2026 à 09:30 » ; tout autre format est affiché tel quel
function versionLisible(v) {
  const m = /^(\d{4})(\d{2})(\d{2})t(\d{2})(\d{2})$/.exec(v || '');
  if (m) return `${m[3]}/${m[2]}/${m[1]} à ${m[4]}:${m[5]}`;
  const j = /^(\d{4})(\d{2})(\d{2})/.exec(v || '');
  if (j) return `${j[3]}/${j[2]}/${j[1]}`;
  return v || 'inconnue';
}

function afficherVersionApp() {
  const el = document.getElementById('sidebar-version');
  if (!el) return;
  el.innerHTML = `Version du ${versionLisible(versionChargee())}<br><span style="color:var(--gold)">Forcer la mise à jour</span>`;
}
document.addEventListener('DOMContentLoaded', afficherVersionApp);
afficherVersionApp();

// Vide tous les caches, désinscrit le service worker et recharge depuis le serveur
async function forcerMiseAJour() {
  try {
    if (window.caches) { const cles = await caches.keys(); await Promise.all(cles.map(c => caches.delete(c))); }
    if (navigator.serviceWorker) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
    localStorage.removeItem('reload-version-tentee');
  } catch (e) { /* rien à vider */ }
  location.replace(location.pathname + '?maj=' + Date.now());
}

// ---- Fraîcheur de l'app (23/08/2026) : recharge automatique quand une nouvelle version est déployée ----
// GitHub Pages + app installée = index.html parfois servi depuis le cache → Romain voyait l'ancien écran
// après un déploiement. On compare la version de app.js chargée avec celle du index.html en ligne ;
// si elles diffèrent, on recharge une fois (garde anti-boucle via localStorage).
async function verifierVersionApp() {
  try {
    const html = await (await fetch('index.html', { cache: 'no-store' })).text();
    const distante = (html.match(/app\.js\?v=([0-9a-zA-Z._-]+)/) || [])[1];
    const locale = versionChargee();
    if (distante && locale && distante !== locale && localStorage.getItem('reload-version-tentee') !== distante) {
      localStorage.setItem('reload-version-tentee', distante);
      location.reload();
    }
  } catch (e) { /* hors ligne : on réessaiera */ }
}
verifierVersionApp();
setInterval(verifierVersionApp, 10 * 60 * 1000);

// ─── Positions Google (suivi hebdo Search Console) ────────────────────────────
// Lit le fichier statique data/positions-hebdo.csv (rempli chaque semaine par
// ~/pullup-scripts-seo/suivi-positions-hebdo.py) : aucune table Supabase.
// Règle d'affichage : 4 gros chiffres en haut, le détail replié en dessous.
async function loadPositionsGoogle() {
  const attente = document.getElementById('positions-attente');
  const stats = document.getElementById('positions-stats');
  const contenu = document.getElementById('positions-contenu');
  const maj = document.getElementById('positions-maj');
  if (!contenu) return;

  // 1. Charger et lire le CSV (colonnes : date, site, requête, clics, impressions, position)
  let lignes = [];
  try {
    const texte = await (await fetch('data/positions-hebdo.csv?t=' + Date.now(), { cache: 'no-store' })).text();
    lignes = texte.split('\n').slice(1).map(l => l.trim()).filter(Boolean).map(l => {
      const c = l.split(',');
      return { date: c[0], site: c[1], requete: c[2], clics: +c[3] || 0, impressions: +c[4] || 0, position: c[5] ? +c[5] : null };
    }).filter(r => r.date && r.site && r.requete);
  } catch (e) { lignes = []; }

  if (!lignes.length) {
    if (attente) attente.style.display = '';
    if (stats) stats.style.display = 'none';
    contenu.innerHTML = '';
    if (maj) maj.textContent = '';
    return;
  }
  if (attente) attente.style.display = 'none';
  if (stats) stats.style.display = '';

  // 2. Dernière collecte + collecte précédente (pour la variation)
  const dates = [...new Set(lignes.map(r => r.date))].sort();
  const derniere = dates[dates.length - 1];
  const precedente = dates.length > 1 ? dates[dates.length - 2] : null;
  const actuel = lignes.filter(r => r.date === derniere);
  const avant = {};
  if (precedente) lignes.filter(r => r.date === precedente).forEach(r => { avant[r.site + '|' + r.requete] = r; });
  if (maj) maj.textContent = 'Collecte du ' + new Date(derniere).toLocaleDateString('fr-FR') + ' (28 jours de données Google)' + (precedente ? ', comparée au ' + new Date(precedente).toLocaleDateString('fr-FR') : '');

  // 3. Les 4 gros chiffres : meilleure position par requête (tous sites confondus)
  const meilleure = {};
  actuel.forEach(r => {
    if (r.position === null) return;
    if (!meilleure[r.requete] || r.position < meilleure[r.requete]) meilleure[r.requete] = r.position;
  });
  const top3 = Object.values(meilleure).filter(p => p <= 3).length;
  const page1 = Object.values(meilleure).filter(p => p <= 10).length;
  const clics = actuel.reduce((s, r) => s + r.clics, 0);
  document.getElementById('pos-stat-top3').textContent = top3;
  document.getElementById('pos-stat-page1').textContent = page1;
  document.getElementById('pos-stat-clics').textContent = clics;

  let meilleureProg = null;
  actuel.forEach(r => {
    const a = avant[r.site + '|' + r.requete];
    if (r.position !== null && a && a.position !== null) {
      const v = a.position - r.position; // positif = on monte
      r.variation = Math.round(v * 10) / 10;
      if (v > 0 && (!meilleureProg || v > meilleureProg.variation)) meilleureProg = { requete: r.requete, site: r.site, variation: r.variation };
    } else {
      r.variation = null;
    }
  });
  const progEl = document.getElementById('pos-stat-progression');
  const progDetail = document.getElementById('pos-stat-progression-detail');
  if (meilleureProg) {
    progEl.textContent = '▲ ' + meilleureProg.variation.toLocaleString('fr-FR');
    progEl.style.color = 'var(--success)';
    progDetail.textContent = meilleureProg.requete;
  } else {
    progEl.textContent = '=';
    progEl.style.color = '';
    progDetail.textContent = precedente ? 'Pas de progression cette semaine' : 'Visible dès la 2e collecte';
  }

  // 4. Détail replié : tableau requête × site × position, trié de la meilleure à la moins bonne
  const classees = actuel.filter(r => r.position !== null).sort((a, b) => a.position - b.position);
  const sansPosition = [...new Set(actuel.map(r => r.requete))].filter(q => !(q in meilleure)).sort();

  const fleche = r => {
    if (r.variation === null || r.variation === undefined) return '<span style="color:var(--text2)">nouveau</span>';
    if (r.variation > 0) return '<span style="color:var(--success);font-weight:600">▲ ' + r.variation.toLocaleString('fr-FR') + '</span>';
    if (r.variation < 0) return '<span style="color:var(--danger);font-weight:600">▼ ' + Math.abs(r.variation).toLocaleString('fr-FR') + '</span>';
    return '<span style="color:var(--text2)">=</span>';
  };
  const badgePos = p => {
    const couleur = p <= 3 ? 'var(--success)' : (p <= 10 ? 'var(--gold)' : 'var(--text2)');
    return '<strong style="color:' + couleur + '">' + p.toLocaleString('fr-FR') + '</strong>';
  };

  let html = '<details class="card" style="padding:0" open>'
    + '<summary style="cursor:pointer;padding:14px 16px;font-weight:600;list-style:none">Détail des positions (' + classees.length + ' lignes avec données)'
    + ' <span style="float:right;color:var(--text2);font-size:.8rem;font-weight:400">ouvrir / fermer</span></summary>'
    + '<div class="events-table-wrap"><table class="data-table"><thead><tr>'
    + '<th>Requête</th><th>Site</th><th>Position</th><th>Variation</th><th>Clics</th><th>Impressions</th>'
    + '</tr></thead><tbody>'
    + classees.map(r => '<tr><td>' + r.requete + '</td><td style="color:var(--text2)">' + r.site + '</td>'
      + '<td>' + badgePos(r.position) + '</td><td>' + fleche(r) + '</td>'
      + '<td>' + r.clics.toLocaleString('fr-FR') + '</td><td>' + r.impressions.toLocaleString('fr-FR') + '</td></tr>').join('')
    + '</tbody></table></div></details>';

  if (sansPosition.length) {
    html += '<details class="card" style="padding:0;margin-top:14px">'
      + '<summary style="cursor:pointer;padding:14px 16px;font-weight:600;list-style:none">Requêtes encore invisibles (' + sansPosition.length + ')'
      + ' <span style="float:right;color:var(--text2);font-size:.8rem;font-weight:400">aucune impression Google sur 28 jours</span></summary>'
      + '<div style="padding:0 16px 14px;color:var(--text2);font-size:.85rem;line-height:1.9">' + sansPosition.join('<br>') + '</div></details>';
  }

  contenu.innerHTML = html;
}

// ─── Bandeau avis Google (machine à avis) ─────────────────────────────────────
// Chiffre lu dans data/avis.json (mis à jour par ~/pullup-brand/maj-avis.py,
// appelé par la tâche du lundi 9 h). Aucune table Supabase.
async function renderAvisBandeau() {
  const bandeau = document.getElementById('avis-bandeau');
  if (!bandeau) return;
  try {
    const a = await (await fetch('data/avis.json?t=' + Date.now(), { cache: 'no-store' })).json();
    const n = a.googleReviewCount || 0;
    const objectif = a.objectif || 150;
    const pct = Math.min(100, Math.round(n / objectif * 100));
    bandeau.innerHTML = '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">'
      + '<span style="font-size:1.4rem">⭐</span>'
      + '<div style="flex:1;min-width:220px">'
      + '<div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px">'
      + '<strong>Avis Google : ' + n + ' / objectif ' + objectif + ' au ' + (a.echeanceTexte || '31 décembre 2026') + '</strong>'
      + '<span style="font-size:.78rem;color:var(--text2)">mis à jour le ' + (a.lastUpdated ? new Date(a.lastUpdated).toLocaleDateString('fr-FR') : '?') + '</span>'
      + '</div>'
      + '<div style="height:8px;background:var(--border);border-radius:4px;margin-top:8px;overflow:hidden">'
      + '<div style="height:100%;width:' + pct + '%;background:linear-gradient(90deg,var(--gold),#e8b84a);border-radius:4px"></div>'
      + '</div></div>'
      + '<span style="font-weight:700;color:var(--gold);font-size:1.1rem">' + pct + ' %</span></div>';
    bandeau.style.display = '';
  } catch (e) { bandeau.style.display = 'none'; }
}
document.addEventListener('DOMContentLoaded', () => renderAvisBandeau());
if (document.readyState !== 'loading') renderAvisBandeau();

// ─── Citations externes (checklist NAP) ───────────────────────────────────────
// Source : data/citations-nap.json du dépôt Hub (état vérifié, versionné).
// Les modifications faites ici (statut, date, notes) sont gardées dans le
// navigateur (localStorage) : pour une mise à jour durable et partagée,
// modifier le fichier data/citations-nap.json puis déployer le Hub.
const CITATIONS_STATUTS = ['conforme', 'à corriger', 'à créer', 'à contrôler', 'inscrit', 'non confirmé', 'fermé'];

function citationsOverlay() {
  try { return JSON.parse(localStorage.getItem('pullup_citations_nap') || '{}'); }
  catch (e) { return {}; }
}

function citationBadge(statut) {
  const couleurs = {
    'conforme': 'var(--success)', 'inscrit': 'var(--success)',
    'à corriger': '#f44336', 'à créer': 'var(--gold)',
    'à contrôler': 'var(--text2)', 'non confirmé': 'var(--text2)', 'fermé': '#f44336'
  };
  const c = couleurs[statut] || 'var(--text2)';
  return '<span style="color:' + c + ';font-weight:600">' + statut + '</span>';
}

function editerNoteCitation(id) {
  const c = (window._citationsCourantes || {})[id];
  const n = prompt('Note pour ' + (c ? c.plateforme : id) + ' :', c ? (c.notes || '') : '');
  if (n !== null) majCitation(id, 'notes', n);
}

function majCitation(id, champ, valeur) {
  const o = citationsOverlay();
  o[id] = o[id] || {};
  o[id][champ] = valeur;
  if (champ === 'statut') o[id]['dernier_controle'] = new Date().toISOString().slice(0, 10);
  localStorage.setItem('pullup_citations_nap', JSON.stringify(o));
  loadCitationsNap();
}

async function loadCitationsNap() {
  const stats = document.getElementById('citations-stats');
  const contenu = document.getElementById('citations-contenu');
  const maj = document.getElementById('citations-maj');
  if (!contenu) return;
  let base;
  try {
    base = await (await fetch('data/citations-nap.json?t=' + Date.now(), { cache: 'no-store' })).json();
  } catch (e) {
    contenu.innerHTML = '<div class="card"><p style="color:var(--text2);padding:1rem">Fichier data/citations-nap.json introuvable.</p></div>';
    return;
  }
  const overlay = citationsOverlay();
  const lignes = (base.citations || []).map(c => Object.assign({}, c, overlay[c.id] || {}));
  window._citationsCourantes = {};
  lignes.forEach(c => { window._citationsCourantes[c.id] = c; });
  if (maj) maj.textContent = 'État vérifié du ' + new Date(base.lastUpdated).toLocaleDateString('fr-FR') + ' (contrôle mensuel)';

  // Les gros chiffres
  const compte = s => lignes.filter(l => l.statut === s).length;
  const ok = compte('conforme') + compte('inscrit');
  document.getElementById('cit-stat-ok').textContent = ok;
  document.getElementById('cit-stat-corriger').textContent = compte('à corriger');
  document.getElementById('cit-stat-creer').textContent = compte('à créer');
  document.getElementById('cit-stat-controler').textContent = compte('à contrôler') + compte('non confirmé');
  if (stats) stats.style.display = '';

  const ligne = c => {
    const local = overlay[c.id] ? ' <span title="Modifié sur ce navigateur seulement" style="color:var(--gold)">●</span>' : '';
    return '<tr>'
      + '<td><strong>' + c.plateforme + '</strong>' + local + '<br><a href="' + c.url + '" target="_blank" rel="noopener" style="font-size:.75rem;color:var(--text2)">' + c.url.replace('https://', '').slice(0, 45) + '</a></td>'
      + '<td>' + (c.nom_affiche || '<span style="color:var(--text3)">à relever</span>') + '</td>'
      + '<td>' + (c.adresse_affichee || '<span style="color:var(--text3)">à relever</span>') + '</td>'
      + '<td>' + (c.cp || '') + '</td>'
      + '<td>' + (c.telephone || '') + '</td>'
      + '<td><select onchange="majCitation(\'' + c.id + '\',\'statut\',this.value)" style="background:transparent;border:1px solid var(--border);border-radius:6px;padding:4px;color:inherit">'
      + CITATIONS_STATUTS.map(s => '<option' + (s === c.statut ? ' selected' : '') + '>' + s + '</option>').join('') + '</select><br>' + citationBadge(c.statut) + '</td>'
      + '<td>' + (c.dernier_controle ? new Date(c.dernier_controle).toLocaleDateString('fr-FR') : '<span style="color:var(--text3)">jamais</span>') + '</td>'
      + '<td style="max-width:220px;font-size:.8rem;color:var(--text2)">' + (c.notes || '')
      + ' <a href="#" onclick="event.preventDefault();editerNoteCitation(\'' + c.id + '\')" title="Modifier la note" style="color:var(--gold)">✎</a></td>'
      + '</tr>';
  };

  contenu.innerHTML = '<div class="card" style="padding:0">'
    + '<div class="events-table-wrap"><table class="data-table"><thead><tr>'
    + '<th>Plateforme</th><th>Nom affiché</th><th>Adresse affichée</th><th>CP</th><th>Téléphone</th><th>Statut</th><th>Dernier contrôle</th><th>Notes</th>'
    + '</tr></thead><tbody>' + lignes.map(ligne).join('') + '</tbody></table></div></div>'
    + '<p style="font-size:.78rem;color:var(--text2);margin-top:10px">Référence NAP : Pull Up Événements, 6 Impasse des Sœurs Brontë, 97430 Le Tampon, 0693 81 78 82. '
    + 'Les changements de statut et de notes faits ici restent sur CE navigateur. Pour une mise à jour durable et partagée : modifier data/citations-nap.json dans le dépôt du Hub puis déployer.</p>';
}

// =============================================
// POSTS GOOGLE — générateur de posts fiche Google Business
// Liste les événements au statut « Terminé » récemment passés et
// prépare pour chacun un texte prêt à copier (pas d'API : Romain
// publie lui-même depuis son compte Google Business).
// =============================================

// Sites de destination : le lien du post pointe vers la page service
// qui correspond au type d'événement (déduit des mots du nom, des notes
// et du lieu). L'ordre compte : premier match gagnant.
const GPOSTS_SITES = [
  { url: 'https://teambuilding974.re', label: 'teambuilding974.re', mots: ['team building', 'teambuilding', 'team-building', 'cohésion', 'cohesion', 'olympiade', 'totem', 'koh lanta', 'incentive'] },
  { url: 'https://arbredenoel974.re', label: 'arbredenoel974.re', mots: ['noël', 'noel', 'père noël', 'pere noel', 'hotte'] },
  { url: 'https://productionvideo974.re', label: 'productionvideo974.re', mots: ['vidéo', 'video', 'captation', 'aftermovie', 'tournage', 'drone', 'montage', 'film'] },
  { url: 'https://hotesse-reunion.re', label: 'hotesse-reunion.re', mots: ['hôtesse', 'hotesse', 'hôtesses', 'hotesses', 'émargement', 'emargement', 'accueil vip'] },
  { url: 'https://seminaire974.re', label: 'seminaire974.re', mots: ['séminaire', 'seminaire', 'convention', 'congrès', 'congres', 'conférence', 'conference', 'plénière', 'pleniere'] },
  { url: 'https://animationenfant974.re', label: 'animationenfant974.re', mots: ['enfant', 'kermesse', 'mascotte', 'gonflable', 'maquillage', 'sculpture ballon', 'chasse aux oeufs', 'chasse aux œufs'] },
  { url: 'https://soiree974.re', label: 'soiree974.re', mots: ['soirée', 'soiree', 'gala', 'dj ', 'concert', 'cocktail', 'vœux', 'voeux', 'inauguration'] },
  { url: 'https://pullup.re', label: 'pullup.re', mots: [] }
];

function gpostsDevinerSite(ev) {
  const texte = ((ev.name || '') + ' ' + (ev.notes || '') + ' ' + (ev.location || '')).toLowerCase();
  for (const site of GPOSTS_SITES) {
    if (site.mots.some(m => texte.includes(m))) return site.url;
  }
  return 'https://pullup.re';
}

// Gabarits variés : chaque événement démarre sur un gabarit différent
// (déterminé par son id) et le bouton « Autre formule » fait tourner.
// Règles : ton simple et chaleureux, jamais de tiret cadratin, jamais
// « depuis 2017 » seul (si ancienneté : « marque créée en 2017, société depuis 2022 »).
const GPOSTS_GABARITS = [
  function (c) {
    return 'Belle journée pour Pull Up Événements : ' + c.quoi + c.fragClient + c.fragLieu + c.fragNbVirgule + '. Merci pour la confiance et pour l\'énergie, on a passé un très bon moment ensemble.'
      + '\n\nEnvie de vivre la même chose avec votre équipe ? Demandez votre devis, réponse en 24 h : ' + c.lien;
  },
  function (c) {
    return c.quoi + c.fragClient + ' : mission accomplie !' + (c.nb ? ' ' + c.nb + ' participants' : ' Une belle équipe réunie') + c.fragLieu + ', des sourires du début à la fin et une organisation réglée comme du papier à musique.'
      + '\n\nVous préparez un événement à La Réunion ? Parlez-nous de votre projet : ' + c.lien;
  },
  function (c) {
    return 'Retour en images sur ' + c.quoi + c.fragClient + '.' + (c.nb ? ' ' + c.nb + ' personnes réunies' + c.fragLieu + ',' : ' Une équipe réunie' + c.fragLieu + ',') + ' une ambiance au top et un client heureux : c\'est exactement pour ça qu\'on fait ce métier.'
      + '\n\nOn organise le vôtre quand vous voulez, devis en 24 h : ' + c.lien;
  },
  function (c) {
    return 'Encore un bel événement de fait : ' + c.quoi + c.fragClient + c.fragLieu + '.' + (c.nb ? ' Avec ' + c.nb + ' participants au compteur, l\'équipe Pull Up a mis toute son énergie pour que chacun reparte avec le sourire.' : ' L\'équipe Pull Up a mis toute son énergie pour que chacun reparte avec le sourire.')
      + '\n\nRacontez-nous votre projet, on s\'occupe du reste : ' + c.lien;
  },
  function (c) {
    return 'Merci' + (c.fragClientNu ? ' à ' + c.fragClientNu : ' à notre client') + ' pour sa confiance : ' + c.quoi + c.fragLieu + ', c\'était un vrai plaisir à organiser et à animer.' + (c.nb ? ' ' + c.nb + ' participants, zéro temps mort, que des bons souvenirs.' : ' Zéro temps mort, que des bons souvenirs.')
      + '\n\nVotre équipe mérite aussi son moment : demandez votre devis, réponse en 24 h : ' + c.lien;
  },
  function (c) {
    return 'Ça, c\'est fait ! ' + c.quoi + c.fragClient + c.fragNbAvec + c.fragLieu + '. Une préparation aux petits oignons, une équipe d\'animateurs à fond et un public conquis.'
      + '\n\nUn événement en tête pour les prochains mois ? Écrivez-nous, on vous répond en 24 h : ' + c.lien;
  }
];

// État local de la page (formule choisie, client cité ou non, site du lien)
const _gpostsEtat = {};
let _gpostsEvents = [];

function gpostsContexte(ev, etat) {
  const citer = etat.citer !== false;
  const client = (ev.client || '').trim();
  const nb = parseInt(ev.participants) || 0;
  const lieu = (ev.location || '').trim();
  return {
    quoi: (ev.name || 'notre dernier événement').trim(),
    fragClient: (citer && client) ? ' pour ' + client : '',
    fragClientNu: (citer && client) ? client : '',
    nb: nb || 0,
    fragNbVirgule: nb ? ', avec ' + nb + ' participants' : '',
    fragNbAvec: nb ? ' avec ' + nb + ' participants' : '',
    fragLieu: lieu ? ' à ' + lieu : '',
    lien: etat.site
  };
}

function gpostsTexte(ev) {
  const etat = _gpostsEtat[ev.id];
  const idx = ((etat.tpl % GPOSTS_GABARITS.length) + GPOSTS_GABARITS.length) % GPOSTS_GABARITS.length;
  return GPOSTS_GABARITS[idx](gpostsContexte(ev, etat));
}

function gpostsGraine(id) {
  let h = 0;
  const s = String(id);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997;
  return h;
}

function gpostsRafraichirCarte(id) {
  const ev = _gpostsEvents.find(e => String(e.id) === String(id));
  const zone = document.getElementById('gpost-texte-' + id);
  if (ev && zone) zone.value = gpostsTexte(ev);
}

function gpostsAutreFormule(id) {
  _gpostsEtat[id].tpl++;
  gpostsRafraichirCarte(id);
}

function gpostsCiterClient(id, coche) {
  _gpostsEtat[id].citer = coche;
  gpostsRafraichirCarte(id);
}

function gpostsChangerSite(id, url) {
  _gpostsEtat[id].site = url;
  gpostsRafraichirCarte(id);
}

function gpostsCopier(id) {
  const zone = document.getElementById('gpost-texte-' + id);
  if (!zone) return;
  const texte = zone.value;
  const ok = () => showToast('Texte copié, prêt à coller dans Google Business ✓');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(texte).then(ok).catch(() => { zone.select(); document.execCommand('copy'); ok(); });
  } else {
    zone.select(); document.execCommand('copy'); ok();
  }
}

async function loadPostsGoogle() {
  const contenu = document.getElementById('gposts-contenu');
  if (!contenu) return;
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  let events = [];
  try {
    events = await fetchEvents();
  } catch (e) {
    contenu.innerHTML = '<div class="card"><p style="color:var(--text2);padding:1.5rem">Impossible de charger les événements : ' + esc(e.message || e) + '</p></div>';
    return;
  }
  const aujourdhui = new Date(); aujourdhui.setHours(23, 59, 59, 999);
  const limite = new Date(); limite.setDate(limite.getDate() - 180);

  const termines = (events || [])
    .filter(ev => ev.status === 'Terminé' && ev.event_date && new Date(ev.event_date) <= aujourdhui && new Date(ev.event_date) >= limite)
    .sort((a, b) => new Date(b.event_date) - new Date(a.event_date))
    .slice(0, 12);

  const passesNonTermines = (events || []).filter(ev =>
    ev.event_date && new Date(ev.event_date) < aujourdhui
    && (ev.status === 'Confirmé' || ev.status === 'En préparation')
    && new Date(ev.event_date) >= limite).length;

  _gpostsEvents = termines;

  if (!termines.length) {
    contenu.innerHTML = '<div class="card"><p style="color:var(--text2);text-align:center;padding:2rem">Aucun événement au statut « Terminé » sur les 6 derniers mois.<br>'
      + '<span style="font-size:.8rem">Passez un événement réalisé au statut « Terminé » dans l\'onglet Événements et il apparaîtra ici avec son post prêt à copier.</span></p></div>'
      + (passesNonTermines ? '<p style="font-size:.8rem;color:var(--text2);margin-top:10px">' + passesNonTermines + ' événement(s) à date passée sont encore « Confirmé » ou « En préparation » : pensez à les passer en « Terminé ».</p>' : '');
    return;
  }

  const cartes = termines.map(ev => {
    if (!_gpostsEtat[ev.id]) {
      _gpostsEtat[ev.id] = { tpl: gpostsGraine(ev.id), citer: true, site: gpostsDevinerSite(ev) };
    }
    const etat = _gpostsEtat[ev.id];
    const date = ev.event_date ? new Date(ev.event_date).toLocaleDateString('fr-FR') : '';
    const infos = [date, ev.client ? esc(ev.client) : '', ev.participants ? ev.participants + ' pers.' : '', ev.location ? esc(ev.location) : ''].filter(Boolean).join(' · ');
    return '<div class="card" style="margin-bottom:16px">'
      + '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:10px">'
      + '<div><strong style="font-size:1rem">' + esc(ev.name) + '</strong><br><span style="font-size:.8rem;color:var(--text2)">' + infos + '</span></div>'
      + '<span class="badge badge-info" style="flex-shrink:0">Terminé</span>'
      + '</div>'
      + '<textarea id="gpost-texte-' + ev.id + '" rows="6" style="width:100%;background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:8px;padding:10px;font-size:.88rem;line-height:1.5;resize:vertical">' + esc(gpostsTexte(ev)) + '</textarea>'
      + '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:10px">'
      + '<button class="btn-primary" onclick="gpostsCopier(\'' + ev.id + '\')">Copier le texte</button>'
      + '<button class="btn-secondary" onclick="gpostsAutreFormule(\'' + ev.id + '\')">Autre formule</button>'
      + '<label style="display:flex;align-items:center;gap:6px;margin:0;cursor:pointer;font-size:.82rem;font-weight:400"><input type="checkbox"' + (etat.citer ? ' checked' : '') + ' onchange="gpostsCiterClient(\'' + ev.id + '\', this.checked)"> Citer le client</label>'
      + '<label style="display:flex;align-items:center;gap:6px;margin:0;font-size:.82rem;font-weight:400">Lien du post :'
      + '<select onchange="gpostsChangerSite(\'' + ev.id + '\', this.value)" style="background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:4px 8px;font-size:.8rem;cursor:pointer">'
      + GPOSTS_SITES.map(s => '<option value="' + s.url + '"' + (etat.site === s.url ? ' selected' : '') + '>' + s.label + '</option>').join('')
      + '</select></label>'
      + '</div>'
      + '<p style="font-size:.78rem;color:var(--gold);margin:10px 0 0">📷 Pensez à joindre une ou deux photos de l\'événement au post : un post avec photo est bien plus vu.</p>'
      + '</div>';
  }).join('');

  contenu.innerHTML =
    '<div class="card" style="margin-bottom:16px;padding:14px 18px"><p style="font-size:.82rem;color:var(--text2);margin:0">'
    + 'Mode d\'emploi : copiez le texte, ouvrez votre fiche Google Business (bouton « Ajouter un post »), collez, joignez une photo de l\'événement et publiez. '
    + 'La case « Citer le client » est à décocher si le client ne doit pas être nommé publiquement. Le lien pointe vers le site du service concerné, changez-le si besoin.</p></div>'
    + cartes
    + (passesNonTermines ? '<p style="font-size:.8rem;color:var(--text2);margin-top:6px">' + passesNonTermines + ' événement(s) à date passée sont encore « Confirmé » ou « En préparation » : passez-les en « Terminé » dans l\'onglet Événements pour générer leur post.</p>' : '');
}

// ─── Acquisition (sessions, devis, appels, avis, positions : 12 semaines) ─────
// Sources : fichiers statiques du dépôt (aucune table Supabase)
//   data/acquisition-ga4.csv  (date,site,sessions,devis_envoye,appel_clic) — futur script GA4
//   data/positions-hebdo.csv  (rempli par ~/pullup-scripts-seo/suivi-positions-hebdo.py)
//   data/rapport-ia.csv       (rempli par ~/pullup-scripts-seo/rapport-ia.py)
//   data/avis.json            (mis à jour par la tâche du lundi)
// Règle d'affichage : 5 gros chiffres en haut, un graphique replié par indicateur.

const ACQ_COULEURS = ['#F5C518', '#4A9EFF', '#FF6B9D', '#9B59B6', '#4CAF50', '#F5A623', '#E53935', '#2196F3', '#26C6DA', '#8D6E63'];

async function acqLireCsv(fichier) {
  try {
    const texte = await (await fetch('data/' + fichier + '?t=' + Date.now(), { cache: 'no-store' })).text();
    if (texte.trim().startsWith('<')) return []; // page 404 HTML
    return texte.split('\n').slice(1).map(l => l.trim()).filter(Boolean).map(l => l.split(','));
  } catch (e) { return []; }
}

// Lundi de la semaine d'une date (pour regrouper les jours en semaines)
function acqLundi(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  if (isNaN(d)) return null;
  const decal = (d.getDay() + 6) % 7; // lundi = 0
  d.setDate(d.getDate() - decal);
  return d.toISOString().slice(0, 10);
}

function acqLabelSemaine(iso) {
  const d = new Date(iso + 'T12:00:00');
  return d.getDate() + '/' + (d.getMonth() + 1);
}

// Graphique en lignes SVG maison (aucune librairie), style du Hub.
// labels : libellés des semaines ; series : [{nom, valeurs:[nombre|null]}]
// options.inverse : axe inversé (positions Google : plus bas = mieux, donc en haut)
function acqGraphe(labels, series, options) {
  const opt = options || {};
  const W = 680, H = 220, ml = 42, mr = 12, mt = 12, mb = 26;
  const iw = W - ml - mr, ih = H - mt - mb;
  const vals = [];
  series.forEach(s => s.valeurs.forEach(v => { if (v !== null && v !== undefined && !isNaN(v)) vals.push(v); }));
  if (!vals.length) return '';
  let min = Math.min(...vals), max = Math.max(...vals);
  if (!opt.inverse && min > 0) min = 0; // les volumes partent de zéro
  if (min === max) { min = Math.max(0, min - 1); max += 1; }
  // Échelle large : repères en entiers ; échelle fine (positions) : une décimale
  const fmt = v => (max - min >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('fr-FR');
  const x = i => ml + (labels.length === 1 ? iw / 2 : i * iw / (labels.length - 1));
  const y = v => {
    const t = (v - min) / (max - min);
    return opt.inverse ? mt + t * ih : mt + (1 - t) * ih;
  };
  let g = '';
  for (let k = 0; k <= 3; k++) {
    const vv = min + (max - min) * k / 3;
    const yy = y(vv);
    g += '<line x1="' + ml + '" y1="' + yy.toFixed(1) + '" x2="' + (W - mr) + '" y2="' + yy.toFixed(1) + '" stroke="var(--border)" stroke-width="1"/>'
      + '<text x="' + (ml - 6) + '" y="' + (yy + 3).toFixed(1) + '" text-anchor="end" font-size="9" fill="var(--text2)">' + fmt(vv) + '</text>';
  }
  const pas = Math.max(1, Math.ceil(labels.length / 6));
  labels.forEach((lb, i) => {
    if (i % pas === 0 || i === labels.length - 1) {
      g += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="9" fill="var(--text2)">' + lb + '</text>';
    }
  });
  series.forEach((s, si) => {
    const couleur = ACQ_COULEURS[si % ACQ_COULEURS.length];
    let chemin = '', debut = true;
    s.valeurs.forEach((v, i) => {
      if (v === null || v === undefined || isNaN(v)) { debut = true; return; }
      chemin += (debut ? 'M' : 'L') + x(i).toFixed(1) + ' ' + y(v).toFixed(1) + ' ';
      debut = false;
      g += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="2.6" fill="' + couleur + '"><title>' + s.nom + ' — semaine du ' + labels[i] + ' : ' + fmt(v) + '</title></circle>';
    });
    if (chemin) g = '<path d="' + chemin.trim() + '" fill="none" stroke="' + couleur + '" stroke-width="2" stroke-linejoin="round"/>' + g;
  });
  const legende = series.length > 1
    ? '<div style="display:flex;flex-wrap:wrap;gap:4px 14px;padding:0 16px 12px;font-size:.75rem;color:var(--text2)">'
      + series.map((s, si) => '<span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:' + ACQ_COULEURS[si % ACQ_COULEURS.length] + ';margin-right:5px"></span>' + s.nom + '</span>').join('')
      + '</div>'
    : '';
  return '<div style="overflow-x:auto;padding:6px 10px"><svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;min-width:420px;max-width:' + W + 'px;display:block">' + g + '</svg></div>' + legende;
}

// Un bloc dépliable : graphique si données, sinon état d'attente propre
function acqBloc(titre, sousTitre, contenuGraphe, debloque) {
  const interieur = contenuGraphe
    ? contenuGraphe
    : '<p style="color:var(--text2);text-align:center;padding:1.6rem 1rem">En attente de la première collecte.<br>'
      + '<span style="font-size:.78rem">' + debloque + '</span></p>';
  return '<details class="card" style="padding:0;margin-bottom:14px">'
    + '<summary style="cursor:pointer;padding:14px 16px;font-weight:600;list-style:none">' + titre
    + ' <span style="float:right;color:var(--text2);font-size:.8rem;font-weight:400">' + (contenuGraphe ? 'ouvrir / fermer' : 'en attente') + '</span>'
    + (sousTitre ? '<div style="font-size:.75rem;color:var(--text2);font-weight:400;margin-top:3px">' + sousTitre + '</div>' : '')
    + '</summary>' + interieur + '</details>';
}

async function loadAcquisition() {
  const contenu = document.getElementById('acq-contenu');
  if (!contenu) return;

  // 1. Les trois sources fichiers, en parallèle
  const [ga4, positions, ia] = await Promise.all([
    acqLireCsv('acquisition-ga4.csv'),
    acqLireCsv('positions-hebdo.csv'),
    acqLireCsv('rapport-ia.csv')
  ]);
  let avis = null;
  try { avis = await (await fetch('data/avis.json?t=' + Date.now(), { cache: 'no-store' })).json(); } catch (e) {}

  const majEl = document.getElementById('acq-maj');
  const poser = (id, valeur, detail) => {
    const el = document.getElementById('acq-stat-' + id);
    const de = document.getElementById('acq-stat-' + id + '-detail');
    if (el) el.textContent = valeur;
    if (de) de.textContent = detail || '';
  };

  // 2. GA4 : lignes (date, site, sessions, devis_envoye, appel_clic) regroupées par semaine
  const ga4Lignes = ga4.map(c => ({
    semaine: acqLundi(c[0]), site: c[1],
    sessions: +c[2] || 0, devis: +c[3] || 0, appels: +c[4] || 0
  })).filter(r => r.semaine && r.site);
  const semainesGa4 = [...new Set(ga4Lignes.map(r => r.semaine))].sort().slice(-12);
  const sitesGa4 = [...new Set(ga4Lignes.map(r => r.site))].sort();

  const serieParSite = champ => sitesGa4.map(site => ({
    nom: site,
    valeurs: semainesGa4.map(sem => {
      const rs = ga4Lignes.filter(r => r.site === site && r.semaine === sem);
      return rs.length ? rs.reduce((t, r) => t + r[champ], 0) : null;
    })
  }));

  if (semainesGa4.length) {
    const derniereSem = semainesGa4[semainesGa4.length - 1];
    const semRows = ga4Lignes.filter(r => r.semaine === derniereSem);
    poser('sessions', semRows.reduce((t, r) => t + r.sessions, 0).toLocaleString('fr-FR'), 'semaine du ' + acqLabelSemaine(derniereSem));
    poser('devis', semRows.reduce((t, r) => t + r.devis, 0).toLocaleString('fr-FR'), 'formulaires envoyés');
    poser('appels', semRows.reduce((t, r) => t + r.appels, 0).toLocaleString('fr-FR'), 'clics sur le numéro');
    if (majEl) majEl.textContent = 'Dernière semaine mesurée : du ' + new Date(derniereSem).toLocaleDateString('fr-FR');
  } else {
    poser('sessions', '—', 'en attente du branchement GA4');
    poser('devis', '—', 'en attente du branchement GA4');
    poser('appels', '—', 'en attente du branchement GA4');
  }

  // 3. Avis Google (déjà branché : data/avis.json)
  if (avis && avis.googleReviewCount) {
    poser('avis', avis.googleReviewCount, 'objectif ' + (avis.objectif || 150) + ' au ' + (avis.echeanceTexte || '31 décembre 2026'));
  } else {
    poser('avis', '—', 'fichier avis.json introuvable');
  }

  // 4. Positions : requêtes en page 1 (même calcul que l'onglet Positions Google)
  const posLignes = positions.map(c => ({ date: c[0], site: c[1], requete: c[2], position: c[5] ? +c[5] : null }))
    .filter(r => r.date && r.requete);
  const datesPos = [...new Set(posLignes.map(r => r.date))].sort();
  if (datesPos.length) {
    const derniere = datesPos[datesPos.length - 1];
    const meilleure = {};
    posLignes.filter(r => r.date === derniere && r.position !== null).forEach(r => {
      if (!meilleure[r.requete] || r.position < meilleure[r.requete]) meilleure[r.requete] = r.position;
    });
    poser('page1', Object.values(meilleure).filter(p => p <= 10).length, 'collecte du ' + new Date(derniere).toLocaleDateString('fr-FR'));
  } else {
    poser('page1', '—', 'en attente de Search Console');
  }

  // 5. Les graphiques repliés, un par indicateur
  const labelsGa4 = semainesGa4.map(acqLabelSemaine);
  const debloqueGa4 = 'Se débloque en branchant l\'API GA4 : mode d\'emploi dans pullup-scripts-seo/README-suivi-positions.md (partie « Sessions et devis GA4 »).';
  const debloquePos = 'Se débloque avec l\'autorisation Search Console : python3 ~/pullup-scripts-seo/suivi-positions-hebdo.py --auth (mode d\'emploi : README-suivi-positions.md, 5 minutes).';
  const debloqueIa = 'Se débloque avec la clé API Anthropic à donner au script ~/pullup-scripts-seo/rapport-ia.py.';

  let html = '';
  html += acqBloc('Sessions par site', '12 semaines glissantes, visites mesurées par GA4',
    semainesGa4.length ? acqGraphe(labelsGa4, serieParSite('sessions')) : '', debloqueGa4);
  html += acqBloc('Devis envoyés par site', '12 semaines glissantes, formulaires de demande de devis',
    semainesGa4.length ? acqGraphe(labelsGa4, serieParSite('devis')) : '', debloqueGa4);
  html += acqBloc('Clics téléphone par site', '12 semaines glissantes, clics sur le numéro',
    semainesGa4.length ? acqGraphe(labelsGa4, serieParSite('appels')) : '', debloqueGa4);

  // Position moyenne des 30 requêtes suivies (meilleure position par requête, moyennée par collecte)
  let graphePos = '';
  if (datesPos.length) {
    const dates12 = datesPos.slice(-12);
    const moyennes = dates12.map(d => {
      const meilleure = {};
      posLignes.filter(r => r.date === d && r.position !== null).forEach(r => {
        if (!meilleure[r.requete] || r.position < meilleure[r.requete]) meilleure[r.requete] = r.position;
      });
      const v = Object.values(meilleure);
      return v.length ? v.reduce((t, p) => t + p, 0) / v.length : null;
    });
    graphePos = acqGraphe(dates12.map(acqLabelSemaine), [{ nom: 'Position moyenne', valeurs: moyennes }], { inverse: true })
      + '<p style="font-size:.75rem;color:var(--text2);padding:0 16px 12px;margin:0">Axe inversé : plus la courbe est haute, mieux les sites sont placés (position 1 = tout en haut).</p>';
  }
  html += acqBloc('Position moyenne des 30 requêtes suivies', 'Meilleure position par requête, moyenne par collecte hebdomadaire', graphePos, debloquePos);

  // Questions IA où Pull Up est cité
  let grapheIa = '';
  const iaLignes = ia.map(c => {
    const cite = c.find(f => { const t = (f || '').trim().toLowerCase(); return t === 'oui' || t === 'non'; });
    return { date: c[0], cite: cite ? cite.trim().toLowerCase() === 'oui' : null };
  }).filter(r => r.date && r.cite !== null);
  const datesIa = [...new Set(iaLignes.map(r => r.date))].sort().slice(-12);
  if (datesIa.length) {
    const valeurs = datesIa.map(d => iaLignes.filter(r => r.date === d && r.cite).length);
    grapheIa = acqGraphe(datesIa.map(acqLabelSemaine), [{ nom: 'Questions avec citation', valeurs }]);
  }
  html += acqBloc('Questions IA où Pull Up est cité', 'Nombre de questions posées aux IA où Pull Up Événements apparaît dans la réponse', grapheIa, debloqueIa);

  contenu.innerHTML = html;
}

// ═════════════════════════════════════════════════════════════════════════════
// DEVIS EN ATTENTE (relances) — session 26.4 du 06/09/2026
// Sources : la table Supabase « devis » (statuts Envoyé / Relancé / Négociation,
// alimentée par Pull Up Assistant) + le fichier de secours data/devis-attente.json
// (fusion par numéro de devis, Supabase prioritaire).
// Les cases « relancé le … » restent dans le navigateur (localStorage).
// Code couleur : jours depuis la DERNIÈRE action (envoi ou relance cochée) :
// vert < 5 j, orange 5 à 12 j, rouge > 12 j.
// ═════════════════════════════════════════════════════════════════════════════

const RELANCE_SIGNATURE = '\n\nBien cordialement,\nRomain Capdepont\nPull Up Événements';

function relanceSalutation(d) {
  const qui = d.salutation || d.contact;
  return qui ? 'Bonjour ' + qui + ',' : 'Bonjour,';
}

// 5 gabarits (team building, Noël, soirée, séminaire, vidéo) + un neutre,
// chacun en 2 paliers : J+5 (doux) et J+12 (avec un élément utile).
// Jamais de remise dans une relance, jamais de tiret long.
const GABARITS_RELANCE = {
  teambuilding: {
    j5: d => relanceSalutation(d) + '\n\nJe me permets de revenir vers vous au sujet de notre proposition de team building (' + d.evenement + ').\n\nOù en êtes-vous de votre réflexion ? Si certains points méritent d\'être ajustés (déroulé, horaires, nombre de participants), on en parle quand vous voulez : le programme s\'adapte facilement.\n\nJe reste à votre écoute.' + RELANCE_SIGNATURE,
    j12: d => relanceSalutation(d) + '\n\nPetit point d\'agenda au sujet de notre proposition de team building (' + d.evenement + ') : nos équipes d\'animation sont très demandées en ce moment et je vous réserve encore la date sans engagement de votre part.\n\nPour vous garantir l\'équipe au complet (animateurs, sono, matériel des épreuves), l\'idéal serait de caler cela dans les prochains jours. Si une question reste ouverte sur le déroulé ou le devis, je suis disponible pour un appel rapide.' + RELANCE_SIGNATURE
  },
  noel: {
    j5: d => relanceSalutation(d) + '\n\nJe reviens vers vous au sujet de notre proposition pour votre événement de fin d\'année (' + d.evenement + ').\n\nOù en êtes-vous de votre réflexion ? Si vous souhaitez ajuster le programme, les animations ou le format, tout reste ouvert à ce stade.\n\nJe reste à votre disposition.' + RELANCE_SIGNATURE,
    j12: d => relanceSalutation(d) + '\n\nJe me permets une relance au sujet de votre événement de fin d\'année (' + d.evenement + ') : le calendrier de décembre se remplit très vite chez nous, plusieurs journées sont déjà réservées.\n\nJe garde encore votre date de côté, mais pour vous assurer l\'équipe et le matériel au complet, le mieux serait de valider rapidement. Un appel de 10 minutes suffit si des questions restent en suspens.' + RELANCE_SIGNATURE
  },
  soiree: {
    j5: d => relanceSalutation(d) + '\n\nJe reviens vers vous concernant notre proposition d\'animation (' + d.evenement + ').\n\nOù en êtes-vous de votre réflexion ? Si le format ou le contenu méritent un ajustement, on peut en reparler simplement, rien n\'est figé.\n\nAu plaisir d\'échanger.' + RELANCE_SIGNATURE,
    j12: d => relanceSalutation(d) + '\n\nJe me permets de revenir vers vous au sujet de notre proposition d\'animation (' + d.evenement + ').\n\nCôté organisation, nous commençons à caler les plannings de nos animateurs sur cette période : je peux encore vous garantir l\'équipe prévue, à condition de confirmer prochainement. Si un point du devis mérite d\'être discuté, je suis joignable quand vous voulez.' + RELANCE_SIGNATURE
  },
  seminaire: {
    j5: d => relanceSalutation(d) + '\n\nJe me permets de revenir vers vous au sujet de notre proposition (' + d.evenement + ').\n\nOù en êtes-vous de votre réflexion ? Si certains éléments doivent évoluer (programme, intervenants, logistique), nous pouvons adapter la proposition sans difficulté.\n\nJe reste à votre écoute.' + RELANCE_SIGNATURE,
    j12: d => relanceSalutation(d) + '\n\nJe reviens vers vous concernant notre proposition (' + d.evenement + ').\n\nPour tenir les dates envisagées, nous devons bientôt bloquer les intervenants et la logistique : je préfère vous le signaler pour que vous gardiez la priorité sur le planning. Si un arbitrage interne est en cours, dites-moi simplement où vous en êtes, cela m\'aide à vous réserver le créneau.' + RELANCE_SIGNATURE
  },
  video: {
    j5: d => relanceSalutation(d) + '\n\nJe reviens vers vous au sujet de notre proposition vidéo (' + d.evenement + ').\n\nOù en êtes-vous de votre réflexion ? Si le périmètre doit bouger (captation, montage, livrables), on ajuste la proposition sans problème.\n\nJe reste à votre disposition.' + RELANCE_SIGNATURE,
    j12: d => relanceSalutation(d) + '\n\nJe me permets une relance concernant notre proposition vidéo (' + d.evenement + ').\n\nNotre planning de tournage et de montage se remplit sur cette période : pour vous garantir l\'équipe technique et la livraison des films dans les délais, l\'idéal serait de confirmer prochainement. Je suis disponible pour un point rapide si besoin.' + RELANCE_SIGNATURE
  },
  autre: {
    j5: d => relanceSalutation(d) + '\n\nJe me permets de revenir vers vous au sujet de notre proposition (' + d.evenement + ').\n\nOù en êtes-vous de votre réflexion ? Si certains points méritent d\'être précisés ou ajustés, je suis à votre écoute.\n\nBonne journée.' + RELANCE_SIGNATURE,
    j12: d => relanceSalutation(d) + '\n\nJe reviens vers vous concernant notre proposition (' + d.evenement + ').\n\nPour vous garantir l\'équipe et la logistique prévues à cette date, nous aurions besoin d\'une confirmation prochainement : je vous réserve encore le créneau. Si une question reste ouverte, un appel rapide suffit à la régler.' + RELANCE_SIGNATURE
  }
};

const RELANCE_TYPE_LABEL = { teambuilding: 'Team building', noel: 'Noël', soiree: 'Soirée / animation', seminaire: 'Séminaire', video: 'Vidéo', autre: 'Autre' };

function relancesOverlay() {
  try { return JSON.parse(localStorage.getItem('pullup_relances_devis') || '{}'); }
  catch (e) { return {}; }
}

function relanceTypeDepuisTexte(t) {
  const s = (t || '').toLowerCase();
  if (s.includes('team')) return 'teambuilding';
  if (s.includes('noël') || s.includes('noel') || s.includes('arbre')) return 'noel';
  if (s.includes('soir')) return 'soiree';
  if (s.includes('séminaire') || s.includes('seminaire') || s.includes('cohésion') || s.includes('cohesion')) return 'seminaire';
  if (s.includes('vid')) return 'video';
  return 'autre';
}

function joursDepuis(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + (dateStr.length === 10 ? 'T00:00:00' : ''));
  if (isNaN(d)) return null;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
}

async function loadRelancesDevis() {
  const contenu = document.getElementById('relances-contenu');
  const stats = document.getElementById('relances-stats');
  const maj = document.getElementById('relances-maj');
  if (!contenu) return;

  // 1. Le fichier de secours (toujours lu)
  let base = { devis: [] };
  try { base = await (await fetch('data/devis-attente.json?t=' + Date.now(), { cache: 'no-store' })).json(); } catch (e) {}
  const parNumero = {};
  (base.devis || []).forEach(d => { d.source = 'fichier'; parNumero[d.numero] = d; });

  // 2. La table Supabase « devis » (Pull Up Assistant), si connecté
  let supabaseOk = false;
  try {
    if (typeof sb !== 'undefined') {
      const { data, error } = await sb.from('devis').select('*').in('statut', ['Envoyé', 'Relancé', 'Négociation']);
      if (!error && Array.isArray(data)) {
        supabaseOk = true;
        data.forEach(r => {
          const numero = r.numero || ('devis-' + r.id);
          const existant = parNumero[numero];
          const fiche = {
            numero: numero,
            client: r.client || (existant && existant.client) || 'Client inconnu',
            contact: r.contact_name || (existant && existant.contact) || '',
            email: r.email || (existant && existant.email) || '',
            type: (existant && existant.type) || relanceTypeDepuisTexte(r.event_type),
            montant_ht: parseFloat(r.total_ht) || (existant && existant.montant_ht) || 0,
            date_envoi: (existant && existant.date_envoi) || (r.created_at || '').slice(0, 10),
            evenement: (existant && existant.evenement) || [r.event_type, r.event_date ? new Date(r.event_date + 'T00:00:00').toLocaleDateString('fr-FR') : '', r.location].filter(Boolean).join(', ') || 'prestation à venir',
            date_evenement: r.event_date || (existant && existant.date_evenement) || null,
            statut: r.statut,
            note: (existant && existant.note) || '',
            source: 'supabase',
            supabase_id: r.id
          };
          parNumero[numero] = fiche;
        });
      }
    }
  } catch (e) {}

  // 3. Ancienneté + relances cochées
  const overlay = relancesOverlay();
  const liste = Object.values(parNumero).map(d => {
    const o = overlay[d.numero] || {};
    d.relance1 = o.r1 || null;
    d.relance2 = o.r2 || null;
    d.joursEnvoi = joursDepuis(d.date_envoi);
    const derniereAction = d.relance2 || d.relance1 || d.date_envoi;
    d.joursAction = joursDepuis(derniereAction);
    d.palier = (d.relance1 || (d.joursEnvoi !== null && d.joursEnvoi > 12)) ? 'j12' : 'j5';
    return d;
  }).sort((a, b) => (b.montant_ht || 0) - (a.montant_ht || 0));
  window._relancesCourantes = {};
  liste.forEach((d, i) => { d._idx = i; window._relancesCourantes[i] = d; });

  if (maj) maj.textContent = supabaseOk
    ? 'Table devis Supabase + fichier data/devis-attente.json (fusion par numéro)'
    : 'Fichier data/devis-attente.json (la table devis Supabase se branche automatiquement une fois connecté)';

  if (!liste.length) {
    if (stats) stats.style.display = 'none';
    contenu.innerHTML = '<div class="card"><p style="color:var(--text2);padding:2rem;text-align:center">Aucun devis en attente. La vue lit la table Supabase « devis » (statuts Envoyé, Relancé, Négociation) et le fichier data/devis-attente.json du dépôt : ajouter un devis dans l\'un des deux et il apparaît ici.</p></div>';
    return;
  }

  // 4. Les gros chiffres
  const eur = n => (n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + ' €';
  const aRelancer = liste.filter(d => d.joursAction !== null && d.joursAction >= 5);
  const rouges = liste.filter(d => d.joursAction !== null && d.joursAction > 12);
  document.getElementById('rel-stat-total').textContent = eur(liste.reduce((s, d) => s + (d.montant_ht || 0), 0));
  document.getElementById('rel-stat-nb').textContent = liste.length;
  document.getElementById('rel-stat-arelancer').textContent = aRelancer.length;
  document.getElementById('rel-stat-rouge').textContent = rouges.length;
  if (stats) stats.style.display = '';

  // 5. Le tableau, trié par montant décroissant
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const badgeAge = d => {
    if (d.joursAction === null) return '<span style="color:var(--text2)">?</span>';
    const c = d.joursAction < 5 ? 'var(--success)' : (d.joursAction <= 12 ? '#FF9800' : '#f44336');
    return '<span style="background:' + c + '22;color:' + c + ';font-weight:700;border-radius:10px;padding:3px 10px;white-space:nowrap">' + d.joursAction + ' j</span>';
  };

  let html = '<div class="card" style="padding:0"><div class="events-table-wrap"><table class="data-table"><thead><tr>'
    + '<th>Devis</th><th>Prestation</th><th>Montant HT</th><th>Envoyé le</th><th>Ancienneté</th><th>Relance</th>'
    + '</tr></thead><tbody>';

  liste.forEach(d => {
    const gab = GABARITS_RELANCE[d.type] || GABARITS_RELANCE.autre;
    const texte = (d.palier === 'j12' ? gab.j12 : gab.j5)(d);
    const doitRelancer = d.joursAction !== null && d.joursAction >= 5;
    const etatRelance = d.relance2
      ? '2e relance le ' + new Date(d.relance2 + 'T00:00:00').toLocaleDateString('fr-FR')
      : (d.relance1 ? 'Relancé le ' + new Date(d.relance1 + 'T00:00:00').toLocaleDateString('fr-FR') : '');
    html += '<tr>'
      + '<td><strong>' + esc(d.numero) + '</strong><br><span style="font-size:.82rem">' + esc(d.client) + '</span>'
      + (d.contact ? '<br><span style="font-size:.75rem;color:var(--text2)">' + esc(d.contact) + '</span>' : '')
      + '<br><span style="font-size:.7rem;color:var(--text2)">' + esc(d.statut || '') + '</span></td>'
      + '<td style="max-width:280px"><span style="font-size:.72rem;font-weight:700;color:var(--gold);text-transform:uppercase;letter-spacing:.5px">' + (RELANCE_TYPE_LABEL[d.type] || d.type) + '</span>'
      + '<br><span style="font-size:.82rem">' + esc(d.evenement) + '</span>'
      + (d.note ? '<br><span style="font-size:.72rem;color:var(--text2);font-style:italic">' + esc(d.note) + '</span>' : '') + '</td>'
      + '<td style="font-weight:700;color:var(--gold);white-space:nowrap">' + (d.montant_ht || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2 }) + ' €</td>'
      + '<td style="white-space:nowrap">' + (d.date_envoi ? new Date(d.date_envoi + 'T00:00:00').toLocaleDateString('fr-FR') : '?')
      + (d.joursEnvoi !== null ? '<br><span style="font-size:.72rem;color:var(--text2)">il y a ' + d.joursEnvoi + ' j</span>' : '') + '</td>'
      + '<td>' + badgeAge(d) + '</td>'
      + '<td style="white-space:nowrap">'
      + (doitRelancer
        ? '<button class="btn-sm" onclick="toggleRelance(' + d._idx + ')">' + (d.palier === 'j12' ? 'Relance J+12' : 'Relance J+5') + ' ▾</button>'
        : '<span style="font-size:.78rem;color:var(--success)">Encore frais, on attend</span>')
      + (etatRelance ? '<br><span style="font-size:.74rem;color:var(--success)">✓ ' + etatRelance + '</span>' : '')
      + '</td></tr>';
    if (doitRelancer) {
      html += '<tr id="relance-detail-' + d._idx + '" style="display:none"><td colspan="6" style="background:var(--bg2)">'
        + '<div style="padding:6px 4px">'
        + '<div style="font-size:.78rem;color:var(--text2);margin-bottom:6px">'
        + (d.palier === 'j12' ? 'Palier J+12 : relance avec un élément utile (planning qui se remplit). ' : 'Palier J+5 : relance douce. ')
        + 'Texte à copier puis coller dans un mail' + (d.email ? ' à <strong>' + esc(d.email) + '</strong>' : '') + '. Jamais de remise dans une relance.</div>'
        + '<textarea id="relance-texte-' + d._idx + '" readonly style="width:100%;min-height:190px;background:var(--bg3);border:1px solid var(--border);border-radius:8px;padding:10px;color:var(--text1);font-size:.85rem;line-height:1.5;font-family:inherit;resize:vertical">' + esc(texte) + '</textarea>'
        + '<div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap;align-items:center">'
        + '<button class="btn-primary" onclick="copierRelance(' + d._idx + ')">📋 Copier la relance</button>'
        + '<label style="font-size:.85rem;color:var(--text2);display:flex;align-items:center;gap:6px;cursor:pointer">'
        + '<input type="checkbox" onchange="marquerRelance(' + d._idx + ', this.checked)"' + ((d.palier === 'j12' ? d.relance2 : d.relance1) ? ' checked' : '') + '> Relancé le ' + new Date().toLocaleDateString('fr-FR') + '</label>'
        + '</div></div></td></tr>';
    }
  });
  html += '</tbody></table></div></div>'
    + '<p style="font-size:.75rem;color:var(--text2);margin-top:10px">Code couleur : vert moins de 5 jours, orange 5 à 12 jours, rouge plus de 12 jours depuis la dernière action (envoi ou relance cochée). Les cases cochées restent dans ce navigateur. Mise à jour durable des devis : table Supabase « devis » (via Pull Up Assistant) ou fichier data/devis-attente.json puis ./deploy.sh.</p>';
  contenu.innerHTML = html;
}

function toggleRelance(idx) {
  const tr = document.getElementById('relance-detail-' + idx);
  if (tr) tr.style.display = tr.style.display === 'none' ? '' : 'none';
}

function copierRelance(idx) {
  const ta = document.getElementById('relance-texte-' + idx);
  if (!ta) return;
  navigator.clipboard.writeText(ta.value).then(() => showToast('Relance copiée, prête à coller dans un mail'))
    .catch(() => { ta.select(); document.execCommand('copy'); showToast('Relance copiée'); });
}

function marquerRelance(idx, coche) {
  const d = (window._relancesCourantes || {})[idx];
  if (!d) return;
  const o = relancesOverlay();
  o[d.numero] = o[d.numero] || {};
  const champ = d.palier === 'j12' ? 'r2' : 'r1';
  if (coche) o[d.numero][champ] = new Date().toISOString().slice(0, 10);
  else delete o[d.numero][champ];
  localStorage.setItem('pullup_relances_devis', JSON.stringify(o));
  // Si le devis vient de la table Supabase, on aligne aussi son statut (visible dans l'Assistant)
  if (coche && d.source === 'supabase' && d.supabase_id && typeof sb !== 'undefined') {
    sb.from('devis').update({ statut: 'Relancé', updated_at: new Date().toISOString() }).eq('id', d.supabase_id).then(() => {});
  }
  loadRelancesDevis();
}

// ═════════════════════════════════════════════════════════════════════════════
// VIVIER ANIMATEURS — session 27.2 du 06/09/2026
// Stockage : la table Supabase « animateurs » si elle existe (SQL prêt dans
// sql/CREER-TABLE-ANIMATEURS.sql), sinon data/animateurs.json + modifications
// gardées dans le navigateur (localStorage), comme la vue Citations externes.
// Fonction clé : « qui est dispo le [date] dans le [zone] » pour planifier
// les arbres de Noël de décembre.
// ═════════════════════════════════════════════════════════════════════════════

const ANIM_COMPETENCES = { enfants: 'Enfants', micro: 'Micro', hotesse: 'Hôtesse', video: 'Vidéo', sport: 'Sport', musique: 'Musique', commercial: 'Commercial', coordination: 'Coordination' };
const ANIM_ZONES = ['Nord', 'Sud', 'Ouest', 'Est'];

function animOverlay() {
  try { return JSON.parse(localStorage.getItem('pullup_animateurs_overlay') || '{}'); }
  catch (e) { return {}; }
}
function animAjouts() {
  try { return JSON.parse(localStorage.getItem('pullup_animateurs_ajouts') || '[]'); }
  catch (e) { return []; }
}

async function loadAnimateurs() {
  const contenu = document.getElementById('anim-contenu');
  if (!contenu) return;
  let liste = [], mode = 'local';

  // 1. La table Supabase si elle existe
  try {
    if (typeof sb !== 'undefined') {
      const { data, error } = await sb.from('animateurs').select('*').order('nom');
      if (!error && Array.isArray(data) && data.length) {
        mode = 'supabase';
        liste = data.map(r => ({
          id: r.id, nom: r.nom, telephone: r.telephone || '', email: r.email || '', photo_url: r.photo_url || '',
          competences: Array.isArray(r.competences) ? r.competences : [], zones: Array.isArray(r.zones) ? r.zones : [],
          dispo_weekend: r.dispo_weekend, dispo_semaine: r.dispo_semaine, dispo_decembre: r.dispo_decembre,
          note: r.note || '', actif: r.actif !== false
        })).filter(a => a.actif);
      }
    }
  } catch (e) {}

  // 2. Sinon : fichier data/animateurs.json + modifications locales
  if (mode === 'local') {
    let base = { animateurs: [] };
    try { base = await (await fetch('data/animateurs.json?t=' + Date.now(), { cache: 'no-store' })).json(); } catch (e) {}
    const overlay = animOverlay();
    liste = (base.animateurs || []).concat(animAjouts()).map(a => Object.assign({}, a, overlay[a.id] || {}));
  }

  window._animState = { mode: mode, liste: liste };
  const maj = document.getElementById('anim-maj');
  if (maj) maj.textContent = mode === 'supabase'
    ? 'Table Supabase animateurs : les fiches sont partagées avec toute l\'équipe'
    : 'Fichier data/animateurs.json, modifications gardées dans CE navigateur';

  document.getElementById('anim-recherche').style.display = '';
  renderAnimateurs();
}

function animFicheComplete(a) {
  return !!(a.telephone && a.competences && a.competences.length && a.zones && a.zones.length
    && a.dispo_weekend !== null && a.dispo_semaine !== null && a.dispo_decembre !== null
    && a.dispo_weekend !== undefined && a.dispo_semaine !== undefined && a.dispo_decembre !== undefined);
}

// Classement d'une fiche face au filtre : 'oui' (dispo), 'aconfirmer' (fiche
// incomplète sur un critère demandé), 'non' (indispo ou pas la compétence)
function animMatch(a, dateStr, zone, comp) {
  let inconnu = false;
  if (dateStr) {
    const dte = new Date(dateStr + 'T00:00:00');
    const we = dte.getDay() === 0 || dte.getDay() === 6;
    const champ = we ? a.dispo_weekend : a.dispo_semaine;
    if (champ === false) return 'non';
    if (champ === null || champ === undefined) inconnu = true;
    if (dte.getMonth() === 11) {
      if (a.dispo_decembre === false) return 'non';
      if (a.dispo_decembre === null || a.dispo_decembre === undefined) inconnu = true;
    }
  }
  if (zone) {
    const zs = a.zones || [];
    if (zs.length && !zs.includes(zone)) return 'non';
    if (!zs.length) inconnu = true;
  }
  if (comp) {
    const cs = a.competences || [];
    if (cs.length && !cs.includes(comp)) return 'non';
    if (!cs.length) inconnu = true;
  }
  return inconnu ? 'aconfirmer' : 'oui';
}

function renderAnimateurs() {
  const st = window._animState;
  const contenu = document.getElementById('anim-contenu');
  if (!st || !contenu) return;
  const liste = st.liste;
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

  // Les gros chiffres
  document.getElementById('anim-stat-total').textContent = liste.length;
  document.getElementById('anim-stat-completes').textContent = liste.filter(animFicheComplete).length;
  document.getElementById('anim-stat-decembre').textContent = liste.filter(a => a.dispo_decembre === true).length;
  document.getElementById('anim-stats').style.display = '';

  const dateStr = (document.getElementById('anim-filtre-date') || {}).value || '';
  const zone = (document.getElementById('anim-filtre-zone') || {}).value || '';
  const comp = (document.getElementById('anim-filtre-comp') || {}).value || '';
  const filtreActif = !!(dateStr || zone || comp);

  const chip = (txt, c) => '<span style="background:' + c + '22;color:' + c + ';font-size:.7rem;font-weight:600;border-radius:10px;padding:2px 8px;white-space:nowrap">' + txt + '</span>';
  const dispoChip = (label, v) => v === true ? chip(label + ' ✓', 'var(--success)') : (v === false ? chip(label + ' ✗', '#f44336') : chip(label + ' ?', 'var(--text2)'));

  const carte = a => {
    const initiales = esc((a.nom || '?').split(/\s+/).map(m => m[0]).join('').slice(0, 2).toUpperCase());
    return '<div class="card" style="display:flex;flex-direction:column;gap:8px">'
      + '<div style="display:flex;align-items:center;gap:12px">'
      + (a.photo_url
        ? '<img src="' + esc(a.photo_url) + '" alt="" style="width:44px;height:44px;border-radius:50%;object-fit:cover">'
        : '<div style="width:44px;height:44px;border-radius:50%;background:var(--gold);color:#000;display:flex;align-items:center;justify-content:center;font-weight:700">' + initiales + '</div>')
      + '<div style="flex:1;min-width:0"><strong>' + esc(a.nom) + '</strong>'
      + (a.telephone ? '<br><a href="tel:' + esc(a.telephone.replace(/\s/g, '')) + '" style="color:var(--gold);font-size:.82rem;text-decoration:none">📞 ' + esc(a.telephone) + '</a>' : '<br><span style="font-size:.78rem;color:var(--text2)">téléphone à compléter</span>')
      + '</div>'
      + '<button class="btn-sm" onclick="ouvrirFicheAnimateur(\'' + esc(a.id) + '\')">Modifier</button></div>'
      + '<div style="display:flex;gap:5px;flex-wrap:wrap">'
      + ((a.competences || []).map(c => chip(ANIM_COMPETENCES[c] || c, 'var(--gold)')).join('') || chip('compétences à compléter', 'var(--text2)'))
      + '</div>'
      + '<div style="display:flex;gap:5px;flex-wrap:wrap">'
      + ((a.zones || []).length ? (a.zones || []).map(z => chip(z, '#4A9EFF')).join('') : chip('zone à compléter', 'var(--text2)'))
      + dispoChip('Week-end', a.dispo_weekend) + dispoChip('Semaine', a.dispo_semaine) + dispoChip('Décembre', a.dispo_decembre)
      + '</div>'
      + (a.note ? '<div style="font-size:.78rem;color:var(--text2);line-height:1.45">' + esc(a.note) + '</div>' : '')
      + '</div>';
  };
  const grille = cartes => '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:14px;margin-bottom:1.2rem">' + cartes.join('') + '</div>';

  let html = '';
  if (st.mode === 'local') {
    html += '<div class="card" style="border-color:#FF980055;margin-bottom:1.2rem"><p style="font-size:.83rem;color:var(--text2);line-height:1.5"><strong style="color:#FF9800">Mode secours :</strong> les fiches viennent de data/animateurs.json et tes modifications restent sur ce navigateur. Pour un vivier partagé avec toute l\'équipe : Supabase → SQL Editor → coller le fichier <strong>sql/CREER-TABLE-ANIMATEURS.sql</strong> → Run, puis recharger la page. La vue bascule toute seule.</p></div>';
  }

  if (!liste.length) {
    contenu.innerHTML = html + '<div class="card"><p style="color:var(--text2);text-align:center;padding:2rem">Le vivier est vide. Ajouter une personne avec le bouton ci-dessus, ou remplir data/animateurs.json.</p></div>';
    return;
  }

  if (filtreActif) {
    const groupes = { oui: [], aconfirmer: [], non: [] };
    liste.forEach(a => groupes[animMatch(a, dateStr, zone, comp)].push(a));
    let critere = [];
    if (dateStr) {
      const dte = new Date(dateStr + 'T00:00:00');
      critere.push('le ' + dte.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + (dte.getMonth() === 11 ? ' (décembre : période arbres de Noël)' : ''));
    }
    if (zone) critere.push('zone ' + zone);
    if (comp) critere.push('compétence ' + (ANIM_COMPETENCES[comp] || comp));
    html += '<h3 style="margin-bottom:10px;font-size:.95rem">Disponibles ' + critere.join(', ') + ' : <span style="color:var(--success)">' + groupes.oui.length + '</span></h3>';
    html += groupes.oui.length ? grille(groupes.oui.map(carte)) : '<div class="card" style="margin-bottom:1.2rem"><p style="color:var(--text2);padding:.6rem">Personne de confirmé sur ces critères pour l\'instant.</p></div>';
    if (groupes.aconfirmer.length) {
      html += '<h3 style="margin-bottom:10px;font-size:.95rem;color:var(--text2)">À confirmer (fiche incomplète sur un critère) : ' + groupes.aconfirmer.length + '</h3>' + grille(groupes.aconfirmer.map(carte));
    }
    if (groupes.non.length) {
      html += '<details style="margin-top:.4rem"><summary style="cursor:pointer;color:var(--text2);font-size:.85rem;padding:6px 0">Non disponibles ou hors critères (' + groupes.non.length + ')</summary>' + grille(groupes.non.map(carte)) + '</details>';
    }
  } else {
    html += grille(liste.map(carte));
  }
  contenu.innerHTML = html;
}

// ─── Fiche animateur (ajout / modification) ──────────────────────────────────
function ouvrirFicheAnimateur(id) {
  const st = window._animState || { liste: [] };
  const a = st.liste.find(x => String(x.id) === String(id)) || { id: null, nom: '', telephone: '', email: '', photo_url: '', competences: [], zones: [], dispo_weekend: null, dispo_semaine: null, dispo_decembre: null, note: '' };
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const triState = (nom, v) => '<label style="font-size:.85rem;color:var(--text2)">' + nom
    + '<select data-anim-dispo="' + nom + '" style="display:block;margin-top:4px;background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:7px 10px;color:var(--text1)">'
    + '<option value=""' + (v === null || v === undefined ? ' selected' : '') + '>Pas encore demandé</option>'
    + '<option value="oui"' + (v === true ? ' selected' : '') + '>Oui</option>'
    + '<option value="non"' + (v === false ? ' selected' : '') + '>Non</option></select></label>';

  let m = document.getElementById('anim-modal');
  if (m) m.remove();
  m = document.createElement('div');
  m.id = 'anim-modal';
  m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:900;display:flex;align-items:center;justify-content:center;padding:16px';
  m.innerHTML = '<div class="card" style="max-width:560px;width:100%;max-height:90vh;overflow:auto">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px"><strong>' + (a.id ? 'Fiche : ' + esc(a.nom) : 'Ajouter une personne au vivier') + '</strong>'
    + '<button onclick="document.getElementById(\'anim-modal\').remove()" style="background:none;border:none;color:var(--text2);cursor:pointer;font-size:1.1rem">✕</button></div>'
    + '<div style="display:grid;gap:12px">'
    + '<label style="font-size:.85rem;color:var(--text2)">Nom<input id="anim-f-nom" value="' + esc(a.nom) + '" style="display:block;width:100%;margin-top:4px;background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--text1)"></label>'
    + '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">'
    + '<label style="font-size:.85rem;color:var(--text2)">Téléphone<input id="anim-f-tel" value="' + esc(a.telephone) + '" style="display:block;width:100%;margin-top:4px;background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--text1)"></label>'
    + '<label style="font-size:.85rem;color:var(--text2)">E-mail<input id="anim-f-email" value="' + esc(a.email) + '" style="display:block;width:100%;margin-top:4px;background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--text1)"></label></div>'
    + '<label style="font-size:.85rem;color:var(--text2)">Photo (adresse de l\'image, optionnel)<input id="anim-f-photo" value="' + esc(a.photo_url) + '" style="display:block;width:100%;margin-top:4px;background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--text1)"></label>'
    + '<div><span style="font-size:.85rem;color:var(--text2)">Compétences</span><div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">'
    + Object.keys(ANIM_COMPETENCES).map(c => '<label style="font-size:.82rem;display:flex;gap:4px;align-items:center;cursor:pointer"><input type="checkbox" data-anim-comp="' + c + '"' + ((a.competences || []).includes(c) ? ' checked' : '') + '>' + ANIM_COMPETENCES[c] + '</label>').join('')
    + '</div></div>'
    + '<div><span style="font-size:.85rem;color:var(--text2)">Zones</span><div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">'
    + ANIM_ZONES.map(z => '<label style="font-size:.82rem;display:flex;gap:4px;align-items:center;cursor:pointer"><input type="checkbox" data-anim-zone="' + z + '"' + ((a.zones || []).includes(z) ? ' checked' : '') + '>' + z + '</label>').join('')
    + '</div></div>'
    + '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">' + triState('Week-end', a.dispo_weekend) + triState('Semaine', a.dispo_semaine) + triState('Décembre', a.dispo_decembre) + '</div>'
    + '<label style="font-size:.85rem;color:var(--text2)">Note interne (retours après mission, source de la fiche)<textarea id="anim-f-note" style="display:block;width:100%;margin-top:4px;min-height:80px;background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--text1);font-family:inherit">' + esc(a.note) + '</textarea></label>'
    + '<div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn-secondary" onclick="document.getElementById(\'anim-modal\').remove()">Annuler</button>'
    + '<button class="btn-primary" onclick="sauverFicheAnimateur(' + (a.id ? '\'' + esc(a.id) + '\'' : 'null') + ')">Enregistrer</button></div>'
    + '</div></div>';
  document.body.appendChild(m);
}

async function sauverFicheAnimateur(id) {
  const val = i => (document.getElementById(i) || {}).value || '';
  const nom = val('anim-f-nom').trim();
  if (!nom) { showToast('Le nom est obligatoire'); return; }
  const lireDispo = nomD => {
    const s = document.querySelector('[data-anim-dispo="' + nomD + '"]');
    return !s || s.value === '' ? null : s.value === 'oui';
  };
  const fiche = {
    nom: nom, telephone: val('anim-f-tel').trim(), email: val('anim-f-email').trim(), photo_url: val('anim-f-photo').trim(),
    competences: [...document.querySelectorAll('[data-anim-comp]:checked')].map(c => c.dataset.animComp),
    zones: [...document.querySelectorAll('[data-anim-zone]:checked')].map(z => z.dataset.animZone),
    dispo_weekend: lireDispo('Week-end'), dispo_semaine: lireDispo('Semaine'), dispo_decembre: lireDispo('Décembre'),
    note: val('anim-f-note').trim()
  };
  const st = window._animState || { mode: 'local' };
  if (st.mode === 'supabase' && typeof sb !== 'undefined') {
    const req = id ? sb.from('animateurs').update(Object.assign({ updated_at: new Date().toISOString() }, fiche)).eq('id', id) : sb.from('animateurs').insert(fiche);
    const { error } = await req;
    if (error) { showToast('Erreur : ' + error.message); return; }
    showToast('Fiche enregistrée, visible par toute l\'équipe');
  } else {
    if (id) {
      const ajouts = animAjouts();
      const idxAjout = ajouts.findIndex(x => String(x.id) === String(id));
      if (idxAjout >= 0) { ajouts[idxAjout] = Object.assign(ajouts[idxAjout], fiche); localStorage.setItem('pullup_animateurs_ajouts', JSON.stringify(ajouts)); }
      else { const o = animOverlay(); o[id] = Object.assign(o[id] || {}, fiche); localStorage.setItem('pullup_animateurs_overlay', JSON.stringify(o)); }
    } else {
      const ajouts = animAjouts();
      fiche.id = 'ajout-' + Date.now();
      ajouts.push(fiche);
      localStorage.setItem('pullup_animateurs_ajouts', JSON.stringify(ajouts));
    }
    showToast('Fiche enregistrée dans ce navigateur (coller le SQL animateurs pour partager)');
  }
  const modal = document.getElementById('anim-modal');
  if (modal) modal.remove();
  loadAnimateurs();
}

// ===== À VALIDER (08/12/2026) =====
// File des brouillons préparés par les agents Claude (table Supabase a_valider).
// Romain relit et décide en un clic. Le Hub n'envoie jamais rien lui-même :
// un mail validé reste un brouillon Gmail, que Romain envoie depuis Gmail.
const AV_TYPES = {
  mail: { ico: '✉️', nom: 'Mail' },
  devis: { ico: '🧾', nom: 'Devis' },
  facture: { ico: '💶', nom: 'Facture' },
  presentation: { ico: '📊', nom: 'Présentation' },
  post: { ico: '📣', nom: 'Post réseaux' },
  whatsapp: { ico: '💬', nom: 'WhatsApp' },
  document: { ico: '📄', nom: 'Document' },
  autre: { ico: '📌', nom: 'Autre' }
};
const AV_STATUTS = { a_valider: 'En attente', a_modifier: 'À modifier', valide: 'Validé', refuse: 'Refusé', fait: 'Envoyé / fait' };
const AV_COULEURS = { a_valider: 'var(--gold)', a_modifier: '#ff9800', valide: '#4caf50', refuse: '#e74c3c', fait: '#4A9EFF' };
let _avItems = [];
let _avFiltre = 'a_valider';

function avEsc(t) {
  return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function avLienSur(u) { return /^https?:\/\//i.test(String(u || '')) ? u : ''; }
function avDate(d, avecHeure) {
  if (!d) return '';
  const o = avecHeure ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' };
  return new Date(d).toLocaleString('fr-FR', o);
}

async function avCharger() {
  const liste = document.getElementById('av-liste');
  const { data, error } = await sb.from('a_valider').select('*').order('created_at', { ascending: false }).limit(300);
  if (error) {
    if (liste) liste.innerHTML = `<div class="card"><p style="color:var(--text2);text-align:center;padding:2rem">La file « À valider » n'est pas encore active (table a_valider absente).<br><small>${avEsc(error.message)}</small></p></div>`;
    return;
  }
  _avItems = data || [];
  avCompter();
  avAfficher();
}

function avCompter() {
  ['a_valider', 'a_modifier', 'valide'].forEach(s => {
    const el = document.getElementById('av-n-' + s);
    const n = _avItems.filter(i => i.statut === s).length;
    if (el) el.textContent = n ? '(' + n + ')' : '';
  });
  avPastille(_avItems.filter(i => i.statut === 'a_valider').length);
}

function avFiltrer(btn) {
  document.querySelectorAll('#av-filtres .editorial-filter').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  _avFiltre = btn.dataset.f;
  avAfficher();
}

function avAfficher() {
  const liste = document.getElementById('av-liste');
  if (!liste) return;
  const items = _avItems.filter(i => i.statut === _avFiltre);
  if (!items.length) {
    const vide = _avFiltre === 'a_valider' ? 'Rien à valider pour l\'instant 👌' : 'Aucun élément ici';
    liste.innerHTML = `<div style="text-align:center;color:var(--text3);padding:3rem">${vide}</div>`;
    return;
  }
  liste.innerHTML = items.map(avCarte).join('');
}

function avCarte(i) {
  const t = AV_TYPES[i.type] || AV_TYPES.autre;
  const c = AV_COULEURS[i.statut] || 'var(--text2)';
  const lien = avLienSur(i.lien);
  const infos = [
    i.destinataire ? 'Pour : <strong style="color:var(--text)">' + avEsc(i.destinataire) + '</strong>' : '',
    i.client && i.client !== i.destinataire ? 'Client : ' + avEsc(i.client) : '',
    i.montant_ht != null ? Number(i.montant_ht).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' € HT' : '',
    i.echeance ? '<span style="color:#ff9800">avant le ' + avDate(i.echeance) + '</span>' : ''
  ].filter(Boolean).join(' · ');
  const btn = (txt, fn, fond, coul) => `<button onclick="${fn}" style="background:${fond};color:${coul || '#000'};border:none;border-radius:8px;padding:9px 14px;font-weight:700;font-size:.85rem;cursor:pointer">${txt}</button>`;
  let actions = '';
  if (i.statut === 'a_valider') {
    actions = btn(i.type === 'mail' ? '✅ C\'est bon' : '✅ Valider', `avDecider('${i.id}','valide')`, '#4caf50', '#fff')
      + btn('✏️ À modifier', `avDecider('${i.id}','a_modifier')`, '#ff9800')
      + btn('❌ Refuser', `avDecider('${i.id}','refuse')`, 'var(--bg4)', 'var(--text2)');
  } else if (i.statut === 'valide') {
    actions = btn('📤 Marquer envoyé / fait', `avDecider('${i.id}','fait')`, '#4A9EFF', '#fff')
      + btn('↩︎ Remettre en attente', `avDecider('${i.id}','a_valider')`, 'var(--bg4)', 'var(--text2)');
  } else {
    actions = btn('↩︎ Remettre en attente', `avDecider('${i.id}','a_valider')`, 'var(--bg4)', 'var(--text2)');
  }
  const ouvrir = lien ? `<a href="${avEsc(lien)}" target="_blank" rel="noopener" style="background:var(--gold);color:#000;border-radius:8px;padding:9px 14px;font-weight:700;font-size:.85rem;text-decoration:none">${i.type === 'mail' ? 'Ouvrir le brouillon dans Gmail' : 'Ouvrir'} ↗</a>` : '';
  const copier = i.contenu ? btn('📋 Copier le texte', `avCopier('${i.id}')`, 'var(--bg4)', 'var(--text)') : '';
  return `<div style="background:var(--bg3);border:1px solid var(--border);border-left:3px solid ${c};border-radius:10px;padding:16px 18px">
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
      <span style="font-size:1.1rem">${t.ico}</span>
      <span style="font-weight:700;font-size:.98rem;flex:1;min-width:200px">${avEsc(i.titre)}</span>
      <span style="font-size:.72rem;background:var(--bg4);border-radius:4px;padding:2px 8px;color:var(--text2)">${t.nom}</span>
    </div>
    ${infos ? `<div style="font-size:.82rem;color:var(--text2);margin-bottom:8px">${infos}</div>` : ''}
    ${i.contenu ? `<details ${i.statut === 'a_valider' ? 'open' : ''} style="margin-bottom:10px"><summary style="cursor:pointer;font-size:.8rem;color:var(--text3)">Le texte</summary>
      <div style="margin-top:8px;font-size:.88rem;white-space:pre-wrap;line-height:1.55;background:var(--bg2);border-radius:8px;padding:12px 14px;max-height:420px;overflow:auto">${avEsc(i.contenu)}</div></details>` : ''}
    ${i.fichier ? `<div style="font-size:.78rem;color:var(--text3);margin-bottom:8px;word-break:break-all">📁 Sur le Mac : ${avEsc(i.fichier)}</div>` : ''}
    ${i.commentaire ? `<div style="font-size:.85rem;background:#ff980018;border:1px solid #ff980055;border-radius:8px;padding:8px 12px;margin-bottom:10px">📝 Ta note : ${avEsc(i.commentaire)}</div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${ouvrir}${actions}${copier}</div>
    <div style="margin-top:10px;font-size:.72rem;color:var(--text3)">Préparé${i.agent ? ' par l\'agent ' + avEsc(i.agent) : ''} le ${avDate(i.created_at, true)}${i.decide_le ? ' · ' + AV_STATUTS[i.statut] + ' le ' + avDate(i.decide_le, true) + (i.decide_par ? ' par ' + avEsc(i.decide_par) : '') : ''}</div>
  </div>`;
}

async function avDecider(id, statut) {
  const item = _avItems.find(i => i.id === id);
  if (!item) return;
  const maj = { statut };
  if (statut === 'a_modifier') {
    const note = prompt('Qu\'est-ce qu\'il faut changer ?', item.commentaire || '');
    if (note === null) return;
    maj.commentaire = note.trim() || null;
  }
  if (statut === 'a_valider') { maj.decide_le = null; maj.decide_par = null; }
  else { maj.decide_le = new Date().toISOString(); maj.decide_par = (currentProfile?.name || '').split(' ')[0] || null; }
  const { error } = await sb.from('a_valider').update(maj).eq('id', id);
  if (error) { showToast('Erreur : ' + error.message); return; }
  Object.assign(item, maj);
  avCompter();
  avAfficher();
  const msg = { valide: 'Validé ✓', a_modifier: 'Noté : à modifier', refuse: 'Refusé', fait: 'Marqué envoyé ✓', a_valider: 'Remis en attente' }[statut];
  showToast(msg);
  if (statut === 'valide' && item.type === 'mail' && avLienSur(item.lien)) window.open(item.lien, '_blank', 'noopener');
}

function avCopier(id) {
  const item = _avItems.find(i => i.id === id);
  if (!item?.contenu) return;
  navigator.clipboard.writeText(item.contenu).then(() => showToast('Texte copié ✓'), () => showToast('Copie impossible'));
}

function avPastille(n) {
  const b = document.getElementById('nav-badge-a-valider');
  if (!b) return;
  if (n > 0) { b.textContent = n > 99 ? '99+' : n; b.style.display = 'inline-flex'; }
  else b.style.display = 'none';
}

async function avInitPastille() {
  const compter = async () => {
    const { count, error } = await sb.from('a_valider').select('id', { count: 'exact', head: true }).eq('statut', 'a_valider');
    if (!error) avPastille(count || 0);
  };
  compter();
  setInterval(compter, 120000);
  sb.channel('a-valider-realtime')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'a_valider' }, () => {
      compter();
      showToast('📥 Nouveau brouillon à valider');
      if (document.getElementById('page-a-valider')?.classList.contains('active')) avCharger();
    })
    .subscribe();
}
