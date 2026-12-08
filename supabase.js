// =============================================
// PULL UP HUB — Supabase Client
// =============================================

const SUPABASE_URL = 'https://vincxrmtfjbenlzhjwby.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZpbmN4cm10ZmpiZW5semhqd2J5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIyOTI1MTksImV4cCI6MjA5Nzg2ODUxOX0.M9_ChGDlOIUKKZtbBHs1xn4cdy4FwUAQKN0aYyXefQY';

const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storage: window.localStorage
  }
});

// Supabase ne renvoie que 1 000 lignes par requête. En 2026, la banque dépasse 1 000 opérations
// (1 242 au 25/11/2026) : sans pagination, les mois les plus anciens disparaissaient des tableaux
// (janvier et février vides dans Finances & Charges). selectTout() lit page par page.
// fabrique = fonction qui renvoie une requête NEUVE (avec un tri stable) à chaque appel.
async function selectTout(fabrique) {
  let tout = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await fabrique().range(de, de + 999);
    if (error) return { data: tout.length ? tout : null, error };
    tout = tout.concat(data || []);
    if (!data || data.length < 1000) break;
  }
  return { data: tout, error: null };
}


// =============================================
// AUTH
// =============================================
let currentUser = null;
let currentProfile = null;

function isAdmin() {
  return currentProfile?.role === 'admin';
}

async function logAudit(action, details) {
  try {
    await sb.from('audit_logs').insert([{
      user_name: currentProfile?.name || currentUser?.email || 'Inconnu',
      action,
      details,
    }]);
  } catch(e) { console.warn('Audit log failed', e); }
}

async function signIn(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

async function signOut() {
  await sb.auth.signOut();
  currentUser = null;
  currentProfile = null;
  showLoginScreen();
}

async function loadProfile(userId) {
  const { data } = await sb.from('profiles').select('*').eq('id', userId).single();
  return data;
}

// =============================================
// EVENTS
// =============================================
async function fetchEvents() {
  const { data, error } = await sb.from('events').select('*').order('event_date', { ascending: true });
  if (error) { console.error(error); return []; }
  return data;
}

async function createEvent(ev) {
  const { data, error } = await sb.from('events').insert([ev]).select().single();
  if (error) throw error;
  return data;
}

async function updateEvent(id, updates) {
  const { data, error } = await sb.from('events').update({ ...updates, updated_at: new Date() }).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

async function deleteEvent(id) {
  if (!isAdmin()) { showToast('Seul l\'administrateur peut supprimer un événement.'); return; }
  const { error } = await sb.from('events').delete().eq('id', id);
  if (error) throw error;
  logAudit('Suppression événement', `id: ${id}`);
}

// =============================================
// TASKS
// =============================================
async function fetchTasks() {
  const { data, error } = await sb.from('tasks').select('*, events(name, client, event_date)').order('created_at', { ascending: false });
  if (error) { console.error(error); return []; }
  return data;
}

async function createTask(task) {
  const { data, error } = await sb.from('tasks').insert([task]).select().single();
  if (error) throw error;
  return data;
}

async function updateTaskStatus(id, status) {
  const { data, error } = await sb.from('tasks').update({ status, updated_at: new Date() }).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

async function deleteTask(id) {
  if (!isAdmin()) { showToast('Seul l\'administrateur peut supprimer une tâche.'); return; }
  const { error } = await sb.from('tasks').delete().eq('id', id);
  if (error) throw error;
  logAudit('Suppression tâche', `id: ${id}`);
}

// =============================================
// CLIENTS
// =============================================
async function fetchClients() {
  const { data, error } = await sb.from('clients').select('*').order('company');
  if (error) { console.error(error); return []; }
  return data;
}

async function createClient_(client) {
  const { data, error } = await sb.from('clients').insert([client]).select().single();
  if (error) throw error;
  return data;
}

async function updateClient(id, updates) {
  const { data, error } = await sb.from('clients').update({ ...updates, updated_at: new Date() }).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

// =============================================
// SUPPLIERS
// =============================================
async function fetchSuppliers() {
  const { data, error } = await sb.from('suppliers').select('*').order('name');
  if (error) { console.error(error); return []; }
  return data;
}

// =============================================
// MESSAGES
// =============================================
async function fetchMessages(channel = 'general') {
  const { data, error } = await sb.from('messages').select('*').eq('channel', channel).order('created_at', { ascending: true });
  if (error) { console.error(error); return []; }
  return data;
}

async function sendMessage(channel, content) {
  const { data, error } = await sb.from('messages').insert([{
    channel,
    content,
    author_id: currentUser.id,
    author_name: currentProfile?.name || currentUser.email
  }]).select().single();
  if (error) throw error;
  return data;
}

// Subscribe to real-time messages
function subscribeToMessages(channel, callback) {
  return sb.channel(`messages-${channel}`)
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'messages',
      filter: `channel=eq.${channel}`
    }, payload => callback(payload.new))
    .subscribe();
}

function subscribeToTaskAssignments() {
  const myName = currentProfile?.name || '';
  if (!myName) return;
  sb.channel('tasks-assigned')
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'tasks'
    }, payload => {
      const task = payload.new;
      const assignee = (task.assignee || task.assignee_name || '');
      if (assignee.toLowerCase().includes(myName.toLowerCase())) {
        if (Notification.permission === 'granted') {
          const notif = new Notification('📋 Nouvelle tâche assignée', {
            body: task.title || task.name || 'Une tâche vous a été assignée',
            icon: '/logo-192.png',
            badge: '/logo-192.png',
            tag: 'task-' + task.id
          });
          notif.onclick = () => { window.focus(); showPage('tasks'); notif.close(); };
        }
      }
    })
    .subscribe();
}

// =============================================
// MILEAGE
// =============================================
async function fetchMileage() {
  const { data, error } = await sb.from('mileage').select('*').order('trip_date', { ascending: false });
  if (error) { console.error(error); return []; }
  return data;
}

async function createMileage(entry) {
  const km = parseFloat(entry.km) || 0;
  const rate = parseFloat(entry.rate) || 0.47;
  const amount = Math.round(km * rate * 100) / 100;
  const { data, error } = await sb.from('mileage').insert([{
    ...entry, km, rate, amount,
    user_name: entry.user_name || currentProfile?.name
  }]).select().single();
  if (error) throw error;
  return data;
}

async function createSupplier(s) {
  const { data, error } = await sb.from('suppliers').insert([s]).select().single();
  if (error) throw error;
  return data;
}

async function createInventoryItem(item) {
  const { data, error } = await sb.from('inventory').insert([item]).select().single();
  if (error) throw error;
  return data;
}

async function updateFinanceStatus(id, status) {
  const { error } = await sb.from('finances').update({ status }).eq('id', id);
  if (error) throw error;
  await loadAndRenderFinances();
  showToast('Statut mis à jour');
}

// =============================================
// FINANCES
// =============================================
async function fetchFinances() {
  const { data, error } = await sb.from('finances').select('*').order('invoice_date', { ascending: false });
  if (error) { console.error(error); return []; }
  return data;
}

async function createFinance(entry) {
  const { data, error } = await sb.from('finances').insert([entry]).select().single();
  if (error) throw error;
  return data;
}

async function fetchFinanceMonthly() {
  const { data, error } = await sb.from('finance_monthly').select('*').order('year').order('month');
  if (error) { console.error(error); return []; }
  return data;
}

async function upsertFinanceMonthly(year, month, field, value) {
  const num = parseFloat(value);
  const update = { year, month, [field]: isNaN(num) ? 0 : num };
  const { error } = await sb.from('finance_monthly').upsert(update, { onConflict: 'year,month' });
  if (error) throw error;
}

let _allFactures = [];

function openEditFacture(id) {
  const f = _allFactures.find(x => x.id == id);
  if (!f) return;
  const form = document.getElementById('form-newFacture');
  form.querySelector('[name=client]').value = f.client || '';
  form.querySelector('[name=amount]').value = f.amount || '';
  form.querySelector('[name=benef]').value = f.benef || '';
  form.querySelector('[name=invoice_date]').value = f.invoice_date || '';
  form.querySelector('[name=notes]').value = f.notes || '';
  form.querySelector('[name=status]').value = f.status || 'En attente';
  form.querySelector('[name=facture_file]').value = '';
  const cur = document.getElementById('facture-file-current');
  if (cur) cur.innerHTML = f.file_url
    ? `Fichier actuel : <a href="${f.file_url}" target="_blank" style="color:var(--gold)">voir le document</a>`
    : '';
  form.dataset.editId = id;
  document.querySelector('#modal-newFacture .modal-header h3').textContent = 'Modifier la facture';
  openModal('newFacture');
}

async function saveNewFacture(e) {
  e.preventDefault();
  const form = e.target;
  const editId = form.dataset?.editId;
  const benefVal = parseFloat(form.querySelector('[name=benef]')?.value) || null;
  const invoiceDate = form.querySelector('[name=invoice_date]').value || null;
  const data = {
    type: 'facture',
    client:       form.querySelector('[name=client]').value,
    amount:       parseFloat(form.querySelector('[name=amount]').value) || null,
    benef:        benefVal,
    invoice_date: invoiceDate,
    event_date:   form.querySelector('[name=event_date]')?.value || null,
    paid_date:    form.querySelector('[name=paid_date]')?.value || null,
    status:       form.querySelector('[name=status]').value || 'En attente',
    notes:        form.querySelector('[name=notes]')?.value || null,
  };
  try {
    let fileUrl = null;
    const fileInput = form.querySelector('[name=facture_file]');
    if (fileInput?.files?.length) {
      const file = fileInput.files[0];
      const ext = file.name.split('.').pop();
      const path = `factures/${Date.now()}_${data.client.replace(/\s+/g,'_')}.${ext}`;
      const { error: upErr } = await sb.storage.from('factures').upload(path, file, { upsert: true });
      if (!upErr) {
        const { data: urlData } = sb.storage.from('factures').getPublicUrl(path);
        fileUrl = urlData?.publicUrl;
        data.file_url = fileUrl;
      }
    }
    if (editId) {
      await sb.from('finances').update(data).eq('id', editId);
      form.dataset.editId = '';
    } else {
      await createFinance(data);
    }
    // Recalculer le bénéfice mensuel depuis toutes les factures du même mois
    if (invoiceDate) {
      const d = new Date(invoiceDate);
      const year = d.getFullYear();
      const month = d.getMonth() + 1;
      const { data: allFact } = await sb.from('finances').select('invoice_date,benef').eq('type','facture').not('benef','is',null);
      const monthBenef = (allFact || []).filter(f => {
        if (!f.invoice_date || !f.benef) return false;
        const fd = new Date(f.invoice_date);
        return fd.getFullYear() === year && fd.getMonth() + 1 === month;
      }).reduce((s, f) => s + (parseFloat(f.benef) || 0), 0);
      const { data: existing } = await sb.from('finance_monthly').select('id').eq('year', year).eq('month', month).single();
      if (existing) {
        await sb.from('finance_monthly').update({ benef: Math.round(monthBenef) }).eq('id', existing.id);
      } else if (monthBenef > 0) {
        await sb.from('finance_monthly').insert({ year, month, ca: 0, benef: Math.round(monthBenef) });
      }
    }
    showToast(editId ? 'Facture modifiée ✓' : 'Facture ajoutée ✓');
    closeModal('newFacture');
    document.querySelector('#modal-newFacture .modal-header h3').textContent = 'Nouvelle facture';
    form.reset();
    const entries = await fetchFinances();
    renderFinances(entries);
  } catch(err) { showToast('Erreur : ' + err.message); }
}

async function saveNewDevis(e) {
  e.preventDefault();
  const form = e.target;
  const data = {
    type: 'devis',
    client:       form.querySelector('[name=client]').value,
    amount:       parseFloat(form.querySelector('[name=amount]').value) || null,
    invoice_date: form.querySelector('[name=invoice_date]').value || null,
    status:       form.querySelector('[name=status]').value || 'Envoyé',
    notes:        form.querySelector('[name=notes]')?.value || null,
  };
  try {
    await createFinance(data);
    showToast('Devis ajouté ✓');
    closeModal('newDevis');
    form.reset();
    const entries = await fetchFinances();
    renderFinances(entries);
  } catch(err) { showToast('Erreur : ' + err.message); }
}

async function deleteFinanceEntry(id) {
  if (!confirm('Supprimer cette entrée ?')) return;
  const { error } = await sb.from('finances').delete().eq('id', id);
  if (error) { showToast('Erreur : ' + error.message); return; }
  showToast('Supprimé ✓');
  const entries = await fetchFinances();
  renderFinances(entries);
}

// =============================================
// INVENTORY
// =============================================
async function fetchInventory() {
  const { data, error } = await sb.from('inventory').select('*').order('name');
  if (error) { console.error(error); return []; }
  return data;
}

// =============================================
// MAIL TEMPLATES
// =============================================
async function fetchMailTemplates() {
  const { data, error } = await sb.from('mail_templates').select('*').order('title');
  if (error) { console.error(error); return []; }
  return data;
}

// =============================================
// QUICK LINKS
// =============================================
async function fetchQuickLinks() {
  const { data, error } = await sb.from('quick_links').select('*').order('category');
  if (error) { console.error(error); return []; }
  return data;
}

async function loadAndRenderLinks() {
  const links = await fetchQuickLinks();
  const container = document.getElementById('links-container');
  if (!container) return;
  if (!links.length) {
    container.innerHTML = '<p style="color:var(--text2);padding:2rem;text-align:center">Aucun lien — cliquez sur "+ Ajouter lien"</p>';
    return;
  }
  // Grouper par catégorie
  const groups = {};
  links.forEach(l => {
    const cat = l.category || 'Général';
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(l);
  });
  container.innerHTML = Object.entries(groups).map(([cat, items]) => `
    <div style="margin-bottom:28px">
      <h3 style="font-size:.8rem;font-weight:700;letter-spacing:.08em;color:var(--text2);text-transform:uppercase;margin-bottom:12px">${cat}</h3>
      <div class="links-grid">
        ${items.map(l => `
          <div class="link-card" style="position:relative">
            <div class="link-icon" style="background:var(--bg3);font-size:1.4rem">${l.icon || l.emoji || '🔗'}</div>
            <div class="link-info" style="flex:1;cursor:pointer" onclick="window.open('${l.url}','_blank')">
              <strong>${l.name}</strong>
              <span>${l.description || l.url}</span>
            </div>
            <div style="display:flex;gap:6px;align-items:center">
              <button class="btn-copy-link" onclick="copyLink('${l.url}')">🔗 Copier</button>
              <button onclick="deleteLink(${l.id})" title="Supprimer" style="background:none;border:none;color:#f44336;cursor:pointer;font-size:1.1rem;padding:4px">🗑</button>
            </div>
          </div>`).join('')}
      </div>
    </div>`).join('');
}

async function saveLinkForm(e) {
  e.preventDefault();
  const name = document.getElementById('link-name').value.trim();
  const url = document.getElementById('link-url').value.trim();
  const desc = document.getElementById('link-desc').value.trim();
  const cat = document.getElementById('link-cat').value.trim() || 'Général';
  const icon = document.getElementById('link-icon').value.trim() || '🔗';
  const { error } = await sb.from('quick_links').insert([{ name, url, description: desc, category: cat, icon, emoji: icon }]);
  if (error) { showToast('Erreur : ' + error.message); return; }
  closeModal('newLink');
  document.getElementById('form-newLink').reset();
  showToast('Lien ajouté ✓');
  loadAndRenderLinks();
}

async function deleteLink(id) {
  if (!confirm('Supprimer ce lien ?')) return;
  const { error } = await sb.from('quick_links').delete().eq('id', String(id));
  if (error) { showToast('Erreur : ' + error.message); return; }
  showToast('Lien supprimé');
  loadAndRenderLinks();
}

// =============================================
// UI — RENDU DYNAMIQUE
// =============================================

// Render events table
// Génère une couleur pastel unique et reproductible à partir d'une chaîne
function clientColor(str) {
  if (!str) str = '?';
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
  const hue = Math.abs(hash) % 360;
  return {
    bg: `hsla(${hue},65%,55%,0.13)`,
    border: `hsla(${hue},65%,55%,0.6)`,
    text: `hsl(${hue},55%,70%)`
  };
}

function eventColor(ev) {
  return clientColor(ev.client || ev.name);
}

// Le tableau affiche par défaut les événements du jour et à venir.
// Les événements passés sont regroupés sous une ligne repliable (demande Romain 09/09/2026)
// pour ne plus avoir à faire défiler tout l'historique pour voir ce qui arrive.
function renderEventsTable(events) {
  const tbody = document.querySelector('#page-events .data-table tbody');
  if (!tbody) return;
  window._allEvents = events;
  if (!events.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text2);padding:2rem">Aucun événement — cliquez sur "+ Nouvel événement"</td></tr>';
    return;
  }

  // Date du jour au format YYYY-MM-DD (comparaison de chaînes : pas de piège de fuseau horaire)
  const now = new Date();
  const todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  const dayOf = ev => (ev.event_date || '').slice(0, 10);
  // Un événement sans date n'est pas « passé » : il reste visible, il est à planifier
  const isPast = ev => dayOf(ev) !== '' && dayOf(ev) < todayStr;

  const past = events.filter(isPast).sort((a, b) => dayOf(b).localeCompare(dayOf(a)));       // les plus récents d'abord
  const upcoming = events.filter(ev => !isPast(ev)).sort((a, b) => {
    if (!dayOf(a)) return 1;                                                                  // sans date en bas
    if (!dayOf(b)) return -1;
    return dayOf(a).localeCompare(dayOf(b));                                                  // le plus proche d'abord
  });

  const rowFor = ev => {
    const date = ev.event_date ? new Date(ev.event_date).toLocaleDateString('fr-FR') : '—';
    const isToday = dayOf(ev) === todayStr;
    const c = eventColor(ev);
    const evTasks = (window._allTasks || []).filter(t => t.event_id === ev.id);
    const todoTasks = evTasks.filter(t => t.status !== 'done' && t.status !== 'fait');
    const doneTasks = evTasks.filter(t => t.status === 'done' || t.status === 'fait');
    const tasksHtml = evTasks.length ? `
      <tr style="background:${c.bg}">
        <td colspan="8" style="padding:2px 12px 10px 20px;border-left:3px solid ${c.border}">
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            ${todoTasks.map(t => `<span style="display:inline-flex;align-items:center;gap:5px;background:var(--bg3);border:1px solid var(--border);border-radius:6px;padding:3px 10px;font-size:.75rem">
              <span style="width:7px;height:7px;border-radius:50%;background:#f44336;flex-shrink:0"></span>
              <span>${t.title}</span>
              <span style="color:var(--text3);font-size:.7rem">— ${t.assignee_name || ''}</span>
            </span>`).join('')}
            ${doneTasks.map(t => `<span style="display:inline-flex;align-items:center;gap:5px;background:var(--bg3);border:1px solid var(--border);border-radius:6px;padding:3px 10px;font-size:.75rem;opacity:.5;text-decoration:line-through">
              <span style="width:7px;height:7px;border-radius:50%;background:#4CAF50;flex-shrink:0"></span>
              <span>${t.title}</span>
            </span>`).join('')}
          </div>
        </td>
      </tr>` : '';
    return `<tr style="border-left:3px solid ${c.border};background:${c.bg}">
      <td onclick="openEventDetailById('${ev.id}')" style="cursor:pointer"><strong>${ev.name}</strong>${isToday ? ' <span style="background:var(--gold);color:#1C1A17;border-radius:5px;padding:1px 7px;font-size:.68rem;font-weight:700;vertical-align:middle">AUJOURD\'HUI</span>' : ''}</td>
      <td><span style="color:${c.text};font-weight:600">${ev.client || '—'}</span></td>
      <td>${date}</td>
      <td>${ev.start_time ? ev.start_time.slice(0,5) : '—'}${ev.end_time ? ' → ' + ev.end_time.slice(0,5) : ''}</td>
      <td>${ev.location || '—'}</td>
      <td>${ev.participants || '—'}</td>
      <td>${ev.amount_ht ? ev.amount_ht.toLocaleString('fr-FR') + ' €' : '—'}</td>
      <td>
        <select onchange="updateEventStatus('${ev.id}', this.value, this)" data-prev="${ev.status}"
          style="background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:4px 8px;font-size:.8rem;cursor:pointer">
          ${['En préparation','Confirmé','Terminé','Annulé','Supprimé'].map(s =>
            `<option ${ev.status===s?'selected':''}>${s}</option>`
          ).join('')}
        </select>
      </td>
    </tr>${tasksHtml}`;
  };

  let html = upcoming.length
    ? upcoming.map(rowFor).join('')
    : '<tr><td colspan="8" style="text-align:center;color:var(--text2);padding:1.6rem">Aucun événement à venir</td></tr>';

  if (past.length) {
    const open = !!window._showPastEvents;
    html += `<tr class="past-toggle-row">
      <td colspan="8" onclick="togglePastEvents()" title="Cliquer pour ${open ? 'replier' : 'afficher'} les événements passés"
        style="cursor:pointer;user-select:none;padding:12px;background:var(--bg3);border-top:2px solid var(--border);color:var(--gold);font-weight:600;font-size:.88rem">
        ${open ? '▼' : '▶'} Événements passés (${past.length})
        <span style="color:var(--text2);font-weight:400;font-size:.78rem;margin-left:8px">${open ? 'cliquer pour replier' : 'cliquer pour afficher'}</span>
      </td>
    </tr>`;
    if (open) html += past.map(rowFor).join('');
  }

  tbody.innerHTML = html;
}

// Ouvre / referme la liste des événements passés
function togglePastEvents() {
  window._showPastEvents = !window._showPastEvents;
  renderEventsTable(window._allEvents || []);
}

async function updateEventStatus(id, status, selectEl) {
  if (status === 'Supprimé') {
    const confirmed = confirm('Êtes-vous sûr de vouloir supprimer cet événement ?');
    if (!confirmed) {
      // Remettre le menu sur le statut précédent
      if (selectEl) {
        const prevStatus = selectEl.dataset.prev || 'En préparation';
        selectEl.value = prevStatus;
      }
      return;
    }
    const { error } = await sb.from('events').delete().eq('id', id);
    if (error) { showToast('Erreur : ' + error.message); return; }
    showToast('Événement supprimé ✓');
  } else {
    const { error } = await sb.from('events').update({ status }).eq('id', id);
    if (error) { showToast('Erreur : ' + error.message); return; }
    showToast('Statut mis à jour ✓');
  }
  await loadAndRenderEvents();
}

// Render kanban tasks
function renderKanban(tasks) {
  const members = ['Romain', 'Ketsia', 'Flora', 'Gloria'];
  const statusLabel = { todo: 'À faire', inprogress: 'En cours', waiting: 'En attente', done: 'Terminé' };
  const prioBadge = { 'Urgent': '#e74c3c', 'Normal': '#F5A623', 'Bas': '#3498db' };

  members.forEach(name => {
    const col = document.getElementById('tasks-' + name);
    const counter = document.getElementById('count-' + name);
    if (!col) return;
    col.innerHTML = '';

    const myTasks = tasks.filter(t => t.assignee_name === name);
    if (counter) counter.textContent = myTasks.filter(t => t.status !== 'done').length;

    if (!myTasks.length) {
      col.innerHTML = '<div class="ptask-empty">Aucune tâche</div>';
      return;
    }

    // Trier par sort_order, puis terminées en dernier
    const sorted = [...myTasks].sort((a, b) => {
      if (a.status === 'done' && b.status !== 'done') return 1;
      if (a.status !== 'done' && b.status === 'done') return -1;
      return (a.sort_order ?? 0) - (b.sort_order ?? 0);
    });

    sorted.forEach(t => {
      const isDone = t.status === 'done';
      const card = document.createElement('div');
      card.className = 'ptask-card' + (isDone ? ' ptask-done' : '');
      card.style.cursor = 'grab';
      card.dataset.taskId = t.id;
      if (t.color) card.style.borderLeft = `3px solid ${t.color}`;
      const prioColor = prioBadge[t.priority] || prioBadge['Normal'];
      const dateStr = t.due_date ? new Date(t.due_date.split('-')).toLocaleDateString('fr-FR', {day:'numeric',month:'short'}) : '';
      card.innerHTML = `
        ${t.photo_url ? `<img src="${t.photo_url}" onclick="event.stopPropagation();openFilePreview('${t.photo_url}')" style="width:100%;height:120px;object-fit:cover;border-radius:8px;margin-bottom:.5rem;display:block;cursor:zoom-in" title="Cliquer pour agrandir">` : ''}
        <div class="ptask-top">
          <span style="font-size:10px;font-weight:700;color:${prioColor}">${t.priority || 'Normal'}</span>
          <div style="display:flex;gap:4px;align-items:center">
            ${dateStr ? `<span style="font-size:10px;color:var(--text3)">${dateStr}</span>` : ''}
            <button onclick="event.stopPropagation();quickDoneTask('${t.id}','${t.status}')"
              style="background:${isDone ? 'var(--success)' : 'transparent'};border:1px solid ${isDone ? 'var(--success)' : 'var(--border)'};border-radius:4px;color:${isDone ? '#000' : 'var(--text2)'};padding:1px 6px;cursor:pointer;font-size:.72rem">
              ${isDone ? '✓' : '○'}
            </button>
            <button onclick="event.stopPropagation();deleteTaskById('${t.id}')" style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:.85rem;line-height:1">✕</button>
          </div>
        </div>
        <div class="ptask-title" style="${isDone ? 'text-decoration:line-through;color:var(--text2)' : 'font-weight:600'}">${t.title}</div>
        ${t.description ? `<div style="font-size:.78rem;color:var(--text2);margin-top:3px">${t.description}</div>` : ''}
        ${t.events ? `<div style="margin-top:5px;display:flex;align-items:center;gap:4px;background:var(--bg4);border-radius:6px;padding:3px 7px;font-size:.72rem;color:var(--gold)">📅 ${t.events.name}${t.events.client ? ' · ' + t.events.client : ''}${t.events.event_date ? ' · ' + new Date(t.events.event_date).toLocaleDateString('fr-FR',{day:'numeric',month:'short'}) : ''}</div>` : ''}
        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px">
          <span style="font-size:10px;color:var(--text3)">${statusLabel[t.status] || t.status}</span>
          <button class="task-color-btn" onclick="event.stopPropagation();openTaskColorPicker(this,'${t.id}')"
            style="width:16px;height:16px;border-radius:4px;border:1.5px solid var(--border);background:${t.color || 'var(--bg3)'};cursor:pointer;flex-shrink:0;padding:0"
            title="Couleur"></button>
        </div>`;

      card.addEventListener('click', () => openEditTask(t));
      setupTaskDrag(card, col);
      col.appendChild(card);
    });
  });
}

let _dragSrc = null;

function setupTaskDrag(card, col) {
  // Desktop drag
  card.draggable = true;
  card.addEventListener('dragstart', e => {
    _dragSrc = card;
    card.style.opacity = '0.4';
    e.dataTransfer.effectAllowed = 'move';
  });
  card.addEventListener('dragend', () => {
    card.style.opacity = '1';
    col.querySelectorAll('.ptask-card').forEach(c => c.style.borderTop = '');
    saveTaskOrder(col);
  });
  card.addEventListener('dragover', e => {
    e.preventDefault();
    if (_dragSrc && _dragSrc !== card) {
      const rect = card.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      if (e.clientY < mid) {
        col.insertBefore(_dragSrc, card);
      } else {
        col.insertBefore(_dragSrc, card.nextSibling);
      }
    }
  });

  // Mobile touch
  let touchClone = null, touchStartY = 0, touchMoved = false;
  card.addEventListener('touchstart', e => {
    touchStartY = e.touches[0].clientY;
    touchMoved = false;
    // Long press delay to distinguish tap vs drag
    card._touchTimer = setTimeout(() => {
      _dragSrc = card;
      card.style.opacity = '0.5';
      card.style.transform = 'scale(1.03)';
      touchClone = card;
    }, 200);
  }, { passive: true });

  card.addEventListener('touchmove', e => {
    if (!_dragSrc || _dragSrc !== card) { clearTimeout(card._touchTimer); return; }
    touchMoved = true;
    e.preventDefault();
    const touch = e.touches[0];
    const els = document.elementsFromPoint(touch.clientX, touch.clientY);
    const target = els.find(el => el.classList.contains('ptask-card') && el !== card);
    if (target) {
      const rect = target.getBoundingClientRect();
      if (touch.clientY < rect.top + rect.height / 2) {
        col.insertBefore(card, target);
      } else {
        col.insertBefore(card, target.nextSibling);
      }
    }
  }, { passive: false });

  card.addEventListener('touchend', () => {
    clearTimeout(card._touchTimer);
    card.style.opacity = '1';
    card.style.transform = '';
    if (_dragSrc === card) {
      saveTaskOrder(col);
      _dragSrc = null;
    }
  });
}

async function saveTaskOrder(col) {
  const cards = [...col.querySelectorAll('.ptask-card')];
  const updates = cards.map((c, i) => ({ id: c.dataset.taskId, sort_order: i }));
  for (const u of updates) {
    await sb.from('tasks').update({ sort_order: u.sort_order }).eq('id', u.id);
  }
}

let currentEditTaskId = null;

function openEditTask(t) {
  currentEditTaskId = t.id;
  const form = document.getElementById('form-editTask');
  if (!form) { console.error('form-editTask introuvable'); return; }
  try {
    const statusMap = { faire: 'todo', fait: 'done', inprogress: 'inprogress', waiting: 'waiting', done: 'done', todo: 'todo' };
    form.elements['id'].value = t.id || '';
    form.elements['title'].value = t.title || '';
    form.querySelectorAll('[name=assignees]').forEach(c => {
      c.checked = c.value === (t.assignee_name || 'Romain');
    });
    // Masquer la section assignation pour les non-admins
    const assigneeSection = form.querySelector('.assignee-section');
    if (assigneeSection) assigneeSection.style.display = isAdmin() ? '' : 'none';
    // Masquer le bouton supprimer pour les non-admins
    const delBtn = document.getElementById('btn-delete-task');
    if (delBtn) delBtn.style.display = isAdmin() ? '' : 'none';
    form.elements['priority'].value = t.priority || 'Normal';
    form.elements['status'].value = statusMap[t.status] || 'todo';
    form.elements['due_date'].value = t.due_date || '';
    form.elements['description'].value = t.description || '';
  } catch(e) { console.error('openEditTask error', e); return; }
  // Reset photo input
  const photoInput = form.querySelector('[name=photo]');
  if (photoInput) photoInput.value = '';
  window._editTaskPhotoRemoved = false;
  // Show existing photo if any
  const img = document.getElementById('edit-task-photo-img');
  const removeBtn = document.getElementById('edit-task-photo-remove');
  if (img && removeBtn) {
    if (t.photo_url) {
      img.src = t.photo_url;
      img.style.display = 'block';
      removeBtn.style.display = 'block';
    } else {
      img.src = '';
      img.style.display = 'none';
      removeBtn.style.display = 'none';
    }
  }
  window._editTaskCurrentPhotoUrl = t.photo_url || null;
  openModal('editTask');
}

function previewNewTaskPhoto(input) {
  const file = input.files[0];
  if (!file) return;
  const preview = document.getElementById('new-task-photo-preview');
  const img = document.getElementById('new-task-photo-img');
  img.src = URL.createObjectURL(file);
  preview.style.display = 'block';
}
function clearNewTaskPhoto() {
  const input = document.querySelector('#form-newTask [name=photo]');
  if (input) input.value = '';
  document.getElementById('new-task-photo-preview').style.display = 'none';
  document.getElementById('new-task-photo-img').src = '';
}
function previewEditTaskPhoto(input) {
  const file = input.files[0];
  if (!file) return;
  const img = document.getElementById('edit-task-photo-img');
  const removeBtn = document.getElementById('edit-task-photo-remove');
  img.src = URL.createObjectURL(file);
  img.style.display = 'block';
  removeBtn.style.display = 'block';
}
function clearEditTaskPhoto() {
  const input = document.querySelector('#form-editTask [name=photo]');
  if (input) input.value = '';
  const img = document.getElementById('edit-task-photo-img');
  const removeBtn = document.getElementById('edit-task-photo-remove');
  img.src = ''; img.style.display = 'none'; removeBtn.style.display = 'none';
  window._editTaskPhotoRemoved = true;
}

async function uploadTaskPhoto(file, taskId) {
  const ext = file.name.split('.').pop();
  const path = `${taskId}_${Date.now()}.${ext}`;
  const { error } = await sb.storage.from('task-photos').upload(path, file, { upsert: true });
  if (error) throw error;
  const { data } = sb.storage.from('task-photos').getPublicUrl(path);
  return data.publicUrl;
}

async function saveEditTask() {
  const form = document.getElementById('form-editTask');
  if (!form || !currentEditTaskId) return;
  const assignees = [...form.querySelectorAll('[name=assignees]:checked')].map(c => c.value);
  if (!assignees.length) { showToast('⚠️ Vous n\'avez attribué cette tâche à personne. Veuillez sélectionner au moins un responsable.'); return; }
  // Vérifier si l'assignation change — seul l'admin peut changer le responsable
  const prevTask = (window._allTasks || []).find(t => t.id === currentEditTaskId);
  const prevAssignee = prevTask?.assignee_name || '';
  const newAssignee = assignees[0];
  if (!isAdmin() && newAssignee !== prevAssignee) {
    showToast('Seul l\'administrateur peut changer le responsable d\'une tâche.');
    return;
  }
  const baseUpdates = {
    title: form.elements['title'].value.trim(),
    priority: form.elements['priority'].value,
    status: form.elements['status'].value,
    due_date: form.elements['due_date'].value || null,
    description: form.elements['description'].value.trim() || null,
  };
  const photoInput = form.querySelector('[name=photo]');
  const photoFile = photoInput?.files[0];
  if (photoFile) {
    try {
      baseUpdates.photo_url = await uploadTaskPhoto(photoFile, currentEditTaskId);
    } catch(e) { showToast('Erreur upload photo : ' + e.message); return; }
  } else if (window._editTaskPhotoRemoved) {
    baseUpdates.photo_url = null;
  }
  const { error } = await sb.from('tasks').update({ ...baseUpdates, assignee_name: assignees[0] }).eq('id', currentEditTaskId);
  if (error) { showToast('Erreur : ' + error.message); return; }
  if (isAdmin() && assignees.length > 1) {
    for (let i = 1; i < assignees.length; i++) {
      await sb.from('tasks').insert({ ...baseUpdates, assignee_name: assignees[i], status: 'todo' });
    }
  }
  if (isAdmin() && newAssignee !== prevAssignee) logAudit('Réassignation tâche', `"${baseUpdates.title}" → ${newAssignee}`);
  closeModal('editTask');
  await loadAndRenderTasks();
  loadTasksBadge();
  showToast(assignees.length > 1 ? `Tâche assignée à ${assignees.length} personnes ✓` : 'Tâche mise à jour ✓');
}


async function deleteCurrentTask() {
  if (!currentEditTaskId) return;
  if (!isAdmin()) { showToast('Seul l\'administrateur peut supprimer une tâche.'); return; }
  if (!confirm('Supprimer cette tâche ?')) return;
  const t = (window._allTasks || []).find(t => t.id === currentEditTaskId);
  await sb.from('tasks').delete().eq('id', currentEditTaskId);
  logAudit('Suppression tâche', `"${t?.title || currentEditTaskId}"`);
  closeModal('editTask');
  await loadAndRenderTasks();
  showToast('Tâche supprimée');
}

async function quickDoneTask(id, currentStatus) {
  const newStatus = currentStatus === 'done' ? 'todo' : 'done';
  await updateTaskStatus(id, newStatus);
  await loadAndRenderTasks();
  showToast(newStatus === 'done' ? 'Tâche terminée ✓' : 'Tâche réouverte');
  if (newStatus === 'done' && window.puBravo) window.puBravo();
}

// Render clients table
// Tri du tableau CRM au clic sur les en-têtes (demande Romain 17/08) :
// CA → du plus gros au plus petit ; Potentiel → Élevé, Moyen, Faible ; Statut → Actif, Relance, Prospect, Inactif.
// Un 2e clic sur la même colonne inverse l'ordre.
let _crmClients = [];
let _crmTri = { col: null, sens: 1 };
const _rangPotentiel = { 'Élevé': 0, 'Moyen': 1, 'Faible': 2 };
const _rangStatut = { 'Actif': 0, 'Relance': 1, 'Prospect': 2, 'Inactif': 3 };

function trierClients(col) {
  _crmTri.sens = (_crmTri.col === col) ? -_crmTri.sens : 1;
  _crmTri.col = col;
  const tri = [..._crmClients];
  const s = _crmTri.sens;
  if (col === 'revenue') tri.sort((a, b) => s * ((parseFloat(b.revenue) || 0) - (parseFloat(a.revenue) || 0)));
  else if (col === 'dernier') tri.sort((a, b) => s * ((b._dContact || '').localeCompare(a._dContact || '')));
  else if (col === 'potential') tri.sort((a, b) => s * ((_rangPotentiel[a.potential] ?? 9) - (_rangPotentiel[b.potential] ?? 9)) || (parseFloat(b.revenue) || 0) - (parseFloat(a.revenue) || 0));
  else if (col === 'status') tri.sort((a, b) => s * ((_rangStatut[a.status] ?? 9) - (_rangStatut[b.status] ?? 9)) || (parseFloat(b.revenue) || 0) - (parseFloat(a.revenue) || 0));
  else tri.sort((a, b) => s * (a.company || '').localeCompare(b.company || '', 'fr'));
  renderClientsTable(tri, true);
  // Petite flèche sur la colonne triée
  document.querySelectorAll('#page-crm .data-table thead .tri-fleche').forEach(f => f.textContent = '');
  const th = document.querySelector(`#page-crm .data-table thead th[data-tri="${col}"] .tri-fleche`);
  if (th) th.textContent = _crmTri.sens === 1 ? '▼' : '▲';
}

function initTriCrm() {
  document.querySelectorAll('#page-crm .data-table thead th[data-tri]').forEach(th => {
    if (th._triPret) return;
    th._triPret = true;
    th.addEventListener('click', () => trierClients(th.dataset.tri));
  });
}

function renderClientsTable(clients, dejaTrie) {
  if (!dejaTrie) {
    _crmClients = clients; _crmTri.col = null;
    document.querySelectorAll('#page-crm .data-table thead .tri-fleche').forEach(f => f.textContent = '');
  }
  initTriCrm();
  // Les 3 compteurs du haut de la page CRM, calculés depuis les fiches (réel Qonto)
  const actifs = clients.filter(c => c.status === 'Actif' || c.status === 'Relance');
  const elA = document.getElementById('crm-stat-actifs');
  if (elA) elA.textContent = actifs.length;
  const elCA = document.getElementById('crm-stat-ca');
  if (elCA) elCA.textContent = Math.round(actifs.reduce((s, c) => s + (parseFloat(c.revenue) || 0), 0)).toLocaleString('fr-FR') + ' €';
  const elP = document.getElementById('crm-stat-prospects');
  if (elP) elP.textContent = clients.filter(c => c.status === 'Prospect').length;

  const tbody = document.querySelector('#page-crm .data-table tbody');
  if (!tbody) return;
  tbody.innerHTML = clients.map(c => {
    const potClass = { 'Élevé': 'success', 'Moyen': 'warning', 'Faible': 'danger' }[c.potential] || 'warning';
    const statusClass = { 'Actif': 'success', 'Prospect': 'info', 'Inactif': 'text2', 'Relance': 'warning' }[c.status] || 'info';
    return `<tr>
      <td><strong>${c.company}</strong></td>
      <td>${c.contact_name || '—'}</td>
      <td>${c.email || '—'}</td>
      <td>${c.revenue ? c.revenue.toLocaleString('fr-FR') + ' €' : '—'}</td>
      ${celluleDernierContact(c)}
      <td><span class="badge ${potClass}">${c.potential}</span></td>
      <td><span class="badge ${statusClass}">${c.status}</span></td>
      <td>
        <button class="btn-icon" onclick="editClient('${c.id}')" title="Modifier">✏️</button>
        <button class="btn-icon" onclick="deleteClientById('${c.id}')" title="Supprimer">🗑️</button>
      </td>
    </tr>`;
  }).join('');
}

// Render messages
async function deleteMessage(id) {
  if (!confirm('Êtes-vous sûr de vouloir supprimer ce message ?')) return;
  const { error } = await sb.from('messages').delete().eq('id', id);
  if (error) { showToast('Erreur : ' + error.message); return; }
  const el = document.querySelector(`.chat-msg[data-id="${id}"]`);
  if (el) el.remove();
}

// WhatsApp channel selection
// Génère un canal DM unique par paire (ex: dm-flora-romain)
function dmChannelName(otherName) {
  const me = (currentProfile?.name || '').split(' ')[0].toLowerCase();
  const them = otherName.toLowerCase();
  return 'dm-' + [me, them].sort().join('-');
}

function waSelectChannel(el, channelKey, name, avatar) {
  document.querySelectorAll('.wa-conv-item').forEach(i => i.classList.remove('active'));
  el.classList.add('active');
  document.getElementById('waSidebar')?.classList.add('hidden');
  document.getElementById('waBackBtn').style.display = 'flex';
  const avatarEl = document.getElementById('waChatAvatar');
  if (avatarEl) { avatarEl.textContent = avatar; avatarEl.style.background = el.querySelector('.wa-conv-avatar')?.style.background || '#25D366'; }
  document.getElementById('chatHeader').textContent = name;
  const subs = { general:'Canal principal de l\'équipe', annonces:'Informations importantes' };
  document.getElementById('waChatSub').textContent = subs[channelKey] || 'En ligne';
  document.getElementById('chatInput').placeholder = `Message dans ${name}…`;
  // Calculer le vrai canal : DM = paire unique, groupe = tel quel
  const isDM = channelKey.startsWith('dm-');
  const realChannel = isDM ? dmChannelName(channelKey.replace('dm-', '')) : channelKey;
  if (typeof switchChannel === 'function') switchChannel(realChannel);
}

function waShowSidebar() {
  document.getElementById('waSidebar')?.classList.remove('hidden');
  document.getElementById('waBackBtn').style.display = 'none';
}

// Avatar couleurs par personne
const WA_COLORS = { Romain:'var(--color-romain)', Ketsia:'var(--color-ketsia)', Flora:'var(--color-flora)', Gloria:'var(--color-gloria)' };

function renderMessages(messages) {
  const container = document.getElementById('chatMessages');
  if (!container) return;
  let lastDate = '';
  let html = '';
  messages.forEach(m => {
    const isMine = m.author_id === currentUser?.id;
    const d = new Date(m.created_at);
    const dateKey = d.toLocaleDateString('fr-FR', { day:'2-digit', month:'long', year:'numeric' });
    if (dateKey !== lastDate) {
      html += `<div class="wa-date-sep"><span>${dateKey}</span></div>`;
      lastDate = dateKey;
    }
    const time = d.toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' });
    const firstName = (m.author_name || '?').split(' ')[0];
    const initials = firstName[0].toUpperCase();
    const avatarColor = WA_COLORS[firstName] || '#555';
    const isVoice = m.content?.startsWith('__voice__:');
    const isImg   = m.content?.startsWith('__img__:');
    const isFile  = m.content?.startsWith('__file__:');
    let bubbleContent;
    if (isVoice) {
      const url = m.content.replace('__voice__:','');
      bubbleContent = `<div class="wa-audio"><span style="font-size:1.2rem">🎤</span><audio controls src="${url}" style="flex:1;height:32px;max-width:200px"></audio></div>`;
    } else if (isImg) {
      const url = m.content.replace('__img__:','');
      bubbleContent = `<img src="${url}" style="max-width:220px;max-height:200px;border-radius:8px;display:block;cursor:pointer" onclick="window.open('${url}','_blank')">`;
    } else if (isFile) {
      try { const {url,name} = JSON.parse(m.content.replace('__file__:','')); bubbleContent = `<a href="${url}" download="${name}" target="_blank" style="display:flex;align-items:center;gap:8px;color:var(--gold);text-decoration:none;font-size:.85rem;background:var(--bg4);padding:8px 12px;border-radius:8px"><span style="font-size:1.6rem">📄</span><div><div style="font-weight:600">${name}</div><div style="font-size:.7rem;color:var(--text3)">Appuyer pour télécharger</div></div></a>`; } catch { bubbleContent = `<div class="chat-text">${m.content}</div>`; }
    } else {
      bubbleContent = `<div class="chat-text">${m.content}</div>`;
    }
    html += `<div class="chat-msg ${isMine ? 'mine' : ''}" data-id="${m.id}">
      ${!isMine ? `<div class="chat-avatar-wa" style="background:${avatarColor};color:${firstName==='Romain'?'#000':'#fff'}">${initials}</div>` : ''}
      <div class="chat-bubble">
        ${!isMine ? `<div class="chat-name">${firstName}</div>` : ''}
        ${bubbleContent}
        <div class="chat-time">${time}</div>
      </div>
      <button class="msg-delete-btn" onclick="deleteMessage('${m.id}')" title="Supprimer">✕</button>
    </div>`;
  });
  container.innerHTML = html;
  container.scrollTop = container.scrollHeight;
}

// ===== FICHIERS EN CHAT =====
const CHAT_ALLOWED_TYPES = /\.(png|jpg|jpeg|gif|webp|pdf|pages|doc|docx|xls|xlsx|ppt|pptx|txt|csv|zip|mp4|mov|heic|svg)$/i;

async function sendChatFile(file) {
  if (!file) return;
  if (!currentUser) { showToast('Connecte-toi pour envoyer un fichier'); return; }

  // Accepter tous les types mais avertir si format inhabituel
  const safeName = file.name.replace(/[^a-zA-Z0-9._\-]/g, '_');
  const path = `chat-files/${Date.now()}_${safeName}`;

  showToast('⏳ Envoi en cours…');
  try {
    // Essayer d'abord chat-files, sinon fallback sur task-photos (existant)
    let bucket = 'chat-files';
    let upResult = await sb.storage.from(bucket).upload(path, file, { upsert: true, contentType: file.type || 'application/octet-stream' });
    if (upResult.error?.message?.toLowerCase().includes('not found') || upResult.error?.message?.toLowerCase().includes('bucket')) {
      bucket = 'task-photos';
      upResult = await sb.storage.from(bucket).upload(path, file, { upsert: true, contentType: file.type || 'application/octet-stream' });
    }
    const upErr = upResult.error;
    if (upErr) { showToast('❌ Erreur upload : ' + upErr.message); return; }
    const { data: urlData } = sb.storage.from(bucket).getPublicUrl(path);
    const url = urlData?.publicUrl;
    if (!url) { showToast('❌ Impossible d\'obtenir l\'URL du fichier'); return; }

    const isImage = /\.(png|jpg|jpeg|gif|webp|heic|svg)$/i.test(file.name);
    const content = isImage
      ? `__img__:${url}`
      : `__file__:${JSON.stringify({ url, name: file.name, size: file.size, type: file.type })}`;

    const { error: msgErr } = await sb.from('messages').insert([{
      channel: activeChannel,
      content,
      author_name: currentProfile?.name || currentUser.email,
      author_id: currentUser.id
    }]);
    if (msgErr) { showToast('❌ Erreur message : ' + msgErr.message); return; }
    showToast('✅ Fichier envoyé !');
  } catch(e) {
    showToast('❌ Erreur : ' + (e.message || 'inconnue'));
  }
}

// Drag & drop sur la zone de messages — initialisé à la demande
function initChatDrop() {
  if (window._globalDropInit) return;
  window._globalDropInit = true;

  const overlay = document.createElement('div');
  overlay.id = 'global-drop-overlay';
  overlay.innerHTML = '<div>📎 Dépose ton fichier ici</div>';
  overlay.style.cssText = 'display:none;position:fixed;inset:0;background:#25D36680;z-index:9999;align-items:center;justify-content:center;font-size:1.8rem;font-weight:700;color:#fff;text-align:center;backdrop-filter:blur(4px)';
  document.body.appendChild(overlay);

  let dragCounter = 0;

  document.addEventListener('dragenter', e => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    dragCounter++;
    overlay.style.display = 'flex';
  });

  document.addEventListener('dragleave', e => {
    dragCounter--;
    if (dragCounter <= 0) { dragCounter = 0; overlay.style.display = 'none'; }
  });

  document.addEventListener('dragover', e => {
    if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
  });

  document.addEventListener('drop', e => {
    e.preventDefault();
    dragCounter = 0;
    overlay.style.display = 'none';
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    // Uniquement si on est sur la page messages
    const msgPage = document.getElementById('page-messages');
    if (msgPage?.classList.contains('active')) {
      sendChatFile(file);
    } else {
      showToast('Ouvre d\'abord une conversation pour envoyer un fichier');
    }
  });

  // Coller une image depuis le presse-papier (Ctrl+V)
  document.addEventListener('paste', e => {
    const msgPage = document.getElementById('page-messages');
    if (!msgPage?.classList.contains('active')) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) { sendChatFile(file); break; }
      }
    }
  });
}

// ===== MESSAGES VOCAUX =====
let mediaRecorder = null;
let audioChunks = [];
let voiceTimerInterval = null;
let voiceSeconds = 0;

async function toggleVoiceRecord() {
  const btn = document.getElementById('voiceRecordBtn');
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    sendVoiceRecord();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    audioChunks = [];
    mediaRecorder.ondataavailable = e => audioChunks.push(e.data);
    mediaRecorder.start();
    btn.classList.add('recording');
    document.getElementById('waVoiceBar').style.display = 'flex';
    document.getElementById('waVoiceTimer').textContent = '0:00';
    voiceSeconds = 0;
    voiceTimerInterval = setInterval(() => {
      voiceSeconds++;
      const m = Math.floor(voiceSeconds/60);
      const s = voiceSeconds%60;
      document.getElementById('waVoiceTimer').textContent = `${m}:${s.toString().padStart(2,'0')}`;
    }, 1000);
  } catch(e) {
    showToast('Microphone non autorisé');
  }
}

function cancelVoiceRecord() {
  if (mediaRecorder) { mediaRecorder.stream.getTracks().forEach(t=>t.stop()); mediaRecorder = null; }
  clearInterval(voiceTimerInterval);
  document.getElementById('waVoiceBar').style.display = 'none';
  document.getElementById('voiceRecordBtn').classList.remove('recording');
}

async function sendVoiceRecord() {
  if (!mediaRecorder) return;
  mediaRecorder.stop();
  clearInterval(voiceTimerInterval);
  document.getElementById('voiceRecordBtn').classList.remove('recording');
  document.getElementById('waVoiceBar').style.display = 'none';
  mediaRecorder.onstop = async () => {
    const blob = new Blob(audioChunks, { type: 'audio/webm' });
    const path = `voice/${Date.now()}_${currentUserName || 'user'}.webm`;
    const { error } = await sb.storage.from('voice-messages').upload(path, blob, { upsert: true });
    if (error) { showToast('Erreur upload audio'); return; }
    const { data } = sb.storage.from('voice-messages').getPublicUrl(path);
    const url = data?.publicUrl;
    await sb.from('messages').insert([{
      channel: activeChannel,
      content: `__voice__:${url}`,
      author_name: currentProfile?.name || currentUser.email,
      author_id: currentUser.id
    }]);
    mediaRecorder.stream.getTracks().forEach(t=>t.stop());
    mediaRecorder = null;
  };
}

// Render inventory
function renderInventory(items) {
  const grid = document.querySelector('#page-inventory .inventory-grid');
  if (!grid || !items.length) return;
  grid.innerHTML = items.map(item => {
    const condClass = { 'Bon état': 'good', 'Vérifier': 'warning', 'À réparer': 'danger' }[item.condition] || 'good';
    return `<div class="inv-card">
      <div class="inv-img">${item.emoji || '📦'}</div>
      <div class="inv-info">
        <strong>${item.name}</strong>
        <div class="inv-meta">
          <span class="inv-qty">${item.price_per_day ? item.price_per_day + ' €/J' : 'Qté : ' + (item.quantity || 1)}</span>
          <span class="inv-status ${condClass}">${item.condition}</span>
        </div>
        <span class="inv-location">📍 ${item.location || '—'}</span>
      </div>
    </div>`;
  }).join('');
}

// Render suppliers
function renderSuppliers(suppliers) {
  const grid = document.querySelector('#page-suppliers .supplier-grid');
  if (!grid || !suppliers.length) return;
  grid.innerHTML = suppliers.map(s => {
    const stars = '★'.repeat(s.rating || 4) + '☆'.repeat(5 - (s.rating || 4));
    const emoji = {'Traiteur':'🍽','DJ':'🎧','Animateur':'🎤','Hôtesse':'👩','Sonorisation':'🔊','Artiste':'🎨','Domaine':'🏡'}[s.category] || '🤝';
    return `<div class="supplier-card" onclick="openEditSupplierById('${s.id}')" style="cursor:pointer" title="Cliquer pour modifier">
      <div class="supplier-header">
        <div class="supplier-avatar">${emoji}</div>
        <div><strong>${s.name}</strong><span class="supplier-cat">${s.category || ''}</span></div>
        <div class="supplier-rating">${stars}</div>
      </div>
      <div class="supplier-details">
        <p>📞 ${s.phone || '—'}</p>
        <p>✉ ${s.email || '—'}</p>
      </div>
      ${s.price ? `<div style="font-size:.8rem;color:var(--gold);font-weight:600;margin-bottom:3px">💰 ${s.price}</div>` : ''}
      <div class="supplier-collab">${s.notes || (s.collaborations ? s.collaborations + ' collab(s)' : 'Partenaire')}</div>
    </div>`;
  }).join('');
}

// Render mileage — focus mode per person
let allMileageEntries = [];
let mileageFocusPerson = null;
let mileageFocusMonth = null;

const MILEAGE_MEMBERS = [
  { name: 'Romain',  aliases: ['Romain', 'Romain Capdepont'], color: 'var(--color-romain)' },
  { name: 'Ketsia',  aliases: ['Ketsia'],                     color: 'var(--color-ketsia)'  },
  { name: 'Flora',   aliases: ['Flora', 'Flora Boyer'],        color: 'var(--color-flora)'   },
  { name: 'Gloria',  aliases: ['Gloria'],                      color: 'var(--color-gloria)'  },
];
const KM_MONTH_NAMES = ['','Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'];
const KM_MONTH_FULL  = ['','Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

function renderMileage(entries) {
  allMileageEntries = entries || [];
  renderMileageBoard();
}

function filterMileageMonth() {
  mileageFocusMonth = document.getElementById('mileage-month-filter')?.value || null;
  renderMileageBoard();
}

function focusMileagePerson(name) {
  mileageFocusPerson = mileageFocusPerson === name ? null : name;
  renderMileageBoard();
}

function renderMileageBoard() {
  const board = document.getElementById('mileage-board');
  if (!board) return;

  if (mileageFocusPerson) {
    // ——— FOCUS MODE : affiche une seule personne en pleine largeur ———
    const member = MILEAGE_MEMBERS.find(m => m.name === mileageFocusPerson);
    if (!member) return;

    const myEntries = allMileageEntries.filter(e => member.aliases.some(a => (e.user_name || '').includes(a)));

    // Construire le sélecteur de mois disponibles
    const months = [...new Set(myEntries.map(e => e.trip_date?.slice(0,7)).filter(Boolean))].sort().reverse();
    if (!mileageFocusMonth && months.length) mileageFocusMonth = months[0];

    const monthEntries = mileageFocusMonth
      ? myEntries.filter(e => e.trip_date?.startsWith(mileageFocusMonth))
      : myEntries;

    const totalKm  = myEntries.filter(e=>!e.is_utility).reduce((s,e)=>s+(parseFloat(e.km)||0),0);
    const totalAmt = myEntries.filter(e=>!e.is_utility).reduce((s,e)=>s+(parseFloat(e.amount)||0),0);
    const mKm  = monthEntries.filter(e=>!e.is_utility).reduce((s,e)=>s+(parseFloat(e.km)||0),0);
    const mAmt = monthEntries.filter(e=>!e.is_utility).reduce((s,e)=>s+(parseFloat(e.amount)||0),0);

    const monthOpts = months.map(k => {
      const [y,m] = k.split('-');
      const label = `${KM_MONTH_FULL[parseInt(m)]} ${y}`;
      return `<option value="${k}" ${k===mileageFocusMonth?'selected':''}>${label}</option>`;
    }).join('');

    const trips = monthEntries.map(e => {
      const date = e.trip_date ? new Date(e.trip_date+'T00:00:00').toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'}) : '—';
      return `<tr>
        <td style="color:var(--text2);white-space:nowrap">${date}</td>
        <td>${e.motif || ''}</td>
        <td>${e.departure||''}</td>
        <td>${e.destination||''}</td>
        <td style="text-align:right;font-weight:600">${Math.round(e.km||0)} km</td>
        <td style="text-align:right;color:${member.color};font-weight:700">${(parseFloat(e.amount)||0).toFixed(2)} €</td>
        <td><button class="btn-icon" style="font-size:11px" onclick="deleteMileageById('${e.id}')">🗑</button></td>
      </tr>`;
    }).join('') || `<tr><td colspan="7" style="color:var(--text2);text-align:center;padding:1.5rem">Aucun trajet ce mois</td></tr>`;

    board.innerHTML = `
      <div class="km-focus-panel" style="--person-color:${member.color}">
        <div class="km-focus-header">
          <button class="btn-outline" style="font-size:.8rem;padding:6px 12px" onclick="focusMileagePerson('${member.name}')">← Retour</button>
          <div style="display:flex;align-items:center;gap:12px">
            <img src="photos/${member.name.toLowerCase()}.jpg" class="person-col-photo" alt="${member.name}" style="width:44px;height:44px">
            <div>
              <div style="font-weight:700;font-size:1.1rem">${member.name}</div>
              <div style="font-size:.8rem;color:var(--text2)">Total 2026 : ${Math.round(totalKm)} km · ${totalAmt.toFixed(2)} €</div>
            </div>
          </div>
          <select onchange="mileageFocusMonth=this.value;renderMileageBoard()" style="background:var(--bg3);border:1px solid var(--border);color:var(--text);border-radius:8px;padding:8px 14px;font-size:.875rem">
            ${monthOpts}
          </select>
        </div>
        <div class="km-focus-stats">
          <div class="km-stat-card"><div class="km-stat-val" style="color:${member.color}">${Math.round(mKm)} km</div><div class="km-stat-label">Ce mois</div></div>
          <div class="km-stat-card"><div class="km-stat-val" style="color:${member.color}">${mAmt.toFixed(2)} €</div><div class="km-stat-label">Remboursement</div></div>
          <div class="km-stat-card"><div class="km-stat-val">${monthEntries.length}</div><div class="km-stat-label">Trajets</div></div>
          <div class="km-stat-card"><div class="km-stat-val">${monthEntries.length ? Math.round(mKm/monthEntries.length) : 0} km</div><div class="km-stat-label">Moy. / trajet</div></div>
        </div>
        <div class="events-table-wrap" style="margin-top:8px">
          <table class="data-table">
            <thead><tr><th>Date</th><th>Motif</th><th>Départ</th><th>Destination</th><th style="text-align:right">Km</th><th style="text-align:right">Montant</th><th></th></tr></thead>
            <tbody>${trips}</tbody>
          </table>
        </div>
      </div>`;
  } else {
    // ——— VUE GRILLE : 4 cartes cliquables ———
    const filterMonth = mileageFocusMonth;
    const entries = filterMonth ? allMileageEntries.filter(e => e.trip_date?.startsWith(filterMonth)) : allMileageEntries;

    board.innerHTML = MILEAGE_MEMBERS.map(member => {
      const myEntries = entries.filter(e => member.aliases.some(a => (e.user_name||'').includes(a)));
      const totalKm  = myEntries.filter(e=>!e.is_utility).reduce((s,e)=>s+(parseFloat(e.km)||0),0);
      const totalAmt = myEntries.filter(e=>!e.is_utility).reduce((s,e)=>s+(parseFloat(e.amount)||0),0);

      // Résumé par mois (dans vue grille, max 3 mois visibles)
      const byMonth = {};
      myEntries.filter(e=>!e.is_utility).forEach(e => {
        const k = e.trip_date?.slice(0,7) || '—';
        if (!byMonth[k]) byMonth[k] = { km:0, amt:0 };
        byMonth[k].km  += parseFloat(e.km)||0;
        byMonth[k].amt += parseFloat(e.amount)||0;
      });
      const monthRows = Object.entries(byMonth).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,6).map(([k,v]) => {
        const [y,m] = k.split('-');
        return `<div class="km-mini-month">
          <span>${KM_MONTH_NAMES[parseInt(m)||0]} ${y}</span>
          <span style="color:${member.color};font-weight:600">${Math.round(v.km)} km · ${v.amt.toFixed(0)} €</span>
        </div>`;
      }).join('') || '<div style="color:var(--text2);font-size:.8rem;padding:.5rem 0">Aucun trajet</div>';

      return `<div class="person-col km-person-card" style="--person-color:${member.color};cursor:pointer" onclick="focusMileagePerson('${member.name}')">
        <div class="person-col-header">
          <img src="photos/${member.name.toLowerCase()}.jpg" class="person-col-photo" alt="${member.name}">
          <div>
            <div class="person-col-name">${member.name}</div>
            <div style="font-size:.75rem;color:var(--text2)">Cliquer pour détail</div>
          </div>
          <div style="margin-left:auto;text-align:right">
            <div class="person-task-count" style="color:${member.color}">${Math.round(totalKm)} km</div>
            <div style="font-size:.7rem;color:var(--text2)">${totalAmt.toFixed(2)} €</div>
          </div>
        </div>
        <div class="person-tasks" style="padding:8px 0">${monthRows}</div>
      </div>`;
    }).join('');
  }
}

// Render finances
function renderFinances(entries) {
  const factures = entries.filter(e => e.type === 'facture');
  _allFactures = factures;
  const devis    = entries.filter(e => e.type === 'devis');

  // Depuis le 16/08/2026, l'onglet Factures affiche les factures officielles Qonto (banque_factures)
  renderFacturesOfficielles().catch(console.error);

  const devisTbody = document.getElementById('fin-devis-body');
  if (devisTbody) {
    devisTbody.innerHTML = devis.length ? devis.map(d => {
      const statusColors = { 'Envoyé':'#F5C518','Fait':'#4CAF50','En attente':'var(--text2)','⚠ Urgent':'#f44336' };
      const sc = statusColors[d.status] || 'var(--text2)';
      return `<tr>
        <td>${d.client || '—'}</td>
        <td style="font-weight:700">${d.amount ? parseFloat(d.amount).toLocaleString('fr-FR') + ' €' : 'En cours'}</td>
        <td>${d.invoice_date ? new Date(d.invoice_date).toLocaleDateString('fr-FR') : '—'}</td>
        <td>${d.notes || '—'}</td>
        <td>
          <select onchange="updateFinanceStatus('${d.id}', this.value)" style="background:var(--bg3);color:${sc};border:1px solid var(--border);border-radius:6px;padding:4px 8px;font-size:.8rem;font-weight:600">
            ${['Envoyé','Fait','En attente','⚠ Urgent'].map(s=>`<option ${d.status===s?'selected':''}>${s}</option>`).join('')}
          </select>
        </td>
        <td><button class="btn-icon" onclick="deleteFinanceEntry('${d.id}')" title="Supprimer">🗑</button></td>
      </tr>`;
    }).join('') : '<tr><td colspan="6" style="text-align:center;color:var(--text2);padding:2rem">Aucun devis — cliquez sur "+ Nouveau devis"</td></tr>';
  }
}

// Render créances clients (factures impayées)
// Depuis le 16/08/2026, les créances viennent des factures Qonto officielles (banque_factures)
// affichées par renderCreancesReelles() dans app.js — cette ancienne version (saisie manuelle) est désactivée.
function renderCreances(entries) {
  return;
  const impayees = entries.filter(e => e.type === 'facture' && e.status !== 'Payée');
  const statEl = document.getElementById('stat-creances-count');
  if (statEl) statEl.textContent = impayees.length;
  const total = impayees.reduce((s, f) => s + (parseFloat(f.amount) || 0), 0);

  const totalEl = document.getElementById('creances-total');
  if (totalEl) totalEl.textContent = total.toLocaleString('fr-FR', { minimumFractionDigits: 0 }) + ' €';

  const dashTotalEl = document.getElementById('stat-creances-total');
  if (dashTotalEl) dashTotalEl.textContent = total > 0 ? 'Total : ' + total.toLocaleString('fr-FR') + ' €' : '';

  // Carte KPI dynamique dans Finances
  const kpiMontant = document.getElementById('fkpi-creances-montant');
  const kpiLabel = document.getElementById('fkpi-creances-label');
  if (kpiMontant && kpiLabel) {
    if (impayees.length === 0) {
      kpiMontant.textContent = '✅ 0 €';
      kpiMontant.className = 'fkpi-val success';
      kpiLabel.textContent = 'Aucune créance impayée';
    } else {
      const clients = [...new Set(impayees.map(f => f.client).filter(Boolean))];
      kpiMontant.textContent = total.toLocaleString('fr-FR') + ' €';
      kpiMontant.className = 'fkpi-val danger';
      kpiLabel.innerHTML = `❌ ${impayees.length} facture${impayees.length > 1 ? 's' : ''} impayée${impayees.length > 1 ? 's' : ''}<br><span style="font-size:.72rem;color:var(--text2)">${clients.slice(0,3).join(', ')}${clients.length > 3 ? '…' : ''}</span>`;
    }
  }

  const tbody = document.getElementById('creances-tbody');
  if (!tbody) return;
  if (!impayees.length) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--text2);padding:2rem">✅ Aucune créance — toutes les factures sont payées</td></tr>';
    return;
  }
  tbody.innerHTML = impayees.map(f => `
    <tr data-id="${f.id}" style="cursor:pointer" onclick="openEditFacture('${f.id}')" title="Cliquer pour modifier">
      <td>${f.client || '—'}</td>
      <td style="font-weight:700;color:var(--gold)">${f.amount ? parseFloat(f.amount).toLocaleString('fr-FR') + ' €' : '—'}</td>
      <td>${f.invoice_date ? new Date(f.invoice_date).toLocaleDateString('fr-FR') : '—'}</td>
      <td onclick="event.stopPropagation()">
        <select onchange="markInvoicePaid('${f.id}', this)" data-prev="Impayé"
          style="background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:4px 8px;font-size:.8rem;cursor:pointer">
          <option selected>Impayé</option>
          <option>Payé</option>
        </select>
      </td>
    </tr>`).join('');
}

// Liste des factures officielles Qonto, groupées par mois (lecture seule — la source est Qonto)
async function renderFacturesOfficielles() {
  const tbody = document.getElementById('fin-factures-body');
  if (!tbody) return;
  const { data, error } = await sb.from('banque_factures').select('*').order('date_emission', { ascending: false });
  if (error || !data || !data.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text2);padding:2rem">Aucune facture — importe ton export factures Qonto dans l\'onglet Charges</td></tr>';
    return;
  }
  const MOIS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const grouped = {};
  data.forEach(f => {
    const key = `${f.annee}-${String(f.mois).padStart(2, '0')}`;
    (grouped[key] = grouped[key] || []).push(f);
  });
  tbody.innerHTML = Object.keys(grouped).sort().reverse().map(key => {
    const [yr, mo] = key.split('-');
    const rows = grouped[key].map(f => {
      const badge = f.statut === 'paid'
        ? '<span style="font-size:.72rem;background:rgba(76,175,80,.18);color:#4CAF50;border-radius:6px;padding:2px 8px;font-weight:700">Payée</span>'
        : f.statut === 'canceled'
        ? '<span style="font-size:.72rem;background:var(--bg3);color:var(--text3);border-radius:6px;padding:2px 8px">Annulée</span>'
        : '<span style="font-size:.72rem;background:rgba(245,197,24,.18);color:var(--gold);border-radius:6px;padding:2px 8px;font-weight:700">En attente</span>';
      const dim = f.statut === 'canceled' ? 'opacity:.45;' : '';
      return `<tr style="${dim}">
        <td style="color:var(--text2);white-space:nowrap">${f.numero}</td>
        <td>${(f.client || '—').split(' ').slice(0, 5).join(' ')}</td>
        <td style="font-weight:700;color:var(--gold);${f.statut === 'canceled' ? 'text-decoration:line-through' : ''}">${(parseFloat(f.ht) || 0).toLocaleString('fr-FR')} €</td>
        <td>${(parseFloat(f.ttc) || 0).toLocaleString('fr-FR')} €</td>
        <td style="white-space:nowrap">${new Date(f.date_emission).toLocaleDateString('fr-FR')}</td>
        <td style="font-size:.82rem;color:var(--text2)">${(f.objet || '—').slice(0, 60)}</td>
        <td>${badge}</td>
      </tr>`;
    }).join('');
    return `<tr><td colspan="7" style="padding:1rem 0 .3rem;font-weight:700;font-size:.85rem;color:var(--gold);letter-spacing:.05em;border-bottom:1px solid var(--border);text-transform:uppercase">${MOIS[parseInt(mo) - 1]} ${yr}</td></tr>${rows}`;
  }).join('');
}

async function saveNewCreance(e) {
  e.preventDefault();
  const form = e.target;
  const data = {
    type: 'facture',
    client: form.querySelector('[name=client]').value,
    amount: parseFloat(form.querySelector('[name=amount]').value),
    invoice_date: form.querySelector('[name=invoice_date]').value,
    status: 'Non payé',
  };
  const { error } = await sb.from('finances').insert([data]);
  if (error) { showToast('Erreur : ' + error.message); return; }
  showToast('Créance ajoutée ✓');
  closeModal('newCreance');
  form.reset();
  const { data: entries } = await sb.from('finances').select('*').order('invoice_date', { ascending: false });
  if (entries) renderCreances(entries);
}

async function markInvoicePaid(id, selectEl) {
  if (selectEl.value !== 'Payé') return;
  const confirmed = confirm('Êtes-vous sûr que cette facture a été payée ?');
  if (!confirmed) { selectEl.value = 'Impayé'; return; }
  const { error } = await sb.from('finances').update({ status: 'Payée' }).eq('id', id);
  if (error) { showToast('Erreur : ' + error.message); selectEl.value = 'Impayé'; return; }
  showToast('Facture marquée comme payée ✓');
  // Retirer la ligne sans recharger
  const row = document.querySelector(`#creances-tbody tr[data-id="${id}"]`);
  if (row) row.remove();
  // Recalculer l'encours
  const remaining = [...document.querySelectorAll('#creances-tbody tr[data-id]')];
  // Recharger pour avoir le bon total
  const entries = await sb.from('finances').select('*').order('invoice_date', { ascending: false });
  if (!entries.error) renderCreances(entries.data);
}

// =============================================
// PROSPECTS
// =============================================
const TEMP_LABELS = { froid: '❄️ Froid', tiede: '🌤 Tiède', chaud: '🔥 Chaud' };
const TEMP_COLORS = { froid: '#4A9EFF', tiede: '#F5C518', chaud: '#FF6B9D' };
const PROSPECT_STATUS_COLORS = {
  'À contacter': '#9B59B6', 'Contacté': '#4A9EFF', 'Devis envoyé': '#F5C518',
  'En attente retour': '#FF9800', 'Négociation': '#FF6B9D', 'Gagné': '#4CAF50', 'Perdu': '#f44336'
};

async function loadAndRenderProspects() {
  const { data, error } = await sb.from('prospects').select('*').order('followup_date', { ascending: true, nullsFirst: false });
  if (error) { console.error(error); return; }
  renderProspects(data || []);
}

function renderProspects(prospects) {
  const today = new Date().toISOString().slice(0, 10);
  const chauds = prospects.filter(p => p.temperature === 'chaud' && p.status !== 'Gagné' && p.status !== 'Perdu');
  const relances = prospects.filter(p => p.followup_date && p.followup_date <= today && p.status !== 'Gagné' && p.status !== 'Perdu');
  const caTotal = prospects.filter(p => p.status !== 'Perdu').reduce((s, p) => s + (parseFloat(p.estimated_amount) || 0), 0);

  const el = id => document.getElementById(id);
  if (el('prospect-count')) el('prospect-count').textContent = prospects.filter(p => p.status !== 'Gagné' && p.status !== 'Perdu').length;
  if (el('prospect-chaud')) el('prospect-chaud').textContent = chauds.length;
  if (el('prospect-relance')) el('prospect-relance').textContent = relances.length;
  if (el('prospect-ca-estime')) el('prospect-ca-estime').textContent = caTotal.toLocaleString('fr-FR') + ' €';

  const tbody = document.getElementById('prospects-tbody');
  if (!tbody) return;
  if (!prospects.length) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;color:var(--text2);padding:2rem">Aucun prospect — cliquez sur "+ Nouveau prospect"</td></tr>';
    return;
  }
  tbody.innerHTML = prospects.map(p => {
    const isLate = p.followup_date && p.followup_date < today && p.status !== 'Gagné' && p.status !== 'Perdu';
    const relanceStr = p.followup_date ? new Date(p.followup_date + 'T00:00:00').toLocaleDateString('fr-FR') : '—';
    const statusColor = PROSPECT_STATUS_COLORS[p.status] || '#aaa';
    const tempColor = TEMP_COLORS[p.temperature] || '#aaa';
    return `<tr style="${isLate ? 'background:rgba(244,67,54,0.08);border-left:3px solid #f44336' : ''}">
      <td><strong>${p.name}</strong></td>
      <td style="font-size:.8rem">${p.contact_name || '—'}${p.phone ? '<br><span style="color:var(--text2)">' + p.phone + '</span>' : ''}</td>
      <td style="text-align:center">${p.devis_sent === 'oui' ? '<span style="color:#4CAF50;font-size:1.1rem">✅</span>' : '<span style="color:var(--text3)">—</span>'}</td>
      <td style="text-align:center">${p.email_sent === 'oui' ? '<span style="color:#4CAF50;font-size:1.1rem">✅</span>' : '<span style="color:var(--text3)">—</span>'}</td>
      <td style="${isLate ? 'color:#f44336;font-weight:700' : ''}">${relanceStr}${isLate ? ' ⚠️' : ''}</td>
      <td style="font-weight:600;color:var(--gold)">${p.estimated_amount ? parseFloat(p.estimated_amount).toLocaleString('fr-FR') + ' €' : '—'}</td>
      <td><span style="color:${tempColor};font-weight:600">${TEMP_LABELS[p.temperature] || '—'}</span></td>
      <td>
        <select onchange="updateProspectStatus('${p.id}', this)" style="background:${statusColor}22;color:${statusColor};border:1px solid ${statusColor}55;border-radius:12px;padding:3px 8px;font-size:.75rem;font-weight:600;cursor:pointer;outline:none">
          ${Object.keys(PROSPECT_STATUS_COLORS).map(s => `<option value="${s}" ${p.status===s?'selected':''}>${s}</option>`).join('')}
        </select>
      </td>
      <td style="font-size:.8rem;color:var(--text2);max-width:200px;white-space:pre-wrap">${p.notes || '—'}</td>
      <td>
        <button onclick="editProspect('${p.id}')" style="background:none;border:none;cursor:pointer;font-size:1rem;padding:2px 6px" title="Modifier">✏️</button>
        <button onclick="deleteProspect('${p.id}')" style="background:none;border:none;cursor:pointer;font-size:1rem;padding:2px 6px" title="Supprimer">🗑</button>
      </td>
    </tr>`;
  }).join('');
}

async function saveNewProspect(e) {
  e.preventDefault();
  const form = e.target;
  const data = {
    name: form.querySelector('[name=name]').value,
    contact_name: form.querySelector('[name=contact_name]').value,
    email: form.querySelector('[name=email]').value,
    phone: form.querySelector('[name=phone]').value,
    devis_sent: form.querySelector('[name=devis_sent]').value,
    email_sent: form.querySelector('[name=email_sent]').value,
    followup_date: form.querySelector('[name=followup_date]').value || null,
    estimated_amount: parseFloat(form.querySelector('[name=estimated_amount]').value) || null,
    temperature: form.querySelector('[name=temperature]').value,
    status: form.querySelector('[name=status]').value,
    notes: form.querySelector('[name=notes]').value,
  };
  const { error } = await sb.from('prospects').insert([data]);
  if (error) { showToast('Erreur : ' + error.message); return; }
  showToast('Prospect ajouté ✓');
  closeModal('newProspect');
  form.reset();
  await loadAndRenderProspects();
}

async function updateProspectStatus(id, selectEl) {
  const newStatus = selectEl.value;
  const prev = selectEl.querySelector('option[selected]')?.value || selectEl.dataset.prev;
  if (newStatus === 'Gagné' || newStatus === 'Perdu') {
    const msg = newStatus === 'Gagné'
      ? '🎉 Êtes-vous sûr que ce prospect a été gagné ?'
      : '❌ Êtes-vous sûr que ce prospect est perdu ?';
    if (!confirm(msg)) {
      selectEl.value = prev || 'À contacter';
      return;
    }
  }
  const { error } = await sb.from('prospects').update({ status: newStatus }).eq('id', id);
  if (error) { showToast('Erreur : ' + error.message); selectEl.value = prev || 'À contacter'; return; }
  showToast('Statut mis à jour ✓');
  await loadAndRenderProspects();
  await renderDashboardProspectsRelance();
}

async function deleteProspect(id) {
  if (!confirm('Supprimer ce prospect ?')) return;
  await sb.from('prospects').delete().eq('id', id);
  await loadAndRenderProspects();
}

async function editProspect(id) {
  const { data: p } = await sb.from('prospects').select('*').eq('id', id).single();
  if (!p) return;
  // Réutilise le modal newProspect en mode édition
  const form = document.getElementById('form-newProspect');
  form.querySelector('[name=name]').value = p.name || '';
  form.querySelector('[name=contact_name]').value = p.contact_name || '';
  form.querySelector('[name=email]').value = p.email || '';
  form.querySelector('[name=phone]').value = p.phone || '';
  form.querySelector('[name=devis_sent]').value = p.devis_sent || 'non';
  form.querySelector('[name=email_sent]').value = p.email_sent || 'non';
  form.querySelector('[name=followup_date]').value = p.followup_date || '';
  form.querySelector('[name=estimated_amount]').value = p.estimated_amount || '';
  form.querySelector('[name=temperature]').value = p.temperature || 'froid';
  form.querySelector('[name=status]').value = p.status || 'À contacter';
  form.querySelector('[name=notes]').value = p.notes || '';
  form.dataset.editId = id;
  document.querySelector('#modal-newProspect .modal-header h3').textContent = 'Modifier le prospect';
  openModal('newProspect');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = {
      name: form.querySelector('[name=name]').value,
      contact_name: form.querySelector('[name=contact_name]').value,
      email: form.querySelector('[name=email]').value,
      phone: form.querySelector('[name=phone]').value,
      devis_sent: form.querySelector('[name=devis_sent]').value,
      email_sent: form.querySelector('[name=email_sent]').value,
      followup_date: form.querySelector('[name=followup_date]').value || null,
      estimated_amount: parseFloat(form.querySelector('[name=estimated_amount]').value) || null,
      temperature: form.querySelector('[name=temperature]').value,
      status: form.querySelector('[name=status]').value,
      notes: form.querySelector('[name=notes]').value,
    };
    const { error } = await sb.from('prospects').update(data).eq('id', id);
    if (error) { showToast('Erreur : ' + error.message); return; }
    showToast('Prospect modifié ✓');
    closeModal('newProspect');
    form.onsubmit = saveNewProspect;
    form.dataset.editId = '';
    document.querySelector('#modal-newProspect .modal-header h3').textContent = 'Nouveau prospect';
    await loadAndRenderProspects();
  };
}

function switchCrmTab(btn, tabId) {
  document.getElementById('crm-clients').style.display = tabId === 'crm-clients' ? '' : 'none';
  document.getElementById('crm-prospects').style.display = tabId === 'crm-prospects' ? '' : 'none';
  document.getElementById('crm-btn-new-client').style.display = tabId === 'crm-clients' ? '' : 'none';
  document.getElementById('crm-btn-new-prospect').style.display = tabId === 'crm-prospects' ? '' : 'none';
  document.querySelectorAll('#page-crm .tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  if (tabId === 'crm-prospects') loadAndRenderProspects();
}

// Render mail templates
function renderMailTemplates(templates) {
  const container = document.querySelector('#page-mails .mails-grid');
  if (!container) return;
  container.innerHTML = templates.map(t => `
    <div class="mail-card">
      <div class="mail-card-header">
        <span class="mail-tag">${t.category || 'Général'}</span>
        <h3>${t.title}</h3>
      </div>
      <div class="mail-preview">${t.content}</div>
      <button class="btn-copy" onclick="copyMail(this)">📋 COPIER LE TEXTE</button>
    </div>`).join('');
}

// Render quick links
function renderQuickLinks(links) {
  const container = document.querySelector('#page-links .links-grid');
  if (!container) return;
  const groups = {};
  links.forEach(l => {
    if (!groups[l.category]) groups[l.category] = [];
    groups[l.category].push(l);
  });
  container.innerHTML = Object.entries(groups).map(([cat, items]) => `
    <div class="links-group">
      <h3 class="links-group-title">${cat}</h3>
      <div class="links-list">
        ${items.map(l => `
          <a href="${l.url}" target="_blank" class="link-item">
            <span class="link-emoji">${l.emoji || '🔗'}</span>
            <span class="link-name">${l.name}</span>
          </a>`).join('')}
      </div>
    </div>`).join('');
}

// =============================================
// DELETE HELPERS
// =============================================
const TASK_COLORS = [
  { label: 'Aucune', value: null },
  { label: 'Rouge',   value: '#e74c3c' },
  { label: 'Orange',  value: '#e67e22' },
  { label: 'Jaune',   value: '#f1c40f' },
  { label: 'Vert',    value: '#2ecc71' },
  { label: 'Bleu',    value: '#3498db' },
  { label: 'Violet',  value: '#9b59b6' },
  { label: 'Rose',    value: '#FF6B9D' },
  { label: 'Cyan',    value: '#1abc9c' },
];

function openTaskColorPicker(btn, taskId) {
  // Fermer tout picker existant
  document.querySelectorAll('.task-color-picker').forEach(p => p.remove());

  const picker = document.createElement('div');
  picker.className = 'task-color-picker';
  picker.style.cssText = 'position:absolute;z-index:999;background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:8px;display:flex;gap:6px;flex-wrap:wrap;width:152px;box-shadow:0 4px 16px rgba(0,0,0,.4)';

  TASK_COLORS.forEach(c => {
    const swatch = document.createElement('button');
    swatch.title = c.label;
    swatch.style.cssText = `width:24px;height:24px;border-radius:6px;border:2px solid var(--border);cursor:pointer;background:${c.value || 'var(--bg3)'};padding:0;flex-shrink:0`;
    if (!c.value) swatch.textContent = '✕';
    swatch.onclick = async (e) => {
      e.stopPropagation();
      picker.remove();
      // Mettre à jour visuellement
      const card = btn.closest('.ptask-card');
      if (card) {
        card.style.borderLeft = c.value ? `3px solid ${c.value}` : '';
        btn.style.background = c.value || 'var(--bg3)';
      }
      await sb.from('tasks').update({ color: c.value }).eq('id', taskId);
    };
    picker.appendChild(swatch);
  });

  // Positionner sous le bouton
  document.body.appendChild(picker);
  const rect = btn.getBoundingClientRect();
  picker.style.top = (rect.bottom + window.scrollY + 4) + 'px';
  picker.style.left = Math.max(4, rect.right - picker.offsetWidth + window.scrollX) + 'px';

  // Fermer au clic extérieur
  setTimeout(() => document.addEventListener('click', function h() {
    picker.remove(); document.removeEventListener('click', h);
  }), 10);
}

async function deleteTaskById(id) {
  if (!confirm('Supprimer cette tâche ?')) return;
  await deleteTask(id);
  await loadAndRenderTasks();
  showToast('Tâche supprimée');
}

async function deleteClientById(id) {
  if (!confirm('Supprimer ce client ?')) return;
  const { error } = await sb.from('clients').delete().eq('id', id);
  if (!error) { await loadAndRenderClients(); showToast('Client supprimé'); }
}

async function deleteMileageById(id) {
  if (!confirm('Supprimer cette entrée ?')) return;
  const { error } = await sb.from('mileage').delete().eq('id', id);
  if (!error) { await loadAndRenderMileage(); showToast('Entrée supprimée'); }
}

async function deleteFinanceById(id) {
  if (!confirm('Supprimer cette entrée ?')) return;
  const { error } = await sb.from('finances').delete().eq('id', id);
  if (!error) { await loadAndRenderFinances(); showToast('Entrée supprimée'); }
}

// =============================================
// LOAD & RENDER (combinés)
// =============================================
async function loadAndRenderEvents() {
  const events = await fetchEvents();
  renderEventsTable(events);
  updateDashboardEvents(events);
  window.calendarEvents = events;
  if (document.getElementById('page-events')?.classList.contains('active')) renderCalendar();
  if (typeof renderMiniCalendar === 'function') renderMiniCalendar();
}

async function loadAndRenderTasks() {
  const tasks = await fetchTasks();
  window._allTasks = tasks;
  renderKanban(tasks);
  updateDashboardTasks(tasks);
}

async function loadAndRenderClients() {
  const clients = await fetchClients();
  // Dernier contact de chaque fiche : dernière facture (last_contact, rempli depuis Qonto)
  // ou dernière demande de devis (devis_requests) — la plus récente des deux gagne.
  try {
    const { data: dr } = await sb.from('devis_requests').select('client,created_at');
    const normC = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    for (const c of clients) {
      const nc = normC(c.company);
      let dernierDevis = '';
      for (const d of (dr || [])) {
        const nd = normC(d.client);
        if (nc && nd && (nd.includes(nc) || nc.includes(nd)) && d.created_at > dernierDevis) dernierDevis = d.created_at;
      }
      const facture = c.last_contact || '';
      if (dernierDevis.slice(0, 10) > facture) { c._dContact = dernierDevis.slice(0, 10); c._dType = 'devis'; }
      else if (facture) { c._dContact = facture; c._dType = 'facture'; }
      else { c._dContact = ''; c._dType = ''; }
    }
  } catch (e) { clients.forEach(c => { c._dContact = c.last_contact || ''; c._dType = c.last_contact ? 'facture' : ''; }); }
  renderClientsTable(clients);
}

/** La cellule « Dernier contact » : date + ancienneté colorée (vert ≤ 3 mois, orange ≤ 6, rouge au-delà = à relancer) */
function celluleDernierContact(c) {
  if (!c._dContact) return '<td style="color:var(--text2)">—</td>';
  const d = new Date(c._dContact);
  const jours = Math.floor((new Date() - d) / 86400000);
  let couleur = '#4CAF50', label = 'récent';
  if (jours > 180) { couleur = '#f44336'; label = 'à relancer'; }
  else if (jours > 90) { couleur = '#FF9800'; label = '+ de 3 mois'; }
  const anciennete = jours < 31 ? jours + ' j' : Math.round(jours / 30.4) + ' mois';
  return `<td><div>${d.toLocaleDateString('fr-FR')} <span style="font-size:.7rem;color:var(--text2)">(${c._dType})</span></div>
    <div style="font-size:.72rem;color:${couleur};font-weight:600">${label} · il y a ${anciennete}</div></td>`;
}

async function loadAndRenderMileage() {
  const entries = await fetchMileage();
  renderMileage(entries);
}

async function loadAndRenderFinances() {
  const entries = await fetchFinances();
  renderFinances(entries);
  // La carte « CA facturé 2026 » du dashboard est alimentée par le réel Qonto
  // (renderDashboardCA dans app.js) — ne plus l'écraser avec l'ancienne table manuelle.
}

function updateDashboardEvents(events) {
  const upcomingEl = document.getElementById('dash-events-list');
  if (!upcomingEl) return;
  const upcoming = events.filter(e => e.event_date >= new Date().toISOString().slice(0,10)).slice(0,4);
  const monthNames = ['JAN','FÉV','MAR','AVR','MAI','JUN','JUL','AOÛ','SEP','OCT','NOV','DÉC'];
  upcomingEl.innerHTML = upcoming.map(ev => {
    const d = new Date(ev.event_date + 'T00:00:00');
    const day = String(d.getDate()).padStart(2,'0');
    const mon = monthNames[d.getMonth()];
    const statusClass = {'Confirmé':'badge-gold','En préparation':'badge-warning','Terminé':'badge-info','Annulé':'badge-danger','Supprimé':'badge-danger'}[ev.status] || 'badge-warning';
    return `<div class="event-item">
      <div class="event-date-badge"><span class="event-day">${day}</span><span class="event-month">${mon}</span></div>
      <div class="event-details"><strong>${ev.name}</strong><span>${ev.location || ''} ${ev.client ? '• ' + ev.client : ''}</span></div>
      <span class="badge ${statusClass}">${ev.status}</span>
    </div>`;
  }).join('') || '<p style="color:var(--text2);padding:1rem;text-align:center">Aucun événement à venir</p>';

  // « À venir » = date pas encore passée ET statut actif — un événement passé non pointé
  // « Terminé » ne compte plus comme à venir (demande Romain 16/08)
  const aujourdHui = new Date().toISOString().slice(0, 10);
  const countEl = document.getElementById('stat-events-count');
  if (countEl) countEl.textContent = events.filter(e => e.event_date >= aujourdHui
    && e.status !== 'Terminé' && e.status !== 'Annulé' && e.status !== 'Supprimé').length;
}

function updateDashboardTasks(tasks) {
  const pending = tasks.filter(t => t.status !== 'done');
  const el = document.getElementById('stat-tasks-count');
  if (el) el.textContent = pending.length;

  const list = document.getElementById('dash-tasks-list');
  if (!list) return;
  if (!tasks.length) {
    list.innerHTML = '<p style="color:var(--text2);text-align:center;padding:1rem">Aucune tâche — cliquez sur "+ Nouvelle tâche"</p>';
    return;
  }
  const sorted = [...tasks].sort((a,b) => {
    const p = {Urgent:0,Normal:1,Bas:2};
    return (p[a.priority]||1) - (p[b.priority]||1);
  }).slice(0, 6);
  list.innerHTML = sorted.map(t => {
    const prioColor = {Urgent:'red',Normal:'orange',Bas:'yellow'}[t.priority] || 'orange';
    const isDone = t.status === 'done';
    return `<div class="task-item" style="${isDone ? 'opacity:.5' : ''}">
      <div class="task-check ${t.priority === 'Urgent' ? 'urgent' : ''}"
           onclick="toggleTaskDone('${t.id}','${t.status}')"
           style="cursor:pointer;width:18px;height:18px;border-radius:50%;border:2px solid var(--${isDone ? 'success' : 'border'});background:${isDone ? 'var(--success)' : 'transparent'};display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:10px">
        ${isDone ? '✓' : ''}
      </div>
      <div class="task-info">
        <strong style="${isDone ? 'text-decoration:line-through' : ''}">${t.title}</strong>
        <span style="display:flex;align-items:center;gap:5px">${miniAvatar(t.assignee_name, 18)} <b style="color:${personColors[t.assignee_name]||'var(--text2)'}">${t.assignee_name||'—'}</b> • <select onchange="changeTaskStatus('${t.id}',this.value)" style="background:transparent;border:none;color:var(--text2);font-size:.8rem;cursor:pointer">
          <option value="todo" ${t.status==='todo'?'selected':''}>À faire</option>
          <option value="inprogress" ${t.status==='inprogress'?'selected':''}>En cours</option>
          <option value="waiting" ${t.status==='waiting'?'selected':''}>En attente</option>
          <option value="done" ${t.status==='done'?'selected':''}>Terminé</option>
        </select></span>
      </div>
      <span class="priority-dot ${prioColor}"></span>
    </div>`;
  }).join('');
}

async function toggleTaskDone(id, currentStatus) {
  const newStatus = currentStatus === 'done' ? 'todo' : 'done';
  await updateTaskStatus(id, newStatus);
  await loadAndRenderTasks();
}

async function changeTaskStatus(id, newStatus) {
  await updateTaskStatus(id, newStatus);
  await loadAndRenderTasks();
  showToast('Statut mis à jour');
}

// =============================================
// MODAL FORMS — SAVE TO SUPABASE
// =============================================
function fv(form, name) { const v = form.querySelector(`[name=${name}]`)?.value?.trim(); return v || null; }

async function saveNewEvent() {
  const form = document.getElementById('form-newEvent');
  if (!form) return;
  const data = {
    name:          fv(form,'name'),
    client:        fv(form,'client'),
    event_date:    fv(form,'event_date'),
    end_date:      fv(form,'end_date'),
    start_time:    fv(form,'start_time'),
    end_time:      fv(form,'end_time'),
    location:      fv(form,'location'),
    contact_name:  fv(form,'contact_name'),
    contact_phone: fv(form,'contact_phone'),
    participants:  parseInt(form.querySelector('[name=participants]')?.value) || null,
    budget:        parseFloat(form.querySelector('[name=budget]')?.value) || null,
    status:        fv(form,'status') || 'En préparation',
    notes:         fv(form,'notes'),
  };
  if (!data.name) { showToast('Le nom de l\'événement est obligatoire'); return; }
  try {
    await createEvent(data);
    closeModal('newEvent');
    await loadAndRenderEvents();
    showToast('Événement créé !');
    form.reset();
  } catch(e) { showToast('Erreur : ' + e.message); }
}

function toggleAllTaskAssignees(btn) {
  const container = btn.closest('.form-group').querySelector('[id$="-task-assignees"], #new-task-assignees, #edit-task-assignees');
  const checkboxes = container ? container.querySelectorAll('[name=assignees]') : btn.closest('.form-group').querySelectorAll('[name=assignees]');
  const allChecked = [...checkboxes].every(c => c.checked);
  checkboxes.forEach(c => c.checked = !allChecked);
}

async function saveNewTask() {
  const form = document.getElementById('form-newTask');
  if (!form) return;
  const title = form.querySelector('[name=title]')?.value;
  if (!title) { showToast('Titre obligatoire'); return; }
  const assignees = [...form.querySelectorAll('[name=assignees]:checked')].map(c => c.value);
  if (!assignees.length) { showToast('⚠️ Vous n\'avez attribué cette tâche à personne. Veuillez sélectionner au moins un responsable.'); return; }
  const base = {
    title,
    description: form.querySelector('[name=description]')?.value || null,
    due_date: form.querySelector('[name=due_date]')?.value || null,
    priority: form.querySelector('[name=priority]')?.value || 'Normal',
    status: 'todo'
  };
  const photoFile = form.querySelector('[name=photo]')?.files[0];
  try {
    for (const name of assignees) {
      const { data: created, error } = await sb.from('tasks').insert({ ...base, assignee_name: name }).select().single();
      if (error) throw error;
      if (photoFile && created) {
        try {
          const photoUrl = await uploadTaskPhoto(photoFile, created.id);
          await sb.from('tasks').update({ photo_url: photoUrl }).eq('id', created.id);
        } catch(e) {}
      }
    }
    // Si case "Devis à établir" cochée → créer une demande de devis pour chaque responsable
    const isDevis = form.querySelector('[name=is_devis]')?.checked;
    if (isDevis) {
      for (const name of assignees) {
        await sb.from('devis_requests').insert([{
          client: title,
          notes: form.querySelector('[name=description]')?.value || null,
          priority: form.querySelector('[name=priority]')?.value || 'Normal',
          status: 'À traiter',
          assigned_to: name,
          event_date: form.querySelector('[name=due_date]')?.value || null,
        }]);
      }
    }
    closeModal('newTask');
    form.reset();
    form.querySelectorAll('[name=assignees]').forEach(c => c.checked = false);
    clearNewTaskPhoto();
    await loadAndRenderTasks();
    loadTasksBadge();
    const suffix = isDevis ? ' + devis ajouté ✓' : ' ✓';
    showToast(assignees.length > 1 ? `Tâche créée pour ${assignees.length} personnes${suffix}` : `Tâche créée${suffix}`);
  } catch(e) { showToast('Erreur : ' + e.message); }
}

async function saveNewSupplier() {
  const form = document.getElementById('form-newSupplier');
  if (!form) return;
  const data = {
    name: form.querySelector('[name=name]')?.value,
    category: form.querySelector('[name=category]')?.value,
    phone: form.querySelector('[name=phone]')?.value,
    email: form.querySelector('[name=email]')?.value,
    rating: parseInt(form.querySelector('[name=rating]')?.value) || 4,
    notes: form.querySelector('[name=notes]')?.value,
    price: form.querySelector('[name=price]')?.value || null,
  };
  if (!data.name) { showToast('Nom obligatoire'); return; }
  try {
    await createSupplier(data);
    closeModal('newSupplier');
    allSuppliers = await fetchSuppliers();
    renderSuppliers(allSuppliers);
    showToast('Fournisseur ajouté !');
    form.reset();
  } catch(e) { showToast('Erreur : ' + e.message); }
}

async function saveNewClient() {
  const form = document.getElementById('form-newClient');
  if (!form) return;
  const data = {
    company: form.querySelector('[name=company]')?.value,
    contact_name: form.querySelector('[name=contact_name]')?.value,
    phone: form.querySelector('[name=phone]')?.value,
    email: form.querySelector('[name=email]')?.value,
    revenue: parseFloat(form.querySelector('[name=revenue]')?.value) || 0,
    potential: form.querySelector('[name=potential]')?.value || 'Moyen',
    status: form.querySelector('[name=status]')?.value || 'Prospect',
    notes: form.querySelector('[name=notes]')?.value
  };
  if (!data.company) { showToast('Nom de société obligatoire'); return; }
  try {
    await createClient_(data);
    closeModal('newClient');
    await loadAndRenderClients();
    showToast('Client ajouté !');
    form.reset();
  } catch(e) { showToast('Erreur : ' + e.message); }
}

async function showMonthDetail(year, month) {
  const MNAMES = ['','Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const titleEl = document.getElementById('monthDetail-title');
  const tbody = document.getElementById('monthDetail-tbody');
  const totalEl = document.getElementById('monthDetail-total');
  if (titleEl) titleEl.textContent = `${MNAMES[month]} ${year} — Détail des factures`;
  if (tbody) tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text2)">Chargement…</td></tr>';
  openModal('monthDetail');

  const start = `${year}-${String(month).padStart(2,'0')}-01`;
  const end = new Date(year, month, 0).toISOString().split('T')[0];
  const { data, error } = await sb.from('finances').select('*').gte('invoice_date', start).lte('invoice_date', end).order('invoice_date');

  if (error || !data?.length) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text2);padding:2.5rem">
      Aucune facture enregistrée pour ce mois.<br>
      <span style="font-size:.82rem;margin-top:6px;display:block">Ajoutez des factures via l'onglet <strong>Factures</strong>.</span>
    </td></tr>`;
    if (totalEl) totalEl.innerHTML = '';
    return;
  }

  const statusColors = { 'Payée':'#4CAF50','Payé':'#4CAF50','Non payé':'#f44336','En attente':'#F5C518','En retard':'#f44336' };
  let totalCA = 0, totalBenef = 0;
  tbody.innerHTML = data.map(f => {
    const amt = parseFloat(f.amount) || 0;
    const ben = parseFloat(f.benef) || 0;
    totalCA += amt; totalBenef += ben;
    const marge = amt > 0 && ben > 0 ? Math.round((ben / amt) * 100) : null;
    const margeClass = marge >= 50 ? '#4CAF50' : marge >= 30 ? '#F5C518' : '#f44336';
    const date = f.invoice_date ? new Date(f.invoice_date+'T00:00:00').toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'}) : '—';
    const color = statusColors[f.status] || 'var(--text2)';
    return `<tr style="cursor:pointer" onclick="openEditFinanceRow(${JSON.stringify(f).replace(/'/g,'&#39;')})" title="Cliquer pour modifier">
      <td style="color:var(--text2);font-size:.85rem">${date}</td>
      <td>${f.notes || '—'}</td>
      <td><strong>${f.client || '—'}</strong></td>
      <td style="font-weight:700;color:var(--gold)">${amt > 0 ? amt.toLocaleString('fr-FR',{minimumFractionDigits:2}) + ' €' : '—'}</td>
      <td style="font-weight:700;color:#4CAF50">${ben > 0 ? ben.toLocaleString('fr-FR',{minimumFractionDigits:2}) + ' €' : '—'}</td>
      <td style="color:${marge !== null ? margeClass : 'var(--text2)'};font-weight:600">${marge !== null ? marge + '%' : '—'}</td>
      <td><span style="color:${color};font-size:.82rem">${f.status || '—'}</span></td>
    </tr>`;
  }).join('');

  const totalMarge = totalCA > 0 && totalBenef > 0 ? Math.round((totalBenef/totalCA)*100) : null;
  if (totalEl) totalEl.innerHTML = `
    <span style="margin-right:24px">CA : <strong style="color:var(--gold)">${totalCA.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</strong></span>
    <span style="margin-right:24px">Bénéfice : <strong style="color:#4CAF50">${totalBenef > 0 ? totalBenef.toLocaleString('fr-FR',{minimumFractionDigits:2}) + ' €' : '—'}</strong></span>
    ${totalMarge !== null ? `<span>Marge : <strong style="color:#4CAF50">${totalMarge}%</strong></span>` : ''}
    <span style="color:var(--text2);font-size:.82rem;margin-left:16px">(${data.length} facture${data.length>1?'s':''})</span>`;
}

let _editFinanceRowMonth = null;

function openEditFinanceRow(f) {
  const form = document.getElementById('form-editFinanceRow');
  if (!form) return;
  form.querySelector('[name=id]').value = f.id;
  form.querySelector('[name=notes]').value = f.notes || '';
  form.querySelector('[name=client]').value = f.client || '';
  form.querySelector('[name=amount]').value = f.amount || '';
  form.querySelector('[name=benef]').value = f.benef || '';
  form.querySelector('[name=invoice_date]').value = f.invoice_date || '';
  form.querySelector('[name=status]').value = f.status || 'En attente';
  // Store month context to refresh after save
  if (f.invoice_date) {
    const d = new Date(f.invoice_date);
    _editFinanceRowMonth = { year: d.getFullYear(), month: d.getMonth() + 1 };
  }
  calcEditMarge();
  openModal('editFinanceRow');
}

function calcEditMarge() {
  const form = document.getElementById('form-editFinanceRow');
  if (!form) return;
  const amt = parseFloat(form.querySelector('[name=amount]')?.value) || 0;
  const ben = parseFloat(form.querySelector('[name=benef]')?.value) || 0;
  const el = document.getElementById('editFinanceRow-marge');
  if (!el) return;
  if (amt > 0 && ben > 0) {
    const pct = Math.round((ben / amt) * 100);
    const color = pct >= 50 ? '#4CAF50' : pct >= 30 ? '#F5C518' : '#f44336';
    el.style.color = color;
    el.textContent = pct + '%';
  } else {
    el.style.color = 'var(--text2)';
    el.textContent = '—';
  }
}

async function saveFinanceRow() {
  const form = document.getElementById('form-editFinanceRow');
  if (!form) return;
  const id = form.querySelector('[name=id]').value;
  const data = {
    notes: form.querySelector('[name=notes]').value || null,
    client: form.querySelector('[name=client]').value,
    amount: parseFloat(form.querySelector('[name=amount]').value) || null,
    benef: parseFloat(form.querySelector('[name=benef]').value) || null,
    invoice_date: form.querySelector('[name=invoice_date]').value || null,
    status: form.querySelector('[name=status]').value,
  };
  const { error } = await sb.from('finances').update(data).eq('id', id);
  if (error) { showToast('Erreur : ' + error.message); return; }
  showToast('Facture mise à jour ✓');
  closeModal('editFinanceRow');
  if (_editFinanceRowMonth) showMonthDetail(_editFinanceRowMonth.year, _editFinanceRowMonth.month);
}

async function deleteFinanceRow() {
  const form = document.getElementById('form-editFinanceRow');
  if (!form) return;
  const id = form.querySelector('[name=id]').value;
  if (!confirm('Supprimer cette facture ?')) return;
  const { error } = await sb.from('finances').delete().eq('id', id);
  if (error) { showToast('Erreur : ' + error.message); return; }
  showToast('Facture supprimée');
  closeModal('editFinanceRow');
  if (_editFinanceRowMonth) showMonthDetail(_editFinanceRowMonth.year, _editFinanceRowMonth.month);
}

async function autoCalcDistance() {
  const form = document.getElementById('form-newMileage');
  if (!form) return;
  const departure = form.querySelector('[name=departure]')?.value?.trim();
  const destination = form.querySelector('[name=destination]')?.value?.trim();
  if (!departure || !destination) return;

  const totalEl = document.getElementById('mileage-calc-total');
  if (totalEl) totalEl.textContent = '⏳ Calcul…';

  try {
    const geocode = async (place) => {
      const q = encodeURIComponent(place + ', Réunion');
      const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${q}&format=json&limit=1`, {
        headers: { 'Accept-Language': 'fr' }
      });
      const data = await res.json();
      if (!data.length) throw new Error(`Lieu introuvable : ${place}`);
      return { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) };
    };

    const [dep, dest] = await Promise.all([geocode(departure), geocode(destination)]);
    const osrmRes = await fetch(`https://router.project-osrm.org/route/v1/driving/${dep.lon},${dep.lat};${dest.lon},${dest.lat}?overview=false`);
    const osrmData = await osrmRes.json();
    if (osrmData.code !== 'Ok') throw new Error('Itinéraire introuvable');

    const km = Math.round(osrmData.routes[0].distance / 100) / 10;
    const kmInput = form.querySelector('[name=km]');
    if (kmInput) { kmInput.value = km; }
    calcMileageAmount();
  } catch(e) {
    if (totalEl) totalEl.textContent = '— €';
    showToast('📍 Distance non trouvée, saisis les km manuellement.');
  }
}

// Barème kilométrique par collaborateur (Flora : voiture 4 CV, trajets courts ; Gloria : 0,374 €/km)
const MILEAGE_RATES = { 'Flora Boyer': 0.606, 'Gloria': 0.374 };
const MILEAGE_RATE_DEFAULT = 0.47;
function mileageRateFor(name) { return MILEAGE_RATES[name] || MILEAGE_RATE_DEFAULT; }

function applyMileageRate() {
  const form = document.getElementById('form-newMileage');
  if (!form) return;
  const name = form.querySelector('[name=user_name]')?.value;
  const rateInput = form.querySelector('[name=rate]');
  if (rateInput) rateInput.value = mileageRateFor(name);
  calcMileageAmount();
}

function calcMileageAmount() {
  const form = document.getElementById('form-newMileage');
  if (!form) return;
  const isUtility = form.querySelector('[name=is_utility]')?.checked;
  const km = parseFloat(form.querySelector('[name=km]')?.value) || 0;
  const rate = parseFloat(form.querySelector('[name=rate]')?.value) || mileageRateFor(form.querySelector('[name=user_name]')?.value);
  const roundtrip = form.querySelector('[name=roundtrip]')?.checked ? 2 : 1;
  const total = isUtility ? 0 : km * roundtrip * rate;
  const totalEl = document.getElementById('mileage-calc-total');
  if (totalEl) {
    totalEl.textContent = isUtility ? '0.00 € (utilitaire)' : km > 0 ? `${total.toFixed(2)} €` : '— €';
    totalEl.style.color = isUtility ? '#27ae60' : 'var(--gold)';
  }
}

async function saveNewMileage() {
  const form = document.getElementById('form-newMileage');
  if (!form) return;
  const kmOne = parseFloat(form.querySelector('[name=km]')?.value) || 0;
  const roundtrip = form.querySelector('[name=roundtrip]')?.checked ? 2 : 1;
  const km = kmOne * roundtrip;
  const rate = parseFloat(form.querySelector('[name=rate]')?.value) || mileageRateFor(form.querySelector('[name=user_name]')?.value);
  const isUtility = form.querySelector('[name=is_utility]')?.checked || false;
  const data = {
    trip_date: form.querySelector('[name=trip_date]')?.value,
    user_name: form.querySelector('[name=user_name]')?.value,
    departure: form.querySelector('[name=departure]')?.value,
    destination: form.querySelector('[name=destination]')?.value,
    client: form.querySelector('[name=client]')?.value || null,
    is_utility: isUtility,
    km,
    rate,
    amount: isUtility ? 0 : Math.round(km * rate * 100) / 100,
    motif: form.querySelector('[name=motif]')?.value
  };
  if (!data.trip_date || !data.km) { showToast('Date et km obligatoires'); return; }
  try {
    const editId = form.dataset?.editId;
    if (editId) {
      const { error } = await sb.from('mileage').update(data).eq('id', editId);
      if (error) throw error;
      const idx = _allMileageTrips.findIndex(t => String(t.id) === String(editId));
      if (idx !== -1) _allMileageTrips[idx] = { ..._allMileageTrips[idx], ...data };
      form.dataset.editId = '';
      closeModal('newMileage');
      renderMileageCalendar();
      loadAndRenderMileage();
      showToast('Trajet modifié !');
    } else {
      const created = await createMileage(data);
      if (created) _allMileageTrips.push(created);
      closeModal('newMileage');
      renderMileageCalendar();
      loadAndRenderMileage();
      showToast('Frais enregistrés !');
    }
    form.reset();
  } catch(e) { showToast('Erreur : ' + e.message); }
}

async function saveNewInventory() {
  const form = document.getElementById('form-newInventory');
  if (!form) return;
  const data = {
    name: form.querySelector('[name=name]')?.value,
    quantity: parseInt(form.querySelector('[name=quantity]')?.value) || 1,
    emoji: form.querySelector('[name=emoji]')?.value || '📦',
    condition: form.querySelector('[name=condition]')?.value || 'Bon état',
    location: form.querySelector('[name=location]')?.value,
    price_per_day: parseFloat(form.querySelector('[name=price_per_day]')?.value) || null,
    purchase_price: parseFloat(form.querySelector('[name=purchase_price]')?.value) || null,
    notes: form.querySelector('[name=notes]')?.value
  };
  if (!data.name) { showToast('Nom obligatoire'); return; }
  try {
    await createInventoryItem(data);
    closeModal('newInventory');
    const items = await fetchInventory();
    renderInventory(items);
    showToast('Matériel ajouté !');
    form.reset();
  } catch(e) { showToast('Erreur : ' + e.message); }
}

async function saveNewKnowledge() {
  const form = document.getElementById('form-newKnowledge');
  if (!form) return;
  const data = {
    title: form.querySelector('[name=title]')?.value,
    category: form.querySelector('[name=category]')?.value,
    type: form.querySelector('[name=type]')?.value || 'document',
    content: form.querySelector('[name=content]')?.value,
    author_name: currentProfile?.name || 'Équipe Pull Up'
  };
  if (!data.title) { showToast('Titre obligatoire'); return; }
  try {
    await sb.from('knowledge').insert([data]);
    closeModal('newKnowledge');
    await loadAndRenderKnowledge();
    showToast('Document créé !');
    form.reset();
  } catch(e) { showToast('Erreur : ' + e.message); }
}

// loadAndRenderKnowledge et renderKnowledgeDocs → voir section KNOWLEDGE BASE FILTER plus bas

async function viewKnowledgeDoc(id) {
  const { data } = await sb.from('knowledge').select('*').eq('id', id).single();
  if (!data) return;
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:9000;display:flex;align-items:center;justify-content:center;padding:2rem';
  overlay.innerHTML = `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:16px;padding:2rem;max-width:700px;width:100%;max-height:80vh;overflow-y:auto">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.5rem">
      <h2 style="color:var(--gold)">${data.title}</h2>
      <button onclick="this.closest('[style*=fixed]').remove()" style="background:none;border:none;color:var(--text2);font-size:1.5rem;cursor:pointer">✕</button>
    </div>
    <div style="color:var(--text2);font-size:.85rem;margin-bottom:1rem">${data.category || ''} • ${data.author_name || ''}</div>
    <pre style="white-space:pre-wrap;font-family:inherit;color:var(--text);line-height:1.6">${data.content || ''}</pre>
  </div>`;
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
}

async function deleteKnowledgeDoc(id) {
  if (!confirm('Supprimer ce document ?')) return;
  await sb.from('knowledge').delete().eq('id', id);
  await loadAndRenderKnowledge();
  showToast('Document supprimé');
}

async function saveNewFinanceEntry() {
  const form = document.getElementById('form-newFinance');
  if (!form) return;
  const data = {
    type: form.querySelector('[name=type]')?.value || 'facture',
    client: form.querySelector('[name=client]')?.value,
    amount: parseFloat(form.querySelector('[name=amount]')?.value) || null,
    invoice_date: form.querySelector('[name=invoice_date]')?.value || new Date().toISOString().slice(0,10),
    status: form.querySelector('[name=status]')?.value || 'En attente',
    notes: form.querySelector('[name=notes]')?.value
  };
  if (!data.client) { showToast('Client obligatoire'); return; }
  try {
    await createFinance(data);
    closeModal('newFinance');
    await loadAndRenderFinances();
    showToast('Entrée financière ajoutée !');
    form.reset();
  } catch(e) { showToast('Erreur : ' + e.message); }
}

// openEventDetailById et switchChannel → voir sections EDIT EVENT et MESSAGES plus bas
let activeChannel = 'general';
let messageSubscription = null;

async function sendChatMessage() {
  const input = document.getElementById('chatInput');
  const msg = input?.value.trim();
  if (!msg) return;
  if (!currentUser) { showToast('Non connecté'); return; }
  input.value = '';

  // Affichage optimiste immédiat
  const container = document.getElementById('chatMessages');
  const _now = new Date();
  const time = _now.toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit' }) + ' ' + _now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const tempId = 'tmp-' + Date.now();
  if (container) {
    const div = document.createElement('div');
    div.className = 'chat-msg mine';
    div.id = tempId;
    div.innerHTML = `<div class="chat-bubble"><div class="chat-text">${msg}</div><div class="chat-time">${time} <span style="opacity:.5;font-size:.7rem">…</span></div></div>`;
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
  }

  try {
    const { error } = await sb.from('messages').insert([{
      channel: activeChannel,
      content: msg,
      author_name: currentProfile?.name || currentUser.email,
      author_id: currentUser.id
    }]);
    if (error) throw error;
    // Retire l'indicateur d'envoi
    const tmp = document.getElementById(tempId);
    if (tmp) tmp.querySelector('.chat-time').innerHTML = time;
  } catch(e) {
    console.error('Erreur message:', e);
    const tmp = document.getElementById(tempId);
    if (tmp) tmp.remove();
    input.value = msg;
    showToast('Erreur : ' + (e.message || 'Impossible d\'envoyer'));
  }
}

// =============================================
// LOGIN SCREEN
// =============================================
function showLoginScreen() {
  document.getElementById('app-container').style.display = 'none';
  document.getElementById('login-screen').style.display = 'flex';
}

function showApp() {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app-container').style.display = 'flex';
}

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  const btn = document.getElementById('login-btn');
  btn.textContent = 'Connexion...';
  btn.disabled = true;
  try {
    const { user } = await signIn(email, password);
    currentUser = user;
    currentProfile = await loadProfile(user.id);
    showApp();
    await initApp();
  } catch(err) {
    document.getElementById('login-error').textContent = 'Email ou mot de passe incorrect';
    btn.textContent = 'Se connecter';
    btn.disabled = false;
  }
}

// =============================================
// INIT APP (chargement de toutes les données)
// =============================================
async function updatePresence() {
  if (!currentUser) return;
  await sb.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', currentUser.id);
}

async function refreshPresenceDots() {
  const { data: profiles } = await sb.from('profiles').select('name, last_seen');
  if (!profiles) return;
  const now = Date.now();
  const DM_NAMES = ['romain','ketsia','flora','gloria'];
  DM_NAMES.forEach(n => {
    const dot = document.querySelector(`.wa-conv-item[data-channel="dm-${n}"] .wa-conv-dot`);
    if (!dot) return;
    const p = profiles.find(p => p.name?.toLowerCase() === n);
    if (!p?.last_seen) { dot.className = 'wa-conv-dot wa-offline'; return; }
    const diff = now - new Date(p.last_seen).getTime();
    dot.className = diff < 5 * 60 * 1000 ? 'wa-conv-dot wa-online' : 'wa-conv-dot wa-offline';
  });
}

async function initApp() {
  // Update user info in sidebar
  if (currentProfile) {
    const nameEl = document.getElementById('user-name');
    const roleEl = document.getElementById('user-role');
    if (nameEl) nameEl.textContent = currentProfile.name;
    if (roleEl) roleEl.textContent = currentProfile.role;
    const initial = (currentProfile.name || '?')[0].toUpperCase();
    const sideAvatar = document.getElementById('sidebar-user-avatar');
    if (sideAvatar) sideAvatar.textContent = initial;
    document.querySelectorAll('.topbar-avatar').forEach(el => el.textContent = initial);
  }

  // Présence : mettre à jour last_seen toutes les 60s
  updatePresence();
  setInterval(updatePresence, 60000);
  refreshPresenceDots();
  setInterval(refreshPresenceDots, 60000);

  // Charger toutes les données en parallèle
  await Promise.all([
    loadAndRenderEvents(),
    loadAndRenderTasks(),
    loadAndRenderClients(),
    fetchSuppliers().then(renderSuppliers),
    fetchInventory().then(renderInventory),
    fetchMileage().then(renderMileage),
    fetchFinances().then(renderFinances),
    fetchMailTemplates().then(renderMailTemplates),
    fetchQuickLinks().then(renderQuickLinks),
    loadAndRenderKnowledge(),
  ]);

  // Activer messagerie
  await switchChannel('general');

  // Notifications
  await loadNotifications();

  // Cache fournisseurs
  allSuppliers = await fetchSuppliers();

  showPage('dashboard');
  if (typeof checkCharter === 'function') checkCharter();
  await loadChargesGlobales();
  if (typeof renderDashboardCA === 'function') renderDashboardCA();
  renderDashboardProspectsRelance();
  renderDashboardDevisRequests();
  loadUnreadCounts();
  setInterval(loadUnreadCounts, 30000);
  await requestNotificationPermission();
  subscribeToTaskAssignments();
  loadTasksBadge();
  setInterval(loadTasksBadge, 60000);
  loadDevisBadge();
  setInterval(loadDevisBadge, 60000);
  loadImprovementsBadge();
  // Écoute temps réel — nouvelle amélioration
  sb.channel('improvements-realtime')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'improvements' }, (payload) => {
      // Ne pas notifier si c'est moi qui ai posté
      if (payload.new?.author_id === currentUser?.id) return;
      loadImprovementsBadge();
      showToast('💡 Nouvelle suggestion d\'amélioration !');
    })
    .subscribe();
  // Afficher les éléments réservés admin
  if (isAdmin()) {
    document.querySelectorAll('.nav-admin-only').forEach(el => el.style.display = '');
  }
  if (isAdmin() && typeof avInitPastille === 'function') avInitPastille();
}

async function loadDevisBadge() {
  if (!currentUser) return;
  const firstName = (currentProfile?.name || '').split(' ')[0];
  if (!firstName) return;
  const { count } = await sb.from('devis_requests')
    .select('id', { count: 'exact', head: true })
    .eq('assigned_to', firstName)
    .neq('status', 'Envoyé');
  const badge = document.getElementById('nav-badge-devis');
  if (!badge) return;
  const n = count || 0;
  if (n > 0) { badge.textContent = n > 99 ? '99+' : n; badge.style.display = 'inline-flex'; }
  else badge.style.display = 'none';
}

async function loadImprovementsBadge() {
  if (!currentUser) return;
  const lastSeen = localStorage.getItem('improvements_last_seen') || '2000-01-01';
  const { count } = await sb.from('improvements')
    .select('id', { count: 'exact', head: true })
    .gt('created_at', lastSeen);
  const badge = document.getElementById('nav-badge-improvements');
  if (!badge) return;
  const n = count || 0;
  if (n > 0) {
    badge.textContent = n > 99 ? '99+' : n;
    badge.style.display = 'inline-flex';
  } else {
    badge.style.display = 'none';
  }
}

async function loadTasksBadge() {
  if (!currentUser) return;
  const fullName = currentProfile?.name || '';
  if (!fullName) return;
  const firstName = fullName.split(' ')[0];
  const { count } = await sb.from('tasks')
    .select('id', { count: 'exact', head: true })
    .not('status', 'in', '("fait","done")')
    .ilike('assignee_name', `%${firstName}%`);
  const badge = document.getElementById('nav-badge-tasks');
  if (!badge) return;
  const n = count || 0;
  if (n > 0) {
    badge.textContent = n > 99 ? '99+' : n;
    badge.style.display = 'inline-flex';
  } else {
    badge.style.display = 'none';
  }
}

async function loadDevisRequests() {
  const { data, error } = await sb.from('devis_requests').select('*').order('created_at', { ascending: false });
  if (error) { console.error(error); return; }
  const PRIORITY_COLOR = { 'Urgent': '#f44336', 'Normal': '#4A9EFF', 'Basse': '#aaa' };
  const STATUS_COLOR = { 'À faire': '#FF9800', 'En cours': '#4A9EFF', 'Envoyé': '#4CAF50' };

  // stats counters
  const todo = data.filter(r => r.status === 'À faire').length;
  const encours = data.filter(r => r.status === 'En cours').length;
  const envoye = data.filter(r => r.status === 'Envoyé').length;
  ['dr-count-todo','dr-count-encours','dr-count-envoye'].forEach((id,i) => {
    const el = document.getElementById(id);
    if (el) el.textContent = [todo, encours, envoye][i];
  });

  const emptyMsg = '<tr><td colspan="10" style="text-align:center;color:var(--text2);padding:2rem">Aucune demande de devis pour l\'instant</td></tr>';
  const rows = !data.length ? emptyMsg : data.map(r => {
    const pc = PRIORITY_COLOR[r.priority] || '#aaa';
    const sc = STATUS_COLOR[r.status] || '#aaa';
    return `<tr>
      <td><strong>${r.client}</strong>${r.contact_name ? '<br><span style="font-size:.78rem;color:var(--text2)">' + r.contact_name + '</span>' : ''}</td>
      <td style="font-size:.8rem">${r.phone || '—'}${r.email ? '<br>' + r.email : ''}</td>
      <td>${r.event_type || '—'}</td>
      <td>${r.event_date ? new Date(r.event_date + 'T00:00:00').toLocaleDateString('fr-FR') : '—'}</td>
      <td>${r.location || '—'}</td>
      <td style="text-align:center">${r.guest_count || '—'}</td>
      <td style="font-weight:700;color:var(--gold)">${r.budget_estimate ? parseFloat(r.budget_estimate).toLocaleString('fr-FR') + ' €' : '—'}</td>
      <td><span style="background:${pc}22;color:${pc};padding:2px 8px;border-radius:10px;font-size:.75rem;font-weight:600">${r.priority}</span></td>
      <td style="font-size:.82rem;font-weight:600;color:var(--gold)">${r.assigned_to || '—'}</td>
      <td>
        <select onchange="updateDevisRequestStatus('${r.id}',this)" style="background:${sc}22;color:${sc};border:1px solid ${sc}55;border-radius:10px;padding:2px 8px;font-size:.75rem;font-weight:600;cursor:pointer;outline:none">
          ${['À faire','En cours','Envoyé'].map(s=>`<option ${r.status===s?'selected':''}>${s}</option>`).join('')}
        </select>
      </td>
      <td style="display:flex;gap:4px">
        <a href="${ASSISTANT_URL}/?demande=${r.id}" target="_blank" rel="noopener" style="text-decoration:none;font-size:1rem;padding:2px 6px" title="Faire ce devis dans l'Assistant (dossier pré-rempli)">✨</a>
        <button onclick="openEditDevis('${r.id}')" style="background:none;border:none;cursor:pointer;font-size:1rem;padding:2px 6px" title="Modifier">✏️</button>
        <button onclick="deleteDevisRequest('${r.id}')" style="background:none;border:none;cursor:pointer;font-size:1rem;padding:2px 6px" title="Supprimer">🗑</button>
      </td>
    </tr>`;
  }).join('');

  // Injecte dans la page dédiée ET dans l'onglet Finance
  ['devis-requests-main-tbody','devis-requests-tbody'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = rows;
  });

  // Et les devis complets faits dans l'Assistant, juste en dessous
  loadDevisAssistant();
}

/* ============================================================
   LES DEVIS FAITS DANS L'ASSISTANT
   L'Assistant enregistre chaque devis (lignes, totaux, statut)
   dans la table Supabase « devis ». Ici on les affiche, on peut
   changer leur statut, et rouvrir le dossier dans l'Assistant.
   Si la table n'existe pas encore (script SQL pas exécuté),
   le bloc reste simplement masqué — aucune erreur.
   ============================================================ */
const ASSISTANT_URL = 'https://pullup-assistant-equipe.netlify.app';
const DEVIS_STATUTS = ['Brouillon', 'Envoyé', 'Relancé', 'Négociation', 'Accepté', 'Perdu'];
const DEVIS_STATUT_COLOR = {
  'Brouillon': '#aaa', 'Envoyé': '#4A9EFF', 'Relancé': '#FF9800',
  'Négociation': '#F5C518', 'Accepté': '#4CAF50', 'Perdu': '#f44336'
};

async function loadDevisAssistant() {
  const bloc = document.getElementById('devis-assistant-bloc');
  if (!bloc) return;
  const { data, error } = await sb.from('devis').select('*').order('updated_at', { ascending: false });
  if (error) { bloc.style.display = 'none'; return; }   // table absente ou vide d'accès : on se tait
  if (!data.length) { bloc.style.display = 'none'; return; }
  bloc.style.display = '';

  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const eur = n => (parseFloat(n) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' €';

  // Petites tuiles : montant en jeu (envoyé/relancé/négo), accepté, transformation
  const enJeu = data.filter(d => ['Envoyé', 'Relancé', 'Négociation'].includes(d.statut));
  const acceptes = data.filter(d => d.statut === 'Accepté');
  const decides = data.filter(d => ['Accepté', 'Perdu'].includes(d.statut));
  const tuile = (val, label, color) => `
    <div style="background:var(--bg2);border-radius:12px;padding:12px 20px;min-width:140px">
      <div style="font-size:1.6rem;font-weight:700;color:${color}">${val}</div>
      <div style="font-size:.8rem;color:var(--text2)">${label}</div>
    </div>`;
  document.getElementById('devis-assistant-stats').innerHTML =
    tuile(eur(enJeu.reduce((s, d) => s + (parseFloat(d.total_ht) || 0), 0)), enJeu.length + ' devis en attente de réponse', 'var(--gold)') +
    tuile(eur(acceptes.reduce((s, d) => s + (parseFloat(d.total_ht) || 0), 0)), acceptes.length + (acceptes.length > 1 ? ' devis acceptés' : ' devis accepté'), '#4CAF50') +
    (decides.length ? tuile(Math.round(acceptes.length / decides.length * 100) + ' %', 'de devis gagnés', '#4A9EFF') : '');
  document.getElementById('devis-assistant-total').textContent = data.length + ' devis au total';

  document.getElementById('devis-assistant-tbody').innerHTML = data.map(d => {
    const sc = DEVIS_STATUT_COLOR[d.statut] || '#aaa';
    const nbLignes = Array.isArray(d.lignes) ? d.lignes.length : 0;
    const detail = nbLignes ? `title="${esc((d.lignes || []).map(l => l.nom + (l.qte > 1 ? ' ×' + l.qte : '')).join(' · '))}"` : '';
    return `<tr>
      <td style="font-weight:600">${esc(d.numero || '—')}</td>
      <td><strong>${esc(d.client || '—')}</strong>${d.contact_name ? '<br><span style="font-size:.78rem;color:var(--text2)">' + esc(d.contact_name) + '</span>' : ''}</td>
      <td ${detail}>${esc(d.event_type || '—')}${nbLignes ? ` <span style="font-size:.75rem;color:var(--text2)">(${nbLignes} lignes)</span>` : ''}</td>
      <td>${d.event_date ? new Date(d.event_date + 'T00:00:00').toLocaleDateString('fr-FR') : '—'}</td>
      <td style="text-align:center">${d.participants || '—'}</td>
      <td style="font-weight:700;color:var(--gold)">${d.total_ht ? eur(d.total_ht) : '—'}</td>
      <td>
        <select onchange="updateDevisAssistantStatut('${d.id}',this)" style="background:${sc}22;color:${sc};border:1px solid ${sc}55;border-radius:10px;padding:2px 8px;font-size:.75rem;font-weight:600;cursor:pointer;outline:none">
          ${DEVIS_STATUTS.map(s => `<option ${d.statut === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </td>
      <td style="font-size:.8rem;color:var(--text2)">${d.updated_at ? new Date(d.updated_at).toLocaleDateString('fr-FR') : '—'}</td>
      <td>
        <a href="${ASSISTANT_URL}/?dossier=${encodeURIComponent(d.dossier_assistant || '')}" target="_blank" rel="noopener" style="text-decoration:none;font-size:1rem;padding:2px 6px" title="Ouvrir ce dossier dans l'Assistant">✨</a>
      </td>
    </tr>`;
  }).join('');
}

async function updateDevisAssistantStatut(id, sel) {
  const { error } = await sb.from('devis')
    .update({ statut: sel.value, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) { showToast('Erreur : ' + error.message); return; }
  showToast('Statut du devis mis à jour — l\'Assistant le verra aussi');
  logAudit('Devis Assistant', `Statut « ${sel.value} » — devis ${id}`);
  loadDevisAssistant();
}

function extractDevisFormData(f) {
  return {
    client: f.querySelector('[name=client]').value,
    contact_name: f.querySelector('[name=contact_name]').value || null,
    phone: f.querySelector('[name=phone]').value || null,
    email: f.querySelector('[name=email]').value || null,
    event_type: f.querySelector('[name=event_type]').value || null,
    event_date: f.querySelector('[name=event_date]').value || null,
    location: f.querySelector('[name=location]').value || null,
    guest_count: parseInt(f.querySelector('[name=guest_count]').value) || null,
    duration: f.querySelector('[name=duration]').value || null,
    budget_estimate: parseFloat(f.querySelector('[name=budget_estimate]').value) || null,
    priority: f.querySelector('[name=priority]').value,
    status: f.querySelector('[name=status]').value,
    services_requested: f.querySelector('[name=services_requested]').value || null,
    catering: f.querySelector('[name=catering]').value || null,
    decoration: f.querySelector('[name=decoration]').value || null,
    sound_light: f.querySelector('[name=sound_light]').value || null,
    animation: f.querySelector('[name=animation]').value || null,
    notes: f.querySelector('[name=notes]').value || null,
    assigned_to: f.querySelector('[name=assigned_to]').value || null,
  };
}

function resetDevisModal() {
  const f = document.getElementById('form-newDevisRequest');
  f.reset();
  delete f.dataset.editId;
  delete f.dataset.prevAssignedTo;
  f.querySelectorAll('input,select,textarea').forEach(el => {
    el.removeEventListener('input', el._autoSave);
    el.removeEventListener('change', el._autoSave);
  });
  document.querySelector('#modal-newDevisRequest .modal-header h3').textContent = 'Nouvelle demande de devis';
  document.getElementById('devis-autosave-indicator').textContent = '';
}

async function openEditDevis(id) {
  const { data: r } = await sb.from('devis_requests').select('*').eq('id', id).single();
  if (!r) return;
  const f = document.getElementById('form-newDevisRequest');
  f.querySelector('[name=client]').value = r.client || '';
  f.querySelector('[name=contact_name]').value = r.contact_name || '';
  f.querySelector('[name=phone]').value = r.phone || '';
  f.querySelector('[name=email]').value = r.email || '';
  f.querySelector('[name=event_type]').value = r.event_type || '';
  f.querySelector('[name=event_date]').value = r.event_date || '';
  f.querySelector('[name=location]').value = r.location || '';
  f.querySelector('[name=guest_count]').value = r.guest_count || '';
  f.querySelector('[name=duration]').value = r.duration || '';
  f.querySelector('[name=budget_estimate]').value = r.budget_estimate || '';
  f.querySelector('[name=priority]').value = r.priority || 'Normal';
  f.querySelector('[name=status]').value = r.status || 'À faire';
  f.querySelector('[name=services_requested]').value = r.services_requested || '';
  f.querySelector('[name=catering]').value = r.catering || '';
  f.querySelector('[name=decoration]').value = r.decoration || '';
  f.querySelector('[name=sound_light]').value = r.sound_light || '';
  f.querySelector('[name=animation]').value = r.animation || '';
  f.querySelector('[name=notes]').value = r.notes || '';
  f.querySelector('[name=assigned_to]').value = r.assigned_to || '';
  f.dataset.editId = id;
  f.dataset.prevAssignedTo = r.assigned_to || '';
  document.querySelector('#modal-newDevisRequest .modal-header h3').textContent = 'Modifier le devis';
  openModal('newDevisRequest');

  // Auto-save à chaque changement
  let autoSaveTimer;
  const autoSave = () => {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(async () => {
      if (!f.dataset.editId) return;
      const data = extractDevisFormData(f);
      const newAssignee = data.assigned_to;
      const prevAssignee = f.dataset.prevAssignedTo || '';
      await sb.from('devis_requests').update(data).eq('id', f.dataset.editId);
      // Créer une tâche si l'assignation vient de changer
      if (newAssignee && newAssignee !== prevAssignee) {
        await sb.from('tasks').insert([{
          title: `Établir devis — ${data.client}`,
          description: data.event_type ? `${data.event_type}${data.event_date ? ' · ' + new Date(data.event_date).toLocaleDateString('fr-FR') : ''}` : null,
          assignee_name: newAssignee,
          status: 'todo',
          priority: data.priority === 'Urgent' ? 'Urgent' : 'Normal',
          created_at: new Date()
        }]);
        f.dataset.prevAssignedTo = newAssignee;
        loadTasksBadge();
      }
      const indicator = document.getElementById('devis-autosave-indicator');
      if (indicator) { indicator.textContent = '✓ Sauvegardé'; setTimeout(() => { indicator.textContent = ''; }, 2000); }
      await loadDevisRequests();
      loadDevisBadge();
    }, 800);
  };
  f.querySelectorAll('input,select,textarea').forEach(el => {
    el.removeEventListener('input', el._autoSave);
    el.removeEventListener('change', el._autoSave);
    el._autoSave = autoSave;
    el.addEventListener('input', autoSave);
    el.addEventListener('change', autoSave);
  });
}

async function saveDevisRequest(e) {
  e.preventDefault();
  const f = e.target;
  const data = {
    client: f.querySelector('[name=client]').value,
    contact_name: f.querySelector('[name=contact_name]').value || null,
    phone: f.querySelector('[name=phone]').value || null,
    email: f.querySelector('[name=email]').value || null,
    event_type: f.querySelector('[name=event_type]').value || null,
    event_date: f.querySelector('[name=event_date]').value || null,
    location: f.querySelector('[name=location]').value || null,
    guest_count: parseInt(f.querySelector('[name=guest_count]').value) || null,
    duration: f.querySelector('[name=duration]').value || null,
    budget_estimate: parseFloat(f.querySelector('[name=budget_estimate]').value) || null,
    priority: f.querySelector('[name=priority]').value,
    status: f.querySelector('[name=status]').value,
    services_requested: f.querySelector('[name=services_requested]').value || null,
    catering: f.querySelector('[name=catering]').value || null,
    decoration: f.querySelector('[name=decoration]').value || null,
    sound_light: f.querySelector('[name=sound_light]').value || null,
    animation: f.querySelector('[name=animation]').value || null,
    notes: f.querySelector('[name=notes]').value || null,
    assigned_to: f.querySelector('[name=assigned_to]').value || null,
  };
  const editId = f.dataset.editId;
  let error;
  if (editId) {
    ({ error } = await sb.from('devis_requests').update(data).eq('id', editId));
    delete f.dataset.editId;
    document.querySelector('#modal-newDevisRequest .modal-header h3').textContent = 'Nouvelle demande de devis';
  } else {
    ({ error } = await sb.from('devis_requests').insert([data]));
  }
  if (error) { showToast('Erreur : ' + error.message); return; }

  // Créer une tâche seulement pour un nouveau devis
  if (!editId && data.assigned_to) {
    try {
      await createTask({
        title: `Établir devis — ${data.client}`,
        description: data.event_type || null,
        assignee_name: data.assigned_to,
        status: 'todo',
        priority: data.priority === 'Urgent' ? 'Urgent' : 'Normal',
      });
      loadTasksBadge();
    } catch(e) { showToast('Erreur tâche : ' + e.message); }
  }

  showToast('Demande enregistrée ✓');
  closeModal('newDevisRequest');
  f.reset();
  await loadDevisRequests();
  await renderDashboardDevisRequests();
}

async function updateDevisRequestStatus(id, selectEl) {
  const { error } = await sb.from('devis_requests').update({ status: selectEl.value }).eq('id', id);
  if (error) { showToast('Erreur : ' + error.message); return; }
  showToast('Statut mis à jour ✓');
  await renderDashboardDevisRequests();
}

async function deleteDevisRequest(id) {
  if (!confirm('Supprimer cette demande de devis ?')) return;
  await sb.from('devis_requests').delete().eq('id', id);
  await loadDevisRequests();
  await renderDashboardDevisRequests();
}

async function renderDashboardDevisRequests() {
  const { data, error } = await sb.from('devis_requests').select('client,priority,status').not('status', 'eq', 'Envoyé');
  if (error) return;
  const countEl = document.getElementById('stat-devis-req-count');
  const namesEl = document.getElementById('stat-devis-req-names');
  const PRIORITY_EMOJI = { 'Urgent': '🔴', 'Normal': '🟡', 'Basse': '⚪' };
  if (countEl) countEl.textContent = data.length;
  if (namesEl) namesEl.innerHTML = data.map(r => `${PRIORITY_EMOJI[r.priority] || ''} ${r.client}`).join('<br>');
}

async function loadChargesGlobales() {
  const annee = new Date().getFullYear();
  const curMonth = new Date().getMonth() + 1;
  const { data } = await sb.from('charges_monthly').select('charges_fixes,charges_variables').eq('year', annee).eq('month', curMonth).single();
  if (data) {
    if (typeof CHARGES_FIXES_MOIS !== 'undefined') {
      window.CHARGES_FIXES_MOIS = parseFloat(data.charges_fixes) || 6432;
      window.CHARGES_VARS_MOIS  = parseFloat(data.charges_variables) || 2985;
      window.OBJECTIF_CA_ANNUEL = window.CHARGES_FIXES_MOIS * 12;
    }
    // Met à jour les textes statiques dans la page Finance
    document.querySelectorAll('[data-charges-label]').forEach(el => {
      el.textContent = (window.CHARGES_FIXES_MOIS || 6432).toLocaleString('fr-FR') + ' €/mois';
    });
    // KPI rapports
    const kpiEl = document.getElementById('rkpi-charges');
    if (kpiEl) kpiEl.textContent = (window.CHARGES_FIXES_MOIS || 6432).toLocaleString('fr-FR') + ' €';
  }
}

async function renderDashboardProspectsRelance() {
  const { data, error } = await sb.from('prospects').select('name,status,temperature')
    .not('status', 'eq', 'Gagné')
    .not('status', 'eq', 'Perdu');
  if (error) return;
  const TEMP_EMOJI = { froid: '❄️', tiede: '🌤', chaud: '🔥' };
  const countEl = document.getElementById('stat-prospects-count');
  const namesEl = document.getElementById('stat-prospects-names');
  if (countEl) countEl.textContent = data.length;
  if (namesEl) namesEl.innerHTML = data.map(p => `${TEMP_EMOJI[p.temperature] || ''} ${p.name}`).join('<br>');
}

// =============================================
// =============================================
// EDIT EVENT
// =============================================
async function loadEventTasks(eventId) {
  const list = document.getElementById('event-tasks-list');
  if (!list) return;
  const { data } = await sb.from('tasks').select('*').eq('event_id', eventId).order('created_at');
  if (!data || !data.length) { list.innerHTML = '<div style="color:var(--text3);font-size:.85rem">Aucune tâche pour cet événement.</div>'; return; }
  list.innerHTML = data.map(t => {
    const done = t.status === 'done' || t.status === 'fait';
    return `<div style="display:flex;align-items:center;gap:8px;background:var(--bg3);border-radius:8px;padding:8px 10px">
      <span style="font-size:1rem">${done ? '✅' : '⬜'}</span>
      <span style="flex:1;font-size:.85rem;${done ? 'text-decoration:line-through;opacity:.5' : ''}">${t.title}</span>
      <span style="font-size:.75rem;color:var(--text3);background:var(--bg4);border-radius:6px;padding:2px 7px">${t.assignee_name || ''}</span>
      <button onclick="deleteEventTask('${t.id}')" style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:.8rem">✕</button>
    </div>`;
  }).join('');
}

async function addEventTask() {
  const input = document.getElementById('event-task-input');
  const assignee = document.getElementById('event-task-assignee').value;
  const title = input?.value.trim();
  const eventId = document.querySelector('#form-editEvent [name=id]')?.value;
  if (!title || !eventId) return;
  input.value = '';
  const { error } = await sb.from('tasks').insert([{
    title,
    assignee_name: assignee,
    event_id: eventId,
    status: 'todo',
    priority: 'normal',
    created_at: new Date()
  }]);
  if (error) { showToast('Erreur : ' + error.message); return; }
  await loadEventTasks(eventId);
  loadTasksBadge();
  showToast('Tâche ajoutée ✓');
}

async function deleteEventTask(taskId) {
  if (!confirm('Supprimer cette tâche ?')) return;
  await sb.from('tasks').delete().eq('id', taskId);
  const eventId = document.querySelector('#form-editEvent [name=id]')?.value;
  if (eventId) await loadEventTasks(eventId);
  loadTasksBadge();
}

async function openEventDetailById(id) {
  const { data: ev } = await sb.from('events').select('*').eq('id', id).single();
  if (!ev) return;
  const form = document.getElementById('form-editEvent');
  if (!form) return;
  form.querySelector('[name=id]').value = ev.id;
  form.querySelector('[name=name]').value = ev.name || '';
  form.querySelector('[name=client]').value = ev.client || '';
  form.querySelector('[name=status]').value = ev.status || 'En préparation';
  form.querySelector('[name=event_date]').value = ev.event_date || '';
  form.querySelector('[name=start_time]').value = ev.start_time || '';
  form.querySelector('[name=end_time]').value = ev.end_time || '';
  form.querySelector('[name=location]').value = ev.location || '';
  form.querySelector('[name=contact_name]').value = ev.contact_name || '';
  form.querySelector('[name=contact_phone]').value = ev.contact_phone || '';
  // Machine à avis (colonnes ajoutées par sql/AVIS-MACHINE.sql ; tolère leur absence)
  if (form.querySelector('[name=contact_email]')) form.querySelector('[name=contact_email]').value = ev.contact_email || '';
  if (form.querySelector('[name=avis_recu]')) form.querySelector('[name=avis_recu]').checked = !!ev.avis_recu;
  if (form.querySelector('[name=avis_exclu]')) form.querySelector('[name=avis_exclu]').checked = !!ev.avis_exclu;
  form.querySelector('[name=participants]').value = ev.participants || '';
  form.querySelector('[name=amount_ht]').value = ev.amount_ht || '';
  form.querySelector('[name=notes]').value = ev.notes || '';
  openModal('editEvent');
  await loadEventTasks(ev.id);
}

async function saveEditEvent() {
  const form = document.getElementById('form-editEvent');
  if (!form) return;
  const id = form.querySelector('[name=id]').value;
  const data = {
    name: form.querySelector('[name=name]').value,
    client: form.querySelector('[name=client]').value,
    status: form.querySelector('[name=status]').value,
    event_date: form.querySelector('[name=event_date]').value,
    end_date: form.querySelector('[name=end_date]').value || null,
    start_time: form.querySelector('[name=start_time]').value || null,
    end_time: form.querySelector('[name=end_time]').value || null,
    location: form.querySelector('[name=location]').value,
    contact_name: form.querySelector('[name=contact_name]').value,
    contact_phone: form.querySelector('[name=contact_phone]').value,
    participants: parseInt(form.querySelector('[name=participants]').value) || null,
    amount_ht: parseFloat(form.querySelector('[name=amount_ht]').value) || null,
    notes: form.querySelector('[name=notes]').value,
    updated_at: new Date()
  };
  if (!data.name) { showToast('Nom obligatoire'); return; }
  // Machine à avis : champs présents seulement si le SQL AVIS-MACHINE.sql a été collé.
  // On tente AVEC ; si Supabase refuse (colonnes absentes), on réessaie SANS.
  const donneesAvis = {
    contact_email: form.querySelector('[name=contact_email]')?.value || null,
    avis_recu: !!form.querySelector('[name=avis_recu]')?.checked,
    avis_exclu: !!form.querySelector('[name=avis_exclu]')?.checked
  };
  try {
    let avisIgnores = false;
    let { error } = await sb.from('events').update({ ...data, ...donneesAvis }).eq('id', id);
    if (error && /column|contact_email|avis_/i.test(error.message || '')) {
      const retente = await sb.from('events').update(data).eq('id', id);
      error = retente.error;
      avisIgnores = !error;
    }
    if (error) throw error;
    closeModal('editEvent');
    await loadAndRenderEvents();
    showToast(avisIgnores
      ? 'Enregistré, SAUF les champs avis : coller sql/AVIS-MACHINE.sql dans Supabase'
      : 'Événement modifié ✓');
  } catch(e) { showToast('Erreur : ' + e.message); }
}

// =============================================
// NOTIFICATIONS
// =============================================
let allNotifications = [];

async function loadNotifications() {
  const myName = currentProfile?.name || '';
  const isRomain = myName === 'Romain';
  // Canaux DM de l'utilisateur (conversations privées avec chaque membre)
  const otherMembers = ['Romain','Ketsia','Flora','Gloria'].filter(n => n !== myName.split(' ')[0]);
  const myDmChannels = otherMembers.map(n => dmChannelName(n));

  const promises = [
    // Tâches assignées à moi, non terminées
    sb.from('tasks').select('*').neq('status','done').ilike('assignee', `%${myName}%`),
    // Messages privés reçus dans mes canaux DM
    sb.from('messages').select('*').in('channel', myDmChannels).neq('author_id', currentUser.id).order('created_at', { ascending: false }).limit(10),
  ];
  if (isRomain) {
    // Congés en attente à valider
    promises.push(sb.from('leaves').select('*').eq('status','pending'));
  }

  const results = await Promise.all(promises);
  const myTasks = results[0]?.data || [];
  const myDMs = (results[1]?.data || []).filter(m => m.author_name !== myName); // seulement ceux des autres
  const pendingLeaves = isRomain ? (results[2]?.data || []) : [];

  allNotifications = [
    ...myTasks.map(t => ({
      type: 'task',
      text: `📋 Tâche : ${t.title}${t.priority === 'Urgent' ? ' 🔴' : ''}`,
      action: () => showPage('tasks')
    })),
    ...myDMs.map(m => ({
      type: 'message',
      text: `💬 Message de ${m.author_name} : "${m.content.slice(0, 50)}${m.content.length > 50 ? '…' : ''}"`,
      action: () => { showPage('messages'); switchChannel(dmChannel); }
    })),
    ...pendingLeaves.map(l => ({
      type: 'leave',
      text: `🏖 Congé à valider : ${l.person_name} — ${new Date(l.leave_date).toLocaleDateString('fr-FR')}`,
      action: () => showPage('leaves')
    }))
  ];

  const badge = document.getElementById('notifBadge');
  if (badge) {
    badge.textContent = allNotifications.length || '';
    badge.style.display = allNotifications.length ? 'flex' : 'none';
  }
  renderNotifPanel();
}

function renderNotifPanel() {
  const list = document.getElementById('notifList');
  if (!list) return;
  if (!allNotifications.length) {
    list.innerHTML = '<p style="color:var(--text2);font-size:.85rem;text-align:center">Aucune notification</p>';
    return;
  }
  list.innerHTML = allNotifications.map((n,i) => `
    <div onclick="handleNotif(${i})" style="padding:.6rem .75rem;border-radius:8px;cursor:pointer;font-size:.85rem;margin-bottom:.4rem;background:var(--bg3);hover:var(--bg4)">
      ${n.text}
    </div>`).join('');
}

function handleNotif(i) {
  allNotifications[i]?.action?.();
  toggleNotifPanel();
}

function toggleNotifPanel() {
  const panel = document.getElementById('notifPanel');
  if (!panel) return;
  const isOpen = panel.style.display !== 'none';
  panel.style.display = isOpen ? 'none' : 'flex';
  panel.style.flexDirection = 'column';
  if (!isOpen) loadNotifications();
}

// Close notif panel when clicking outside
document.addEventListener('click', e => {
  const panel = document.getElementById('notifPanel');
  const btn = document.getElementById('notifBtn');
  if (panel && btn && !panel.contains(e.target) && !btn.contains(e.target)) {
    panel.style.display = 'none';
  }
});

// =============================================
// SUPPLIERS FILTER
// =============================================
let allSuppliers = [];

async function filterSuppliers(category, btn) {
  document.querySelectorAll('#page-suppliers .filter-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  if (!allSuppliers.length) allSuppliers = await fetchSuppliers();
  const filtered = category ? allSuppliers.filter(s => s.category === category || (Array.isArray(s.tags) && s.tags.includes(category))) : allSuppliers;
  if (!filtered.length) {
    const grid = document.querySelector('#page-suppliers .supplier-grid');
    if (grid) grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:var(--text2);padding:2rem">
      Aucun fournisseur dans cette catégorie.<br>
      <button class="btn-primary" style="margin-top:1rem" onclick="openModal('newSupplier')">+ Ajouter un ${category || 'fournisseur'}</button>
    </div>`;
  } else {
    renderSuppliers(filtered);
  }
}

// =============================================
// KNOWLEDGE BASE FILTER
// =============================================
let allDocs = [];

async function loadAndRenderKnowledge() {
  const { data } = await sb.from('knowledge').select('*').order('created_at', { ascending: false });
  allDocs = data || [];
  updateKnowledgeCounts();
  renderKnowledgeList(allDocs);
}

function updateKnowledgeCounts() {
  document.querySelectorAll('.kcat-count').forEach(el => {
    const cat = el.dataset.cat;
    el.textContent = allDocs.filter(d => d.category === cat).length + ' doc(s)';
  });
  const total = document.getElementById('kcat-total');
  if (total) total.textContent = allDocs.length + ' doc(s)';
}

function filterKnowledge(category) {
  const filtered = category ? allDocs.filter(d => d.category === category) : allDocs;
  const title = document.getElementById('knowledge-section-title');
  if (title) title.textContent = category || 'Tous les documents';
  renderKnowledgeList(filtered);
}

function renderKnowledgeList(docs) {
  const list = document.getElementById('knowledge-doc-list');
  if (!list) return;
  if (!docs.length) {
    list.innerHTML = '<p style="color:var(--text2);text-align:center;padding:2rem">Aucun document — cliquez sur "+ Nouveau document"</p>';
    return;
  }
  const typeIcon = { document:'📄', checklist:'✅', tutorial:'🎓', faq:'❓' };
  list.innerHTML = docs.map(d => `
    <div class="doc-item">
      <div class="doc-icon">${typeIcon[d.type] || '📄'}</div>
      <div class="doc-info">
        <strong>${d.title}</strong>
        <span>${d.category || ''} • ${d.author_name || ''} • ${new Date(d.created_at).toLocaleDateString('fr-FR')}</span>
      </div>
      <button class="btn-sm" onclick="viewKnowledgeDoc('${d.id}')">Ouvrir</button>
      <button onclick="deleteKnowledgeDoc('${d.id}')" style="background:none;border:none;color:var(--text3);cursor:pointer;margin-left:4px">🗑️</button>
    </div>`).join('');
}

// =============================================
// MESSAGES — UPDATE CHAT HEADER
// =============================================
function mobileSwitchChannel(btn, channel, label) {
  document.querySelectorAll('.msg-mobile-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  // Sync sidebar
  document.querySelectorAll('.channel-item').forEach(i => {
    i.classList.toggle('active', i.dataset.channel === channel);
  });
  switchChannel(channel);
}

async function markChannelRead(channel) {
  if (!currentUser) return;
  await sb.from('message_reads').upsert({ user_id: currentUser.id, channel, last_read_at: new Date().toISOString() }, { onConflict: 'user_id,channel' });
  // Efface le badge du channel
  const badge = document.getElementById('badge-' + channel);
  if (badge) { badge.textContent = ''; badge.style.display = 'none'; }
  refreshNavMessageBadge();
}

async function loadUnreadCounts() {
  if (!currentUser || !currentProfile) return;
  const me = (currentProfile.name || '').split(' ')[0];
  // Canaux groupes fixes + DM par paire pour chaque membre
  const dmPairs = ['Romain','Ketsia','Flora','Gloria']
    .filter(n => n !== me)
    .map(n => ({ key: 'dm-' + n.toLowerCase(), real: dmChannelName(n) }));
  const groupChannels = [
    { key: 'general', real: 'general' },
    { key: 'annonces', real: 'annonces' }
  ];
  const allChannels = [...groupChannels, ...dmPairs];

  const { data: reads } = await sb.from('message_reads').select('channel,last_read_at').eq('user_id', currentUser.id);
  const readMap = {};
  (reads || []).forEach(r => { readMap[r.channel] = r.last_read_at; });

  let totalUnread = 0;
  for (const { key, real } of allChannels) {
    const lastRead = readMap[real] || '1970-01-01T00:00:00Z';
    const { count } = await sb.from('messages').select('id', { count: 'exact', head: true })
      .eq('channel', real)
      .neq('author_id', currentUser.id)
      .gt('created_at', lastRead);
    const n = count || 0;
    const badge = document.getElementById('badge-' + key);
    if (badge) {
      if (n > 0) {
        badge.textContent = n > 99 ? '99+' : String(n);
        badge.style.display = 'inline-flex';
        badge.style.background = '#25D366';
      } else {
        badge.textContent = '';
        badge.style.display = 'none';
      }
    }
    totalUnread += n;
  }
  refreshNavMessageBadge(totalUnread);
}

function refreshNavMessageBadge(total) {
  const navBadge = document.getElementById('nav-badge-messages');
  if (!navBadge) return;
  if (total === undefined) {
    // Recalcule depuis les badges existants
    let t = 0;
    ['general','annonces','dm-romain','dm-ketsia','dm-flora','dm-gloria'].forEach(key => {
      const b = document.getElementById('badge-' + key);
      if (b && b.style.display !== 'none') t += parseInt(b.textContent) || 0;
    });
    total = t;
  }
  if (total > 0) { navBadge.textContent = total > 99 ? '99+' : total; navBadge.style.display = 'inline-flex'; }
  else navBadge.style.display = 'none';
}

async function switchChannel(channel) {
  activeChannel = channel;
  if (messageSubscription) { sb.removeChannel(messageSubscription); }

  // Update header
  const header = document.getElementById('chatHeader');
  if (header) {
    const labels = { general:'# général', annonces:'# annonces', 'dm-romain':'💬 Romain', 'dm-ketsia':'💬 Ketsia', 'dm-flora':'💬 Flora', 'dm-gloria':'💬 Gloria' };
    header.textContent = labels[channel] || '# ' + channel;
  }

  await markChannelRead(channel);
  const messages = await fetchMessages(channel);
  renderMessages(messages);
  messageSubscription = subscribeToMessages(channel, (msg) => {
    const container = document.getElementById('chatMessages');
    if (!container) return;
    const isMine = msg.author_id === currentUser?.id;
    if (!isMine) { showMessageNotification(msg); loadUnreadCounts(); }
    const time = new Date(msg.created_at).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' });
    const firstName = (msg.author_name || '?').split(' ')[0];
    const initials = firstName[0].toUpperCase();
    const avatarColor = WA_COLORS[firstName] || '#555';
    const isVoice = msg.content?.startsWith('__voice__:');
    const isImg   = msg.content?.startsWith('__img__:');
    const isFile  = msg.content?.startsWith('__file__:');
    let bubbleContent;
    if (isVoice) {
      const url = msg.content.replace('__voice__:','');
      bubbleContent = `<div class="wa-audio"><span>🎤</span><audio controls src="${url}" style="height:32px;max-width:200px"></audio></div>`;
    } else if (isImg) {
      const url = msg.content.replace('__img__:','');
      bubbleContent = `<img src="${url}" style="max-width:220px;max-height:200px;border-radius:8px;display:block;cursor:pointer" onclick="window.open('${url}','_blank')">`;
    } else if (isFile) {
      try { const {url,name} = JSON.parse(msg.content.replace('__file__:','')); bubbleContent = `<a href="${url}" download="${name}" target="_blank" style="display:flex;align-items:center;gap:8px;color:var(--gold);text-decoration:none;font-size:.85rem;background:var(--bg4);padding:8px 12px;border-radius:8px"><span style="font-size:1.6rem">📄</span><div><div style="font-weight:600">${name}</div><div style="font-size:.7rem;color:var(--text3)">Appuyer pour télécharger</div></div></a>`; } catch { bubbleContent = `<div class="chat-text">${msg.content}</div>`; }
    } else {
      bubbleContent = `<div class="chat-text">${msg.content}</div>`;
    }
    const div = document.createElement('div');
    div.className = `chat-msg ${isMine ? 'mine' : ''}`;
    div.innerHTML = `${!isMine ? `<div class="chat-avatar-wa" style="background:${avatarColor};color:${firstName==='Romain'?'#000':'#fff'}">${initials}</div>` : ''}
      <div class="chat-bubble">
        ${!isMine ? `<div class="chat-name">${firstName}</div>` : ''}
        ${bubbleContent}
        <div class="chat-time">${time}</div>
      </div>`;
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
  });
}

function showMessageNotification(msg) {
  if (Notification.permission !== 'granted') return;
  const channelLabels = { general: '# général', annonces: '# annonces', 'dm-romain': 'MP Romain', 'dm-ketsia': 'MP Ketsia', 'dm-flora': 'MP Flora', 'dm-gloria': 'MP Gloria' };
  const label = channelLabels[msg.channel] || msg.channel;
  const notif = new Notification(`${msg.author_name} — ${label}`, {
    body: msg.content,
    icon: '/logo-192.png',
    badge: '/logo-192.png',
    tag: msg.channel,
    renotify: true
  });
  notif.onclick = () => {
    window.focus();
    switchChannel(msg.channel);
    document.querySelectorAll('.wa-conv-item').forEach(i => i.classList.toggle('active', i.dataset.channel === msg.channel));
    notif.close();
  };
}

async function requestNotificationPermission() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'default') {
    await Notification.requestPermission();
  }
}

// =============================================
// AVATARS PHOTOS
// =============================================
const personColors = {
  'Romain': 'var(--color-romain)', 'Romain Capdepont': 'var(--color-romain)',
  'Ketsia': 'var(--color-ketsia)',
  'Flora': 'var(--color-flora)',   'Flora Boyer': 'var(--color-flora)',
  'Gloria': 'var(--color-gloria)',
};
const personTextColors = {
  'Romain': '#000', 'Romain Capdepont': '#000',
  'Ketsia': '#fff', 'Flora': '#fff', 'Flora Boyer': '#fff', 'Gloria': '#fff',
};
const avatarPhotos = {
  'Romain': 'photos/romain.jpg', 'Romain Capdepont': 'photos/romain.jpg',
  'Flora': 'photos/flora.jpg',   'Flora Boyer': 'photos/flora.jpg',
  'Ketsia': 'photos/ketsia.jpg',
};

function chatAvatar(name) {
  const photo = avatarPhotos[name];
  if (photo) return `<img src="${photo}" style="width:32px;height:32px;border-radius:50%;object-fit:cover;object-position:top;border:2px solid ${personColors[name] || '#333'}" alt="${name}">`;
  const bg = personColors[name] || '#333';
  const fg = personTextColors[name] || '#fff';
  return `<span style="display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;background:${bg};color:${fg};font-weight:700;font-size:13px">${(name||'?')[0].toUpperCase()}</span>`;
}

function miniAvatar(name, size = 24) {
  const photo = avatarPhotos[name];
  if (photo) return `<img src="${photo}" style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;object-position:top;border:1.5px solid ${personColors[name]||'#333'}" alt="${name}">`;
  const bg = personColors[name] || '#333';
  const fg = personTextColors[name] || '#fff';
  return `<span style="display:inline-flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:50%;background:${bg};color:${fg};font-weight:700;font-size:${Math.round(size*0.45)}px;flex-shrink:0">${(name||'?')[0].toUpperCase()}</span>`;
}

// =============================================
// PERSONNEL DETAIL
// =============================================
const personnelData = {
  'Romain': {
    nom: 'Romain Capdepont', role: 'Président SASU', contrat: 'Gérant',
    email: 'romain@pullup.re', photo: 'photos/romain.jpg',
    salaire: '1 950 €/mois', vehicule: 'Mercedes Classe A — DS591QS',
    bareme_km: '0,47 €/km', heures: '~180h/mois',
    domicile: 'La Réunion', notes: 'Président et fondateur de Pull Up Événements'
  },
  'Ketsia': {
    nom: 'Ketsia', role: 'Responsable Projet', contrat: 'CDI',
    email: 'ketsia@pullup.re', photo: 'photos/ketsia.jpg',
    salaire: '1 950 €/mois', vehicule: '—', bareme_km: '—', heures: '~150h/mois',
    domicile: '—', notes: ''
  },
  'Flora': {
    nom: 'Flora Boyer', role: 'Alternante', contrat: 'Alternance',
    email: 'flora@pullup.re', photo: 'photos/flora.jpg',
    salaire: '1 112 €/mois', vehicule: 'Peugeot 207 (4CV)', bareme_km: '0,47 €/km',
    heures: '124h (Juin)', domicile: 'Le Tampon', notes: 'Congés pris : 4 jours'
  },
  'Gloria': {
    nom: 'Gloria', role: 'Commerciale', contrat: 'CDI',
    email: 'gloria@pullup.re', photo: null,
    salaire: '—', vehicule: '—', bareme_km: '—', heures: '~140h/mois',
    domicile: '—', notes: ''
  }
};

async function loadPersonnelLeaveStats() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDay = `${year}-${String(month+1).padStart(2,'0')}-01`;
  const lastDay = new Date(year, month+1, 0).toISOString().slice(0,10);

  const [{ data }, { data: profiles }] = await Promise.all([
    sb.from('leaves').select('*').gte('leave_date', firstDay).lte('leave_date', lastDay),
    sb.from('profiles').select('name, last_seen')
  ]);

  const members = ['Romain', 'Ketsia', 'Flora', 'Gloria'];
  members.forEach(name => {
    const myLeaves = (data || []).filter(l => l.person_name === name);
    const totalH = myLeaves.reduce((s, l) => s + (parseFloat(l.hours) || 0), 0);
    const congeJ = myLeaves.filter(l => !l.leave_type || l.leave_type === 'conge').length;
    const maladieJ = myLeaves.filter(l => l.leave_type === 'maladie').length;

    const hEl = document.getElementById(`pstat-h-${name}`);
    const cEl = document.getElementById(`pstat-conge-${name}`);
    const mEl = document.getElementById(`pstat-maladie-${name}`);
    if (hEl) hEl.textContent = totalH > 0 ? `${totalH}h` : '0h';
    if (cEl) cEl.textContent = congeJ > 0 ? `${congeJ}j` : '0j';
    if (mEl) mEl.textContent = maladieJ > 0 ? `${maladieJ}j` : '0j';

    // Dernière connexion
    const lsEl = document.getElementById(`lastseen-${name}`);
    if (lsEl) {
      const profile = (profiles || []).find(p => p.name && p.name.startsWith(name));
      if (profile?.last_seen) {
        const d = new Date(profile.last_seen);
        const diffMin = Math.floor((now - d) / 60000);
        const isOnline = diffMin < 5;
        let label;
        if (diffMin < 1) label = 'En ligne maintenant';
        else if (diffMin < 60) label = `Il y a ${diffMin} min`;
        else if (diffMin < 1440) label = `Il y a ${Math.floor(diffMin/60)}h`;
        else {
          const opts = { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' };
          label = `Le ${d.toLocaleDateString('fr-FR', opts)}`;
        }
        lsEl.innerHTML = `<span class="${isOnline ? 'dot-online' : 'dot-offline'}"></span> Dernière connexion : ${label}`;
      } else {
        lsEl.innerHTML = `<span class="dot-offline"></span> Jamais connecté`;
      }
    }
  });
}

function openPersonnelDetail(name) {
  const p = personnelData[name];
  if (!p) return;
  document.getElementById('personnelDetailTitle').textContent = p.nom;
  document.getElementById('personnelDetailBody').innerHTML = `
    ${p.photo ? `<img src="${p.photo}" class="personnel-avatar-photo-lg" alt="${p.nom}">` : ''}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
      <div><span style="color:var(--text2);font-size:.8rem">RÔLE</span><div style="font-weight:600;margin-top:.2rem">${p.role}</div></div>
      <div><span style="color:var(--text2);font-size:.8rem">CONTRAT</span><div style="font-weight:600;margin-top:.2rem">${p.contrat}</div></div>
      <div><span style="color:var(--text2);font-size:.8rem">EMAIL</span><div style="margin-top:.2rem">${p.email}</div></div>
      <div><span style="color:var(--text2);font-size:.8rem">SALAIRE</span><div style="font-weight:600;color:var(--gold);margin-top:.2rem">${p.salaire}</div></div>
      <div><span style="color:var(--text2);font-size:.8rem">HEURES CE MOIS</span><div style="margin-top:.2rem">${p.heures}</div></div>
      <div><span style="color:var(--text2);font-size:.8rem">BARÈME KM</span><div style="margin-top:.2rem">${p.bareme_km}</div></div>
      <div><span style="color:var(--text2);font-size:.8rem">VÉHICULE</span><div style="margin-top:.2rem">${p.vehicule}</div></div>
      <div><span style="color:var(--text2);font-size:.8rem">DOMICILE</span><div style="margin-top:.2rem">${p.domicile}</div></div>
      ${p.notes ? `<div style="grid-column:1/-1"><span style="color:var(--text2);font-size:.8rem">NOTES</span><div style="margin-top:.2rem">${p.notes}</div></div>` : ''}
    </div>`;
  openModal('personnelDetail');
}

// =============================================
// BOOT
// =============================================
document.addEventListener('DOMContentLoaded', async () => {
  // Vérifier session existante
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    currentUser = session.user;
    currentProfile = await loadProfile(session.user.id);
    showApp();
    await initApp();
  } else {
    showLoginScreen();
  }

  // Login form
  document.getElementById('login-form')?.addEventListener('submit', handleLogin);

  // Logout button
  document.getElementById('btn-logout')?.addEventListener('click', signOut);

  // Send message
  document.getElementById('chatInput')?.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChatMessage(); }
  });
  document.getElementById('btn-sendMsg')?.addEventListener('click', sendChatMessage);

  // Channel switching (new WA UI handled by waSelectChannel, fallback)
  document.querySelectorAll('.wa-conv-item').forEach(item => {
    item.addEventListener('click', () => {
      const ch = item.dataset.channel || 'general';
      switchChannel(ch);
    });
  });
});

// =============================================
// CONGÉS
// =============================================
let leaveViewDate = new Date();
// Légal France (vérifié le 17/08/2026, service-public/economie.gouv) : 2,5 jours OUVRABLES par mois
// = 30 jours ouvrables par an = 25 jours OUVRÉS (lundi-vendredi). Le Hub compte les congés
// en jours lun-ven → le total annuel est donc 25, et l'acquisition 25/12 ≈ 2,08 j par mois complet.
const LEAVE_TOTAL = 25;
const LEAVE_MEMBERS = ['Romain', 'Ketsia', 'Flora', 'Gloria'];
// Dates d'embauche : les droits à congés démarrent au contrat (prorata la 1re année)
const LEAVE_HIRE = { 'Gloria': '2026-09-01' };
const LEAVE_SEMAINE_H = 35; // heures hebdomadaires contractuelles
const LEAVE_PHOTOS = { Romain: 'photos/romain.jpg', Ketsia: 'photos/ketsia.jpg', Flora: 'photos/flora.jpg', Gloria: 'photos/gloria.jpg' };
const LEAVE_COLORS = { Romain: 'var(--color-romain)', Ketsia: 'var(--color-ketsia)', Flora: 'var(--color-flora)', Gloria: 'var(--color-gloria)' };
const LEAVE_COLORS_HEX = { Romain: '#F5C518', Ketsia: '#4A9EFF', Flora: '#FF6B9D', Gloria: '#9B59B6' };

let allLeaves = [];
let currentUserName = 'Romain';

async function loadAndRenderLeaves() {
  // Détecter l'utilisateur connecté
  const { data: { user } } = await sb.auth.getUser();
  if (user?.email) {
    if (user.email.includes('ketsia')) currentUserName = 'Ketsia';
    else if (user.email.includes('flora')) currentUserName = 'Flora';
    else if (user.email.includes('gloria')) currentUserName = 'Gloria';
    else currentUserName = 'Romain';
  }

  const year = leaveViewDate.getFullYear();
  // Charger déc N-1 → déc N pour inclure Flora (contrat 1er déc)
  const { data, error } = await sb.from('leaves').select('*').gte('leave_date', (year-1) + '-12-01').lte('leave_date', year + '-12-31').order('leave_date');
  if (error) { showToast('Erreur congés : ' + error.message); return; }
  allLeaves = data || [];

  // Les événements de la période, pour les afficher dans le calendrier des congés
  try {
    const { data: evs } = await sb.from('events').select('name,event_date,status').gte('event_date', (year-1) + '-12-01').lte('event_date', year + '-12-31');
    leaveEvents = (evs || []).filter(e => e.status !== 'Annulé' && e.status !== 'Supprimé');
  } catch (e) { leaveEvents = []; }

  renderLeaveCards();
  renderLeaveHeures();
  renderLeavePending();
  renderLeaveCalendar();
  updateLeavesMonthLabel();
}

let leaveEvents = [];

// Suivi des 35 h hebdomadaires : chaque semaine sous l'objectif peut être complétée
// en posant des congés (1 jour de congé = 7 h) — demande Romain 17/08/2026.
function renderLeaveHeures() {
  const box = document.getElementById('leaves-heures');
  if (!box) return;
  const auj = new Date();
  const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const lundi = d => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const semaines = [];
  for (let i = 3; i >= 0; i--) {
    const deb = lundi(auj); deb.setDate(deb.getDate() - 7 * i);
    const fin = new Date(deb); fin.setDate(fin.getDate() + 6);
    semaines.push({ deb: iso(deb), fin: iso(fin), label: 'Sem. du ' + deb.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }), enCours: i === 0 });
  }
  const membres = LEAVE_MEMBERS.filter(n => !(LEAVE_HIRE[n] && iso(auj) < LEAVE_HIRE[n]));
  let html = `<div class="card-header" style="padding:0 0 12px"><h3>⏱ Heures hebdomadaires — objectif ${LEAVE_SEMAINE_H} h</h3>
    <span style="font-size:.75rem;color:var(--text2)">congés et maladie comptent (1 jour = 7 h)</span></div>
    <div style="overflow-x:auto"><table class="data-table" style="min-width:520px"><thead><tr><th></th>${semaines.map(s => `<th>${s.label}${s.enCours ? ' <span style="font-weight:400;color:var(--text2)">(en cours)</span>' : ''}</th>`).join('')}</tr></thead><tbody>`;
  for (const n of membres) {
    html += `<tr><td><strong style="color:${LEAVE_COLORS_HEX[n]}">${n}</strong></td>`;
    for (const s of semaines) {
      const h = allLeaves.filter(l => l.person_name === n && l.leave_date >= s.deb && l.leave_date <= s.fin)
        .reduce((t, l) => t + (parseFloat(l.hours) || 0), 0);
      const delta = Math.round((h - LEAVE_SEMAINE_H) * 10) / 10;
      let badge = '';
      if (!s.enCours && h > 0) {
        badge = delta >= 0
          ? `<span style="color:#4CAF50;font-size:.72rem;font-weight:700"> ✓${delta > 0 ? ' +' + String(delta).replace('.', ',') + 'h' : ''}</span>`
          : `<span style="color:#f44336;font-size:.72rem;font-weight:700"> manque ${String(-delta).replace('.', ',')}h (≈ ${String(Math.round(-delta / 7 * 10) / 10).replace('.', ',')} j de congé)</span>`;
      }
      html += `<td>${h > 0 ? `<strong>${String(Math.round(h * 10) / 10).replace('.', ',')}h</strong>${badge}` : '<span style="color:var(--text2)">—</span>'}</td>`;
    }
    html += '</tr>';
  }
  html += `</tbody></table></div>
    <div style="font-size:.75rem;color:var(--text2);margin-top:10px">Une semaine sous ${LEAVE_SEMAINE_H} h peut être complétée en posant un congé dans le calendrier ci-dessous (1 jour = 7 h).</div>`;
  box.innerHTML = html;
}

function updateLeavesMonthLabel() {
  const label = document.getElementById('leaves-month-label');
  if (label) label.textContent = leaveViewDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

async function leavePrevMonth() {
  leaveViewDate = new Date(leaveViewDate.getFullYear(), leaveViewDate.getMonth() - 1, 1);
  updateLeavesMonthLabel();
  await loadAndRenderLeaves();
}

async function leaveNextMonth() {
  leaveViewDate = new Date(leaveViewDate.getFullYear(), leaveViewDate.getMonth() + 1, 1);
  updateLeavesMonthLabel();
  await loadAndRenderLeaves();
}

function renderLeaveCards() {
  const container = document.getElementById('leaves-cards');
  if (!container) return;
  const year = leaveViewDate.getFullYear();
  const yearLeaves = allLeaves.filter(l => l.leave_date.startsWith(year));

  const monthLeaves = allLeaves.filter(l => l.leave_date.startsWith(`${leaveViewDate.getFullYear()}-${String(leaveViewDate.getMonth()+1).padStart(2,'0')}`));

  container.innerHTML = LEAVE_MEMBERS.map(name => {
    // Flora : année de contrat du 1er déc N-1 au 30 nov N
    const floraStart = `${year-1}-12-01`;
    const floraEnd   = `${year}-11-30`;
    const approved = name === 'Flora'
      ? allLeaves.filter(l => l.person_name === 'Flora' && l.status === 'approved' && (!l.leave_type || l.leave_type === 'conge') && l.leave_date >= floraStart && l.leave_date <= floraEnd).length
      : yearLeaves.filter(l => l.person_name === name && l.status === 'approved' && (!l.leave_type || l.leave_type === 'conge')).length;
    const pending = yearLeaves.filter(l => l.person_name === name && l.status === 'pending').length;
    // Acquisition : 25/12 ≈ 2,08 j ouvrés par mois complet travaillé (équivalent des
    // 2,5 j ouvrables légaux). Flora : année du 1er déc N-1 au 30 nov N ; les autres :
    // année civile. Les droits démarrent à la date d'embauche (prorata — cas Gloria 01/09/2026).
    const arr1 = v => Math.round(v * 10) / 10;
    const fmtJ = v => String(arr1(v)).replace('.', ',');
    const refStart = name === 'Flora' ? `${year-1}-12-01` : `${year}-01-01`;
    const refEnd   = name === 'Flora' ? `${year}-11-30`  : `${year}-12-31`;
    const effStart = (LEAVE_HIRE[name] && LEAVE_HIRE[name] > refStart) ? LEAVE_HIRE[name] : refStart;
    const moisEntre = (a, b) => Math.max(0, (parseInt(b.slice(0,4)) - parseInt(a.slice(0,4))) * 12 + parseInt(b.slice(5,7)) - parseInt(a.slice(5,7)));
    const droitsAnnee = effStart > refEnd ? 0 : arr1(Math.min(LEAVE_TOTAL, (moisEntre(effStart, refEnd) + 1) * (LEAVE_TOTAL / 12)));
    const remaining = arr1(Math.max(0, droitsAnnee - approved));
    const pct = droitsAnnee > 0 ? Math.round((approved / droitsAnnee) * 100) : 0;
    const auj = new Date();
    let acquisLigne = '';
    if (year === auj.getFullYear()) {
      const aujStr = auj.toISOString().slice(0, 10);
      const moisComplets = aujStr < effStart ? 0 : moisEntre(effStart, aujStr);
      const acquis = Math.min(droitsAnnee, arr1(moisComplets * (LEAVE_TOTAL / 12)));
      // Politique Pull Up (Romain, 17/08/2026) : tout le solde annuel est posable d'un coup.
      acquisLigne = aujStr < effStart
        ? `<div style="font-size:.75rem;color:var(--gold);margin-bottom:.5rem">Arrive le ${new Date(effStart).toLocaleDateString('fr-FR')} · droits 2026 : ${fmtJ(droitsAnnee)} j</div>`
        : `<div style="font-size:.75rem;color:var(--text2);margin-bottom:.5rem">Acquis à ce jour : <strong>${fmtJ(acquis)} j</strong> · posable d'un coup : <strong style="color:#4CAF50">${fmtJ(remaining)} j</strong></div>`;
    }
    const color = LEAVE_COLORS_HEX[name];
    const monthHours = monthLeaves.filter(l => l.person_name === name).reduce((s, l) => s + (parseFloat(l.hours) || 0), 0);
    const yearHours = yearLeaves.filter(l => l.person_name === name).reduce((s, l) => s + (parseFloat(l.hours) || 0), 0);
    const yearMaladie = yearLeaves.filter(l => l.person_name === name && l.leave_type === 'maladie').length;
    const monthMaladie = monthLeaves.filter(l => l.person_name === name && l.leave_type === 'maladie').length;
    return `<div class="card" style="text-align:center;padding:1.25rem">
      <img src="${LEAVE_PHOTOS[name]}" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:3px solid ${color};margin:0 auto .75rem;display:block" onerror="this.style.display='none'">
      <div style="font-weight:700;font-size:1rem;margin-bottom:.25rem">${name}</div>
      <div style="font-size:2rem;font-weight:800;color:${color};line-height:1">${fmtJ(remaining)}</div>
      <div style="font-size:.75rem;color:var(--text2);margin-bottom:.4rem">jours restants / ${fmtJ(droitsAnnee)} sur l'année</div>
      ${acquisLigne}
      ${monthHours > 0 ? `<div style="font-size:.78rem;color:var(--text2);margin-bottom:4px">Ce mois : <strong style="color:${color}">${monthHours}h</strong></div>` : ''}
      ${yearHours > 0 ? `<div style="font-size:.75rem;color:var(--text3);margin-bottom:.5rem">Cette année : <strong>${yearHours}h</strong></div>` : ''}
      ${yearMaladie > 0 ? `<div style="font-size:.75rem;background:rgba(229,57,53,.12);color:#E53935;border-radius:6px;padding:3px 8px;margin-bottom:.5rem">🤒 ${yearMaladie}j maladie / an${monthMaladie > 0 ? ` · ${monthMaladie}j ce mois` : ''}</div>` : ''}
      ${pending > 0 ? `<div style="font-size:.75rem;background:rgba(245,197,24,.15);color:var(--gold);border-radius:6px;padding:2px 8px;margin-bottom:.5rem">${pending} en attente</div>` : ''}
      <div style="background:var(--bg3);border-radius:99px;height:6px;overflow:hidden">
        <div style="height:100%;width:${pct}%;background:${color};border-radius:99px;transition:.3s"></div>
      </div>
      <div style="font-size:.72rem;color:var(--text3);margin-top:.3rem">${approved} pris</div>
    </div>`;
  }).join('');
}

function renderLeavePending() {
  const section = document.getElementById('leaves-pending-section');
  const list = document.getElementById('leaves-pending-list');
  if (!section || !list) return;
  const pending = allLeaves.filter(l => l.status === 'pending');
  if (!pending.length) { section.style.display = 'none'; return; }
  section.style.display = 'block';
  list.innerHTML = pending.map(l => {
    const date = new Date(l.leave_date).toLocaleDateString('fr-FR', { weekday:'long', day:'numeric', month:'long' });
    const color = LEAVE_COLORS_HEX[l.person_name];
    const isRomain = currentUserName === 'Romain';
    return `<div style="display:flex;align-items:center;gap:.75rem;background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:.75rem 1rem">
      <span style="width:10px;height:10px;border-radius:50%;background:${color};flex-shrink:0"></span>
      <span style="font-weight:600;color:${color}">${l.person_name}</span>
      <span style="color:var(--text);flex:1">${date}</span>
      ${isRomain ? `
        <button onclick="approveLeave('${l.id}')" style="background:var(--success);color:#000;border:none;border-radius:6px;padding:4px 12px;cursor:pointer;font-size:.8rem;font-weight:600">✓ Valider</button>
        <button onclick="rejectLeave('${l.id}')" style="background:var(--danger);color:#fff;border:none;border-radius:6px;padding:4px 12px;cursor:pointer;font-size:.8rem">✕ Refuser</button>
      ` : '<span style="font-size:.8rem;color:var(--gold)">En attente de validation</span>'}
    </div>`;
  }).join('');
}

function renderLeaveCalendar() {
  const container = document.getElementById('leaves-calendar');
  if (!container) return;

  const year = leaveViewDate.getFullYear();
  const month = leaveViewDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startDow = (firstDay.getDay() + 6) % 7; // lundi = 0

  const days = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

  // Index leaves by date
  const leaveByDate = {};
  allLeaves.forEach(l => {
    if (!leaveByDate[l.leave_date]) leaveByDate[l.leave_date] = [];
    leaveByDate[l.leave_date].push(l);
  });

  const monthLabel = leaveViewDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  let html = `
  <div style="display:flex;align-items:center;justify-content:center;gap:16px;margin-bottom:16px">
    <button onclick="leavePrevMonth()" style="background:var(--bg3);border:1px solid var(--border);color:var(--text1);width:36px;height:36px;border-radius:8px;font-size:1.2rem;cursor:pointer;display:flex;align-items:center;justify-content:center">‹</button>
    <span style="font-weight:700;font-size:1rem;min-width:160px;text-align:center;text-transform:capitalize">${monthLabel}</span>
    <button onclick="leaveNextMonth()" style="background:var(--bg3);border:1px solid var(--border);color:var(--text1);width:36px;height:36px;border-radius:8px;font-size:1.2rem;cursor:pointer;display:flex;align-items:center;justify-content:center">›</button>
  </div>
  <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-bottom:4px">
    ${days.map(d => `<div style="text-align:center;font-size:.75rem;font-weight:600;color:var(--text2);padding:4px">${d}</div>`).join('')}
  </div><div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px">`;

  // Cellules vides avant le premier jour
  for (let i = 0; i < startDow; i++) {
    html += `<div style="min-height:72px"></div>`;
  }

  const today = new Date().toISOString().slice(0, 10);

  for (let d = 1; d <= lastDay.getDate(); d++) {
    const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dow = (new Date(year, month, d).getDay() + 6) % 7;
    const isWeekend = dow >= 5;
    const isToday = dateStr === today;
    const isPast = dateStr < today;
    const leavesOnDay = leaveByDate[dateStr] || [];
    const myLeave = leavesOnDay.find(l => l.person_name === currentUserName);

    let cellStyle = `min-height:72px;border-radius:8px;padding:4px;position:relative;cursor:pointer;`;
    cellStyle += `background:${isWeekend ? 'var(--bg)' : 'var(--bg3)'};`;
    if (isToday) cellStyle += 'border:2px solid var(--gold);';
    if (isPast) cellStyle += 'opacity:.7;';

    const clickAttr = `onclick="requestLeaveDay('${dateStr}')"`;

    const evtsOnDay = leaveEvents.filter(e => e.event_date === dateStr);
    html += `<div style="${cellStyle}" ${clickAttr}>
      <div style="font-size:.8rem;font-weight:${isToday?'700':'400'};color:${isToday?'var(--gold)':'var(--text2)'};margin-bottom:3px">${d}</div>
      ${evtsOnDay.map(e => `<div style="background:rgba(245,197,24,.16);border:1px solid rgba(245,197,24,.55);color:var(--gold);border-radius:4px;padding:1px 5px;font-size:.66rem;font-weight:700;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="Événement : ${(e.name||'').replace(/"/g,'&quot;')}">🎪 ${e.name}</div>`).join('')}
      ${leavesOnDay.map(l => {
        const typeIcons = { maladie:'🤒', formation:'📚', bureau:'🏢', ferie:'🎌', evenement:'🎉', conge:'🏖' };
        const personHex = LEAVE_COLORS_HEX[l.person_name] || '#888';
        // Congé = jaune, maladie = rouge (demande Romain 23/08/2026)
        const typeOverride = { conge:'#F5C518', maladie:'#E53935', formation:'#9B59B6' };
        const bg = typeOverride[l.leave_type] || personHex;
        const icon = typeIcons[l.leave_type] || '🏖';
        const textColor = (bg === '#F5C518') ? '#000' : '#fff';
        return `<div style="background:${bg};border-radius:4px;padding:1px 5px;font-size:.68rem;font-weight:600;color:${textColor};margin-bottom:2px;opacity:${l.status==='pending'?'0.6':'1'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${l.person_name} ${icon}${l.hours?` · ${l.hours}h`:''}${l.status==='pending'?' (attente)':''}">
          ${icon} ${l.person_name}${l.hours ? ` <span style="opacity:.8">${l.hours}h</span>` : ''}${l.status==='pending'?' ⏳':''}
        </div>`;
      }).join('')}
    </div>`;
  }

  html += '</div>';
  container.innerHTML = html;
}

async function requestLeaveDay(dateStr) {
  const existing = allLeaves.find(l => l.person_name === currentUserName && l.leave_date === dateStr);
  if (existing) {
    if (!confirm(`Annuler le ${existing.leave_type === 'maladie' ? 'congé maladie' : 'congé'} du ${new Date(dateStr).toLocaleDateString('fr-FR')} ?`)) return;
    await sb.from('leaves').delete().eq('id', existing.id);
    showToast('Congé annulé');
    await loadAndRenderLeaves();
    return;
  }
  const dateLabel = new Date(dateStr + 'T00:00:00').toLocaleDateString('fr-FR', { weekday:'long', day:'numeric', month:'long' });

  // Popup étape 1 : choix du type
  const leaveType = await new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center';
    overlay.innerHTML = `
      <div style="background:var(--bg2);border:1px solid var(--border);border-radius:16px;padding:24px;width:300px;text-align:center">
        <div style="font-size:1rem;font-weight:700;margin-bottom:6px">📅 ${dateLabel}</div>
        <div style="font-size:.85rem;color:var(--text2);margin-bottom:20px">Quel type d'absence ?</div>
        <div style="display:flex;flex-direction:column;gap:10px">
          <button id="lchoice-conge" style="background:var(--gold);color:#000;border:none;border-radius:10px;padding:12px;font-size:.95rem;font-weight:700;cursor:pointer">🏖 Congé</button>
          <button id="lchoice-maladie" style="background:#E53935;color:#fff;border:none;border-radius:10px;padding:12px;font-size:.95rem;font-weight:700;cursor:pointer">🤒 Maladie</button>
          <button id="lchoice-formation" style="background:#9B59B6;color:#fff;border:none;border-radius:10px;padding:12px;font-size:.95rem;font-weight:700;cursor:pointer">📚 Formation</button>
          <button id="lchoice-bureau" style="background:#4CAF50;color:#fff;border:none;border-radius:10px;padding:12px;font-size:.95rem;font-weight:700;cursor:pointer">🏢 Bureau</button>
          <button id="lchoice-evenement" style="background:#FF6B9D;color:#fff;border:none;border-radius:10px;padding:12px;font-size:.95rem;font-weight:700;cursor:pointer">🎉 Événement</button>
          <button id="lchoice-cancel" style="background:var(--bg3);color:var(--text2);border:none;border-radius:10px;padding:10px;font-size:.85rem;cursor:pointer">Annuler</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const cleanup = (val) => { document.body.removeChild(overlay); resolve(val); };
    overlay.querySelector('#lchoice-conge').onclick = () => cleanup('conge');
    overlay.querySelector('#lchoice-maladie').onclick = () => cleanup('maladie');
    overlay.querySelector('#lchoice-formation').onclick = () => cleanup('formation');
    overlay.querySelector('#lchoice-bureau').onclick = () => cleanup('bureau');
    overlay.querySelector('#lchoice-evenement').onclick = () => cleanup('evenement');
    overlay.querySelector('#lchoice-cancel').onclick = () => cleanup(null);
  });
  if (!leaveType) return;

  // Popup étape 2 : nombre d'heures
  const typeLabels = { conge:'Congé', maladie:'Maladie', formation:'Formation', bureau:'Bureau', evenement:'Événement' };
  const typeColors = { conge:'var(--gold)', maladie:'#E53935', formation:'#9B59B6', bureau:'#4CAF50', evenement:'#FF6B9D' };
  const hours = await new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center';
    overlay.innerHTML = `
      <div style="background:var(--bg2);border:1px solid var(--border);border-radius:16px;padding:24px;width:300px;text-align:center">
        <div style="font-size:1rem;font-weight:700;margin-bottom:4px">⏱ Nombre d'heures</div>
        <div style="font-size:.85rem;color:var(--text2);margin-bottom:16px">${typeLabels[leaveType]} · ${dateLabel}</div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:16px">
          ${[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16].map(h => `<button onclick="this.closest('.hours-popup').dataset.val='${h}';this.closest('.hours-popup').querySelectorAll('button.hbtn').forEach(b=>b.style.background='var(--bg3)');this.style.background='${typeColors[leaveType]}';this.style.color='${leaveType==='conge'?'#000':'#fff'}'" class="hbtn" style="background:var(--bg3);border:none;border-radius:8px;padding:10px;font-size:.9rem;font-weight:700;cursor:pointer;color:var(--text1)">${h}h</button>`).join('')}
        </div>
        <input id="hours-custom" type="number" min="0.5" max="24" step="0.5" placeholder="Autre..." style="width:100%;background:var(--bg3);border:1px solid var(--border);border-radius:8px;padding:10px;color:var(--text1);font-size:.9rem;margin-bottom:12px;box-sizing:border-box;text-align:center">
        <div style="display:flex;gap:8px">
          <button id="hours-cancel" style="flex:1;background:var(--bg3);color:var(--text2);border:none;border-radius:8px;padding:10px;cursor:pointer">Annuler</button>
          <button id="hours-ok" style="flex:2;background:${typeColors[leaveType]};color:${leaveType==='conge'?'#000':'#fff'};border:none;border-radius:8px;padding:10px;font-weight:700;cursor:pointer">Confirmer</button>
        </div>
      </div>`;
    const inner = overlay.querySelector('div > div');
    inner.classList.add('hours-popup');
    document.body.appendChild(overlay);
    overlay.querySelector('#hours-ok').onclick = () => {
      const selected = parseFloat(inner.dataset.val || overlay.querySelector('#hours-custom').value);
      document.body.removeChild(overlay);
      resolve(isNaN(selected) ? null : selected);
    };
    overlay.querySelector('#hours-cancel').onclick = () => { document.body.removeChild(overlay); resolve(null); };
  });
  if (!hours) return;

  const { error } = await sb.from('leaves').insert({
    person_name: currentUserName,
    leave_date: dateStr,
    leave_type: leaveType,
    hours: hours,
    // Seuls les CONGÉS demandent la validation de Romain ; maladie, formation,
    // bureau, événement… sont enregistrés directement (demande Romain 18/08/2026)
    status: (currentUserName === 'Romain' || leaveType !== 'conge') ? 'approved' : 'pending'
  });
  if (error) { showToast('Erreur : ' + error.message); return; }

  // Notification pour Romain — uniquement pour une demande de congé
  if (currentUserName !== 'Romain' && leaveType === 'conge') {
    // try/catch : le client Supabase n'a pas de .catch() (il plantait ici et bloquait la demande, 25/11/2026)
    try {
      await sb.from('notifications').insert({
        type: 'leave_request',
        title: `Congé demandé par ${currentUserName}`,
        message: `${currentUserName} demande un congé le ${dateLabel}`,
        read: false
      });
    } catch (e) { /* la notification est un bonus : on ne bloque pas la demande */ }
  }

  showToast((currentUserName !== 'Romain' && leaveType === 'conge') ? 'Demande envoyée à Romain ✓' : `${typeLabels[leaveType]} enregistré ✓`);
  await loadAndRenderLeaves();
}

async function approveLeave(id) {
  await sb.from('leaves').update({ status: 'approved', approved_at: new Date() }).eq('id', id);
  showToast('Congé validé ✓');
  await loadAndRenderLeaves();
}

async function rejectLeave(id) {
  if (!confirm('Refuser ce congé ?')) return;
  await sb.from('leaves').delete().eq('id', id);
  showToast('Congé refusé');
  await loadAndRenderLeaves();
}

// =============================================
// SUIVI FLORA
// =============================================
let floraViewDate = new Date();

const FLORA_DAY_TYPES = {
  bureau:    { label: '🏢 Bureau',       color: '#4A9EFF' },
  terrain:   { label: '🏕 Terrain',      color: '#F5C518' },
  formation: { label: '📚 Formation',    color: '#9B59B6' },
  ferie:     { label: '🎉 Férié',        color: '#4CAF50' },
  conge:     { label: '🏖 Congé',        color: '#FF6B9D' },
  fermeture: { label: '🔒 Ferm. agence', color: '#FF9800' },
};

async function loadAndRenderFlora() {
  const y = floraViewDate.getFullYear();
  const m = floraViewDate.getMonth();
  const label = document.getElementById('flora-month-label');
  if (label) label.textContent = floraViewDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

  const from = `${y}-${String(m+1).padStart(2,'0')}-01`;
  const to   = `${y}-${String(m+1).padStart(2,'0')}-${new Date(y,m+1,0).getDate()}`;

  const { data } = await sb.from('flora_timesheet').select('*').gte('date', from).lte('date', to);
  const byDate = {};
  (data || []).forEach(r => { byDate[r.date] = r; });

  renderFloraTable(y, m, byDate);
  await renderFloraMonthlySummary();
}

async function renderFloraMonthlySummary() {
  const container = document.getElementById('flora-summary');
  if (!container) return;
  const { data } = await sb.from('flora_timesheet').select('*').order('date');
  if (!data || !data.length) return;

  // Grouper par mois
  const byMonth = {};
  data.forEach(r => {
    const key = r.date.slice(0,7); // YYYY-MM
    if (!byMonth[key]) byMonth[key] = [];
    byMonth[key].push(r);
  });

  const MNAMES = ['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'];
  let html = '<table class="data-table" style="min-width:600px"><thead><tr><th>Mois</th><th>Heures</th><th>H. supp</th><th>Congés</th><th>Ind. km</th><th>Jours Bureau</th><th>Jours Terrain</th><th>Jours Formation</th></tr></thead><tbody>';

  let totH=0,totE=0,totC=0,totK=0;
  Object.keys(byMonth).sort().forEach(key => {
    const rows = byMonth[key];
    const h   = rows.reduce((s,r)=>s+(parseFloat(r.hours)||0),0);
    const e   = rows.reduce((s,r)=>s+(parseFloat(r.extra_hours)||0),0);
    const c   = rows.reduce((s,r)=>s+(parseFloat(r.leave_days)||0),0);
    const k   = rows.reduce((s,r)=>s+(parseFloat(r.km_indemnity)||0),0);
    const nBureau    = rows.filter(r=>r.day_type==='bureau').length;
    const nTerrain   = rows.filter(r=>r.day_type==='terrain').length;
    const nFormation = rows.filter(r=>r.day_type==='formation').length;
    totH+=h; totE+=e; totC+=c; totK+=k;
    const [yr,mo] = key.split('-');
    html += `<tr>
      <td><strong>${MNAMES[parseInt(mo)-1]} ${yr}</strong></td>
      <td style="color:var(--color-flora);font-weight:600">${h.toFixed(1)}h</td>
      <td style="color:var(--gold)">${e>0?'+'+e.toFixed(1)+'h':'—'}</td>
      <td style="color:#4A9EFF">${c>0?c+'j':'—'}</td>
      <td style="color:#9B59B6">${k>0?k.toLocaleString('fr-FR')+' €':'—'}</td>
      <td>${nBureau||'—'}</td>
      <td>${nTerrain||'—'}</td>
      <td>${nFormation||'—'}</td>
    </tr>`;
  });

  html += `<tr style="font-weight:700;border-top:2px solid var(--border);background:var(--bg3)">
    <td>TOTAL</td>
    <td style="color:var(--color-flora)">${totH.toFixed(1)}h</td>
    <td style="color:var(--gold)">${totE>0?'+'+totE.toFixed(1)+'h':'—'}</td>
    <td style="color:#4A9EFF">${totC>0?totC+'j':'—'}</td>
    <td style="color:#9B59B6">${totK>0?totK.toLocaleString('fr-FR')+' €':'—'}</td>
    <td></td><td></td><td></td>
  </tr></tbody></table>`;
  container.innerHTML = html;
}

function renderFloraTable(year, month, byDate) {
  const tbody = document.getElementById('flora-tbody');
  if (!tbody) return;

  const daysInMonth = new Date(year, month+1, 0).getDate();
  const dayNames = ['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'];
  const monthNames = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

  let html = '';
  let totalHours = 0, totalExtra = 0, totalConge = 0, totalKm = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dow = new Date(year, month, d).getDay();
    const isWeekend = dow === 0 || dow === 6;
    const r = byDate[dateStr];

    const dayType = r?.day_type || (isWeekend ? 'repos' : null);
    const cfg = FLORA_DAY_TYPES[dayType] || {};
    const rowBg = isWeekend ? 'background:var(--bg2)' : '';
    const hours = r?.hours || '';
    const extra = r?.extra_hours || '';
    const conge = r?.leave_days || '';
    const km = r?.km_indemnity || '';

    if (hours) totalHours += parseFloat(hours);
    if (extra) totalExtra += parseFloat(extra);
    if (conge) totalConge += parseFloat(conge);
    if (km) totalKm += parseFloat(km);

    html += `<tr style="${rowBg};cursor:pointer" onclick="openFloraDay('${dateStr}')">
      <td style="font-weight:600;color:${isWeekend?'var(--text3)':'var(--text)'}">${dayNames[dow]} ${d}</td>
      <td>${cfg.label ? `<span style="color:${cfg.color};font-weight:600">${cfg.label}</span>` : '<span style="color:var(--text3)">—</span>'}</td>
      <td>${hours ? hours + 'h' : '—'}</td>
      <td>${extra ? '<span style="color:var(--gold)">+'+extra+'h</span>' : '—'}</td>
      <td>${conge ? '<span style="color:var(--color-flora)">'+conge+'j</span>' : '—'}</td>
      <td style="text-align:center">${r?.agency_closed ? '🔒' : '—'}</td>
      <td style="font-size:.8rem;color:var(--text2)">${r?.trips || '—'}</td>
      <td>${km ? km.toLocaleString('fr-FR')+'€' : '—'}</td>
      <td style="font-size:.8rem;color:var(--text2)">${r?.external_service || '—'}</td>
      <td style="font-size:.8rem;color:var(--text2);max-width:160px">${r?.notes || '—'}</td>
    </tr>`;
  }

  // Ligne total
  html += `<tr style="font-weight:700;border-top:2px solid var(--border);background:var(--bg3)">
    <td>TOTAL</td>
    <td></td>
    <td style="color:var(--color-flora)">${totalHours.toFixed(1)}h</td>
    <td style="color:var(--gold)">${totalExtra > 0 ? '+'+totalExtra.toFixed(1)+'h' : '—'}</td>
    <td style="color:#4A9EFF">${totalConge > 0 ? totalConge+'j' : '—'}</td>
    <td></td><td></td>
    <td style="color:#9B59B6">${totalKm > 0 ? totalKm.toLocaleString('fr-FR')+'€' : '—'}</td>
    <td></td><td></td>
  </tr>`;

  tbody.innerHTML = html;

  // KPIs
  const h = id => document.getElementById(id);
  if (h('fkpi-hours')) h('fkpi-hours').textContent = totalHours.toFixed(1) + 'h';
  if (h('fkpi-extra')) h('fkpi-extra').textContent = totalExtra > 0 ? '+' + totalExtra.toFixed(1) + 'h' : '0h';
  if (h('fkpi-conge')) h('fkpi-conge').textContent = totalConge + 'j';
  if (h('fkpi-km')) h('fkpi-km').textContent = totalKm.toLocaleString('fr-FR') + ' €';
}

function floraNav(dir) {
  floraViewDate = new Date(floraViewDate.getFullYear(), floraViewDate.getMonth() + dir, 1);
  loadAndRenderFlora();
}

function openFloraDay(dateStr) {
  const form = document.getElementById('form-floraDay');
  if (!form) return;
  form.reset();
  form.querySelector('[name=date]').value = dateStr;
  const d = new Date(dateStr + 'T00:00:00');
  document.getElementById('flora-modal-title').textContent =
    d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  // Pré-remplir si données existantes
  sb.from('flora_timesheet').select('*').eq('date', dateStr).single().then(({ data: r }) => {
    if (!r) return;
    form.querySelector('[name=day_type]').value = r.day_type || 'bureau';
    form.querySelector('[name=hours]').value = r.hours || '';
    form.querySelector('[name=extra_hours]').value = r.extra_hours || '';
    form.querySelector('[name=leave_days]').value = r.leave_days || '';
    form.querySelector('[name=trips]').value = r.trips || '';
    form.querySelector('[name=km_indemnity]').value = r.km_indemnity || '';
    form.querySelector('[name=external_service]').value = r.external_service || '';
    form.querySelector('[name=notes]').value = r.notes || '';
  });
  openModal('floraDay');
}

async function saveFloraDay(e) {
  e.preventDefault();
  const form = e.target;
  const dateStr = form.querySelector('[name=date]').value;
  const data = {
    date: dateStr,
    day_type: form.querySelector('[name=day_type]').value,
    hours: parseFloat(form.querySelector('[name=hours]').value) || null,
    extra_hours: parseFloat(form.querySelector('[name=extra_hours]').value) || 0,
    leave_days: parseFloat(form.querySelector('[name=leave_days]').value) || 0,
    trips: form.querySelector('[name=trips]').value || null,
    km_indemnity: parseFloat(form.querySelector('[name=km_indemnity]').value) || 0,
    external_service: form.querySelector('[name=external_service]').value || null,
    notes: form.querySelector('[name=notes]').value || null,
  };
  const { error } = await sb.from('flora_timesheet').upsert([data], { onConflict: 'date' });
  if (error) { showToast('Erreur : ' + error.message); return; }
  showToast('Enregistré ✓');
  closeModal('floraDay');
  await loadAndRenderFlora();
}

// =============================================
// CHARGES
// =============================================

const MOIS_LABELS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

let _chargesMonthly = [];
let _chargesFixes = [];
let _chargesVarsItems = [];

let _banqueTx = [];
let _banqueFactures = [];

async function loadCharges() {
  const annee = parseInt(document.getElementById('charges-year-sel')?.value || 2026);
  const [rm, rf, rv, rb, rfin, rfac] = await Promise.all([
    sb.from('charges_monthly').select('*').eq('year', annee).order('month'),
    sb.from('charges_fixes').select('*').eq('actif', true).order('categorie').order('label'),
    sb.from('charges_variables_items').select('*').eq('actif', true).order('categorie').order('label'),
    selectTout(() => sb.from('banque_transactions').select('*').eq('annee', annee).order('date_op', { ascending: false }).order('transaction_id')),
    sb.from('finance_monthly').select('*').eq('year', annee),
    sb.from('banque_factures').select('*').eq('annee', annee).order('date_emission', { ascending: false })
  ]);
  if (rf.error) console.error('charges_fixes error:', rf.error);
  if (rv.error) console.error('charges_variables_items error:', rv.error);
  _chargesMonthly = rm.data || [];
  _chargesFixes = rf.data || [];
  _chargesVarsItems = rv.data || [];
  _banqueTx = rb.data || [];
  _banqueFactures = rfac.data || [];
  const warn = document.getElementById('banque-setup-warning');
  if (warn) warn.style.display = (rb.error && rb.error.code === 'PGRST205') ? 'block' : 'none';
  renderBanqueMonthly(annee, rfin.data || []);
  renderChargesFamilles(annee);
  renderChargesMonthly(annee);
  renderChargesFixesDetail();
  renderChargesVarsDetail();
}

// ===== RÉEL BANCAIRE (import Qonto) =====

// Familles de charges considérées comme fixes/récurrentes (badge dans le tableau par famille)
const FAMILLES_FIXES = ['Abonnements & outils', 'Assurances', 'Ménage', 'Comptable & conseils', 'Frais bancaires', 'Cotisations & retraite', 'Loyer'];

// Catégorisation automatique v2 (familles validées avec Romain le 15/08/2026 — même logique que la recatégorisation SQL)
function categoriserTransaction(nom, catQonto, methode, credit, reference, debit) {
  const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const n = norm(nom), c = norm(catQonto), ref = norm(reference);
  const d = Math.round(parseFloat(debit) || 0);
  if (credit && credit > 0) return 'Encaissements';
  if (['DGFIP', 'DIRECTION GENERALE DES FINANCES', 'SIE SAINT', 'SIE ST', 'TRESOR PUBLIC', 'SAISIE ADMINISTRATIVE'].some(k => n.includes(k))) return 'Impôts & TVA';
  if (n.includes('AFDAS')) return 'Cotisations & retraite';
  if (['CGSS', 'URSSAF'].some(k => n.includes(k)) || n === 'CRR') return 'Cotisations & retraite';
  if (n.includes('ROMAIN CAPDEPONT')) {
    // 50 % du loyer (825 €/mois sur 1 650 €) passe par la société, viré au compte perso de Romain
    if (ref.includes('LOYER') || d === 825) return 'Loyer';
    if (ref.includes('SALAIRE') || d === 1050) return 'Rémunération Romain';
    return 'Remboursements frais Romain';
  }
  // Propriétaires : Stéphane Nantille (depuis fin 2025, loyer 1 650 €) et Élise Benistant (avant, 1 400 €)
  if (n.includes('NANTIL') || n.includes('BENISTANT')) return 'Loyer';
  if (n.startsWith('SPOTIFY')) return 'Abonnements & outils';
  // Salariés : uniquement Ketsia (1 471,57 €) et Flora (1 112,05 € ; 955 € en 2025) — salaire si référence
  // ou montant de salaire, sinon remboursement de frais (kms, achats avancés). Marine/Titi/Gloria = prestataires.
  // + Gloria Gufflet (CDD depuis le 01/09/2026). Depuis octobre 2026 les montants varient (1 086, 1 139,
  // 1 162, 1 483, 1 580) et la référence est souvent « Envoye depuis Qonto » → tout virement ≥ 900 € = salaire.
  if (n.includes('LAW WAN CHUNG') || (n.includes('FLORA') && (n.includes('BOYER') || n.includes('PULLUP')))) {
    if (ref.includes('SALAIRE') || d >= 900 || [954, 955, 1112, 1113, 1450, 1471, 1472].includes(d)) return 'Salaires & équipe';
    return 'Remboursements frais équipe';
  }
  // Gloria : prestataire jusqu'en août 2026 (animations payées à la prestation), salariée depuis le 01/09
  if (n.includes('GUFFLET')) {
    if (ref.includes('SALAIRE') || d >= 900) return 'Salaires & équipe';
    if (ref.includes('KILO') || ref.includes('FRAIS') || ref.includes('REMBOURS')) return 'Remboursements frais équipe';
    return 'Artistes & prestataires';
  }
  // Marie-Mélinda Armoogum = traiteur des événements (barquettes, repas d'équipe sur prestation), pas un resto
  if (n.includes('ARMOOGUM')) return 'Artistes & prestataires';
  if (n.includes('PAPANGUE')) return 'Comptable & conseils';
  if (['APRIL', 'ALLIANZ', 'PRUDENCE CREOLE', 'GROUPAMA', 'GENERALI', 'AXA '].some(k => n.includes(k))) return 'Assurances';
  if (n.includes('MI DAOU')) return 'Ménage';
  if (['FREELANCERUN', 'STATION', 'TAMOIL', 'OSDA', 'ENGEN', 'VIVO ENERGY', 'TOTAL '].some(k => n.includes(k))) return 'Véhicules & carburant';
  // Monticket = cadeaux clients & équipe (précision Romain 16/08) ; Cyclone Pub = supports faits POUR des devis clients → matériel
  if (['EREFERER', 'GOOGLE ADS', 'REUSSIR SA PUBLICITE', 'META ', 'MONTICKET'].some(k => n.includes(k))) return 'Marketing & pub';
  // Petits restos/cafés/snacks identifiés avec Romain (16-17/08)
  if (['RAFAELLO', 'LUBISCA', 'MY KREP', 'BRIOCHE DOREE', 'ETE INDIEN', 'LRDP', 'TARO JAPANESE', 'STE DES BRASSERI', 'C MARKET'].some(k => n.includes(k))) return 'Repas & courses';
  if (['HOSTINGER', 'APPLE.COM', 'ANTHROPIC', 'TELCO', 'MACOMPTA', 'AQUA SERVICE', 'NETLIFY', 'GOOGLE', 'MICROSOFT', 'ADOBE', 'CANVA', 'SUMUP *', 'UBER'].some(k => n.includes(k))) return 'Abonnements & outils';
  if (n === 'QONTO' || c.includes('BANCAIRES') || methode === "Frais d'abonnement") return 'Frais bancaires';
  if (['NOBEL APPRO', 'IMPRIMERIE 3.0', 'DIGI LOGISTIC', 'MOUSTACHERIE', 'WORLD IS LIGHT', 'CENTRAKOR', 'HYPER CK', 'LECLERC', 'LEADER PRICE', 'RUN MARKET', 'FOIRFOUILL', 'FOIR FOUILLE', 'INTERSPORT', 'BUREAU VALLEE', 'FIGISUD', 'CYCLONE PUB', 'CENTRE COMMERCIA', 'DEVRED', 'AMAZON', 'STARJOUET', 'H S U PITON'].some(k => n.includes(k)) || n.startsWith('BV ') || n === 'AGENCE') return 'Achats & matériel événements';
  if (c.includes('NOURRITURE')) return 'Repas & courses';
  if (c.includes('IMPOTS')) return 'Impôts & TVA';
  if (c.includes('TRAVEL')) return 'Véhicules & carburant';
  if (c.includes('TECHNOLOGIES')) return 'Abonnements & outils';
  if (c.includes('MARKETING')) return 'Marketing & pub';
  if (methode === 'Transférer' || methode === 'Virement' || c.includes('PERSONNEL')) return 'Artistes & prestataires';
  if (c.includes('OPERATIONNELLES') || c.includes('ADMINISTRATIVES')) return 'Achats & matériel événements';
  return 'Autres';
}

// Tableau « Charges par famille » : lignes = familles, colonnes = mois avec données, + moyenne mensuelle
function renderChargesFamilles(annee) {
  const wrap = document.getElementById('familles-wrap');
  if (!wrap) return;
  const debits = _banqueTx.filter(t => parseFloat(t.debit) > 0);
  if (!debits.length) { wrap.style.display = 'none'; return; }
  wrap.style.display = 'block';

  const moisPresents = [...new Set(debits.map(t => t.mois))].sort((a, b) => a - b);
  const fams = {};
  debits.forEach(t => {
    const f = t.categorie || 'Autres';
    if (!fams[f]) fams[f] = { total: 0, parMois: {} };
    const d = parseFloat(t.debit) || 0;
    fams[f].total += d;
    fams[f].parMois[t.mois] = (fams[f].parMois[t.mois] || 0) + d;
  });
  const famsSorted = Object.entries(fams).sort((a, b) => b[1].total - a[1].total);
  const fmtE = v => v ? Math.round(v).toLocaleString('fr-FR') + ' €' : '<span style="color:var(--text3)">—</span>';

  document.getElementById('familles-thead').innerHTML = `<tr>
    <th>Famille</th>
    ${moisPresents.map(m => `<th>${MOIS_LABELS[m-1].slice(0,4)}.</th>`).join('')}
    <th style="color:var(--gold)">Total</th>
    <th style="color:var(--gold)">Moy./mois</th>
  </tr>`;

  let totGlobal = 0;
  document.getElementById('familles-tbody').innerHTML = famsSorted.map(([f, d]) => {
    totGlobal += d.total;
    const fixe = FAMILLES_FIXES.includes(f);
    return `<tr>
      <td style="font-weight:600;white-space:nowrap">${f} ${fixe ? '<span style="font-size:.65rem;background:rgba(74,158,255,.18);color:#4A9EFF;border-radius:6px;padding:1px 7px;vertical-align:middle">fixe</span>' : ''}</td>
      ${moisPresents.map(m => `<td>${fmtE(d.parMois[m])}</td>`).join('')}
      <td style="font-weight:700">${fmtE(d.total)}</td>
      <td style="color:var(--gold);font-weight:700">${fmtE(d.total / moisPresents.length)}</td>
    </tr>`;
  }).join('');

  document.getElementById('familles-tfoot').innerHTML = `<tr style="font-weight:700;border-top:2px solid var(--border)">
    <td>TOTAL</td>
    ${moisPresents.map(m => `<td>${fmtE(famsSorted.reduce((s, [, d]) => s + (d.parMois[m] || 0), 0))}</td>`).join('')}
    <td>${fmtE(totGlobal)}</td>
    <td style="color:var(--gold)">${fmtE(totGlobal / moisPresents.length)}</td>
  </tr>`;
}

function renderBanqueMonthly(annee, finRows) {
  const tbody = document.getElementById('banque-monthly-tbody');
  if (!tbody) return;
  // CA facturé officiel = factures Qonto (hors annulées) ; à défaut, l'ancien chiffre saisi (finance_monthly)
  const caByMonth = {};
  (finRows || []).forEach(r => { caByMonth[r.month] = parseFloat(r.ca) || 0; });
  const facByMonth = {};
  _banqueFactures.forEach(f => {
    if (f.statut === 'canceled') return;
    facByMonth[f.mois] = (facByMonth[f.mois] || 0) + (parseFloat(f.ht) || 0);
  });
  Object.keys(facByMonth).forEach(m => { caByMonth[m] = facByMonth[m]; });

  const byMonth = {};
  _banqueTx.forEach(t => {
    if (!byMonth[t.mois]) byMonth[t.mois] = { in: 0, out: 0 };
    byMonth[t.mois].in += parseFloat(t.credit) || 0;
    byMonth[t.mois].out += parseFloat(t.debit) || 0;
  });

  let totIn = 0, totOut = 0, totCa = 0, nbMois = 0;
  let html = '';
  for (let m = 1; m <= 12; m++) {
    const d = byMonth[m];
    const ca = caByMonth[m] || 0;
    if (!d && !ca) continue;
    const inM = d ? d.in : 0, outM = d ? d.out : 0;
    const net = inM - outM;
    if (d) { totIn += inM; totOut += outM; nbMois++; }
    totCa += ca;
    html += `<tr style="cursor:${d ? 'pointer' : 'default'}" ${d ? `onclick="showBanqueMois(${annee},${m})"` : ''}>
      <td style="font-weight:600">${MOIS_LABELS[m-1]} ${d ? '<span style="font-size:.7rem;color:var(--gold);opacity:.7">▶</span>' : ''}</td>
      <td style="color:#4CAF50;font-weight:700">${d ? Math.round(inM).toLocaleString('fr-FR') + ' €' : '—'}</td>
      <td style="color:#f44336;font-weight:700">${d ? Math.round(outM).toLocaleString('fr-FR') + ' €' : '—'}</td>
      <td style="font-weight:700;color:${net >= 0 ? '#4CAF50' : '#f44336'}">${d ? (net >= 0 ? '+' : '') + Math.round(net).toLocaleString('fr-FR') + ' €' : '—'}</td>
      <td style="color:var(--gold);font-weight:700">${ca ? Math.round(ca).toLocaleString('fr-FR') + ' €' : '—'}</td>
    </tr>`;
  }
  tbody.innerHTML = html || `<tr><td colspan="5" style="text-align:center;color:var(--text2);padding:1.2rem">Aucune opération bancaire pour ${annee}. Utilise le bouton « 📥 Importer un export Qonto » en haut.</td></tr>`;

  const el = id => document.getElementById(id);
  const totNet = totIn - totOut;
  if (el('banque-annual-in')) el('banque-annual-in').textContent = totIn ? Math.round(totIn).toLocaleString('fr-FR') + ' €' : '—';
  if (el('banque-annual-out')) el('banque-annual-out').textContent = totOut ? Math.round(totOut).toLocaleString('fr-FR') + ' €' : '—';
  if (el('banque-annual-net')) {
    el('banque-annual-net').textContent = (totIn || totOut) ? (totNet >= 0 ? '+' : '') + Math.round(totNet).toLocaleString('fr-FR') + ' €' : '—';
    el('banque-annual-net').style.color = totNet >= 0 ? '#4CAF50' : '#f44336';
  }
  if (el('banque-annual-ca')) el('banque-annual-ca').textContent = totCa ? Math.round(totCa).toLocaleString('fr-FR') + ' €' : '—';

  const kpis = document.getElementById('banque-kpis');
  if (kpis) {
    kpis.style.display = _banqueTx.length ? 'grid' : 'none';
    if (el('banque-kpi-in')) el('banque-kpi-in').textContent = Math.round(totIn).toLocaleString('fr-FR') + ' €';
    if (el('banque-kpi-out')) el('banque-kpi-out').textContent = Math.round(totOut).toLocaleString('fr-FR') + ' €';
    if (el('banque-kpi-net')) {
      el('banque-kpi-net').textContent = (totNet >= 0 ? '+' : '') + Math.round(totNet).toLocaleString('fr-FR') + ' €';
      el('banque-kpi-net').style.color = totNet >= 0 ? '#4CAF50' : '#f44336';
    }
    if (el('banque-kpi-avg')) el('banque-kpi-avg').textContent = nbMois ? Math.round(totOut / nbMois).toLocaleString('fr-FR') + ' €' : '—';
  }
}

function showBanqueMois(annee, mois) {
  const card = document.getElementById('banque-detail-card');
  if (!card) return;
  const txs = _banqueTx.filter(t => t.mois === mois);
  document.getElementById('banque-detail-title').textContent = `🔍 ${MOIS_LABELS[mois-1]} ${annee} — ${txs.length} opérations`;

  // Répartition des sorties par catégorie
  const cats = {};
  let totOut = 0;
  txs.forEach(t => {
    const deb = parseFloat(t.debit) || 0;
    if (!deb) return;
    totOut += deb;
    cats[t.categorie || 'Autres'] = (cats[t.categorie || 'Autres'] || 0) + deb;
  });
  const catsSorted = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  document.getElementById('banque-detail-cats').innerHTML = catsSorted.map(([cat, sum]) => {
    const pct = totOut ? Math.round((sum / totOut) * 100) : 0;
    return `<div style="background:var(--bg3);border-radius:10px;padding:10px 14px">
      <div style="display:flex;justify-content:space-between;font-size:.85rem;margin-bottom:6px">
        <span>${cat}</span><strong style="color:#f44336">${Math.round(sum).toLocaleString('fr-FR')} €</strong>
      </div>
      <div style="background:var(--bg2);border-radius:4px;height:6px;overflow:hidden">
        <div style="background:var(--gold);height:100%;width:${pct}%"></div>
      </div>
      <div style="font-size:.7rem;color:var(--text2);margin-top:4px">${pct}% des sorties</div>
    </div>`;
  }).join('') || '<p style="color:var(--text2)">Aucune sortie ce mois-ci.</p>';

  // Factures émises ce mois-ci (CA officiel)
  const facs = _banqueFactures.filter(f => f.mois === mois);
  const facHtml = facs.length ? `
    <div style="font-weight:700;font-size:.85rem;margin:4px 0 6px">📄 Factures émises (${facs.filter(f => f.statut !== 'canceled').length})</div>
    ${facs.map(f => {
      const badge = f.statut === 'paid' ? '<span style="font-size:.7rem;background:rgba(76,175,80,.18);color:#4CAF50;border-radius:6px;padding:2px 8px">Payée</span>'
        : f.statut === 'canceled' ? '<span style="font-size:.7rem;background:var(--bg3);color:var(--text3);border-radius:6px;padding:2px 8px">Annulée</span>'
        : '<span style="font-size:.7rem;background:rgba(245,197,24,.18);color:var(--gold);border-radius:6px;padding:2px 8px">En attente</span>';
      return `<div style="display:flex;align-items:center;gap:10px;padding:6px 4px;border-bottom:1px solid var(--border);font-size:.85rem;${f.statut === 'canceled' ? 'opacity:.45' : ''}">
        <span style="color:var(--text2);min-width:86px">${f.numero}</span>
        <span style="flex:1">${f.client || '—'}</span>
        ${badge}
        <strong style="color:var(--gold);${f.statut === 'canceled' ? 'text-decoration:line-through' : ''}">${(parseFloat(f.ht) || 0).toLocaleString('fr-FR')} € HT</strong>
      </div>`;
    }).join('')}
    <div style="font-weight:700;font-size:.85rem;margin:14px 0 6px">🏦 Opérations bancaires (${txs.length})</div>` : '';

  // Liste des opérations
  document.getElementById('banque-detail-liste').innerHTML = facHtml + txs.map(t => {
    const deb = parseFloat(t.debit) || 0;
    const cred = parseFloat(t.credit) || 0;
    const montant = cred ? `<strong style="color:#4CAF50">+${cred.toLocaleString('fr-FR')} €</strong>` : `<strong style="color:#f44336">-${deb.toLocaleString('fr-FR')} €</strong>`;
    return `<div style="display:flex;align-items:center;gap:10px;padding:7px 4px;border-bottom:1px solid var(--border);font-size:.85rem">
      <span style="color:var(--text2);min-width:72px">${new Date(t.date_op).toLocaleDateString('fr-FR')}</span>
      <span style="flex:1">${t.libelle || '—'}</span>
      <span style="font-size:.72rem;background:var(--bg3);border-radius:6px;padding:2px 8px;color:var(--text2)">${t.categorie || 'Autres'}</span>
      ${montant}
    </div>`;
  }).join('');
  card.style.display = 'block';
  card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// Dates d'un export Qonto lu par SheetJS → « AAAA-MM-JJ ».
// ⚠️ Piège découvert le 09/09/2026 : sur un même fichier, SheetJS rend une partie des dates en
// texte (« 09-09-2026 10:08:03 ») et une autre en numéro de série Excel (46274.42). L'ancien code
// ne reconnaissait que le texte et ignorait silencieusement les autres : 1 404 opérations sur
// 3 271 (43 %) n'avaient jamais été importées, ce qui faussait tous les chiffres du Hub.
function dateQontoVersISO(v) {
  if (v == null || v === '') return null;
  const s = String(v);
  const jma = s.match(/^(\d{2})-(\d{2})-(\d{4})/);            // 09-09-2026 10:08:03
  if (jma) return `${jma[3]}-${jma[2]}-${jma[1]}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);            // 2026-09-09 ou 2026-09-09T08:25:51
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  if (typeof v === 'number' && isFinite(v) && v > 20000 && v < 80000) {  // numéro de série Excel
    if (window.XLSX && XLSX.SSF) {
      const d = XLSX.SSF.parse_date_code(v);
      if (d && d.y) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
    }
    const j = new Date(Math.round((v - 25569) * 86400000));      // repli sans SheetJS
    if (!isNaN(j)) return j.toISOString().slice(0, 10);
  }
  return null;
}

// Montants d'un export Qonto : « 1 234,56 » (virgule décimale française) comme « 1234.56 ».
function montantQonto(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v).replace(/[\s\u00A0]/g, '').replace(',', '.'));
  return isFinite(n) ? n : null;
}

// Import d'un export Qonto (.xls / .xlsx / .csv) directement dans le navigateur.
// Détecte tout seul le type de fichier : relevé bancaire (transactions) ou liste de factures.
async function importQontoFile(file) {
  if (!file) return;
  showToast('Lecture du fichier…');
  try {
    if (!window.XLSX) {
      await new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
        s.onload = res; s.onerror = () => rej(new Error('Impossible de charger le lecteur Excel'));
        document.head.appendChild(s);
      });
    }
    // ⚠️ raw: true est INDISPENSABLE (09/09/2026). Sans lui, SheetJS reformate les cellules selon la
    // locale : « 09-09-2026 10:08:03 » devient « 9/9/26 » (le filtre de date le rejetait et sautait
    // la ligne) et « 28,33 » devient 2 833 (virgule prise pour un séparateur de milliers). Les deux
    // ensemble ont fait perdre 1 404 opérations sur 3 271 et multiplié des montants par 100.
    // En brut, tout arrive en texte et c'est nous qui convertissons, en dessous.
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', FS: ';', codepage: 65001, raw: true });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null, raw: true });
    if (rows.length && rows[0]['Number'] !== undefined && rows[0]['Issue Date'] !== undefined) {
      return importQontoFactures(rows);
    }
    const ops = [];
    for (const r of rows) {
      const tid = r['Identifiant de transaction'];
      const dateStr = r["Date de l'opération (local)"] || r["Date de l'opération (UTC)"];
      if (!tid || typeof tid !== 'string' || dateStr == null || dateStr === '') continue;
      const iso = dateQontoVersISO(dateStr);
      if (!iso) continue;
      const debit = montantQonto(r['Débit']);
      const credit = montantQonto(r['Crédit']);
      ops.push({
        transaction_id: tid,
        date_op: iso,
        annee: parseInt(iso.slice(0, 4)),
        mois: parseInt(iso.slice(5, 7)),
        libelle: r['Nom de la contrepartie'] != null ? String(r['Nom de la contrepartie']) : null,
        debit, credit,
        categorie: categoriserTransaction(r['Nom de la contrepartie'], r['Catégorie de trésorerie'], r['Méthode de paiement'], credit, r['Référence'], debit),
        categorie_qonto: r['Catégorie de trésorerie'] || null,
        methode: r['Méthode de paiement'] || null,
        initiateur: r['Initiateur'] || null,
        reference: r['Référence'] != null && r['Référence'] !== '' ? String(r['Référence']) : null
      });
    }
    if (!ops.length) { showToast('Aucune opération reconnue — est-ce bien un export Qonto ?'); return; }
    const { count: avant } = await sb.from('banque_transactions').select('*', { count: 'exact', head: true });
    // ignoreDuplicates: false → un réimport CORRIGE les lignes déjà en base au lieu de les laisser
    // telles quelles. Indispensable le 09/09/2026 pour réparer les montants divisés/multipliés par
    // la lecture locale de SheetJS, et sans risque : l'export Qonto est la source de vérité et
    // aucune de ces colonnes n'est modifiable à la main dans le Hub.
    const { error } = await sb.from('banque_transactions').upsert(ops, { onConflict: 'transaction_id', ignoreDuplicates: false });
    if (error) {
      if (error.code === 'PGRST205') { showToast('⚠️ La table banque_transactions n\'existe pas encore dans Supabase'); const w = document.getElementById('banque-setup-warning'); if (w) w.style.display = 'block'; }
      else showToast('Erreur : ' + error.message);
      return;
    }
    // Anti-doublons : les opérations provisoires (ajoutées depuis un export simplifié sans
    // identifiant Qonto, transaction_id commençant par « manuel- ») sont remplacées par les
    // officielles du relevé → on les supprime sur la période couverte par le fichier importé.
    const datesOps = ops.map(o => o.date_op).sort();
    await sb.from('banque_transactions').delete().like('transaction_id', 'manuel-%')
      .gte('date_op', datesOps[0]).lte('date_op', datesOps[datesOps.length - 1]);
    const { count: apres } = await sb.from('banque_transactions').select('*', { count: 'exact', head: true });
    const ajoutees = (apres || 0) - (avant || 0);
    const deja = ops.length - ajoutees;
    showToast(`✓ ${ajoutees} opération${ajoutees > 1 ? 's' : ''} importée${ajoutees > 1 ? 's' : ''}${deja > 0 ? ` (${deja} déjà présente${deja > 1 ? 's' : ''})` : ''}`);
    // De nouveaux virements peuvent dater des paiements de factures → recalage des dates payee_le
    const recalees = await rapprocherDatesPaiement();
    if (recalees) showToast(`📌 ${recalees} date${recalees > 1 ? 's' : ''} de paiement recalée${recalees > 1 ? 's' : ''} sur les virements bancaires réels`);
    // Basculer sur l'année du fichier importé si besoin
    const sel = document.getElementById('charges-year-sel');
    if (sel && ops.length && !ops.some(o => o.annee === parseInt(sel.value))) sel.value = String(ops[0].annee);
    await loadCharges();
  } catch (e) {
    console.error(e);
    showToast('Erreur pendant l\'import : ' + e.message);
  }
}

// ---- Rapprochement des dates de paiement avec la banque (23/08/2026, validé avec Romain) ----
// La date « Paid At » de Qonto est celle du POINTAGE du statut, pas celle du virement. Après chaque
// import, cette fonction recale banque_factures.payee_le sur la date d'arrivée réelle du virement.
// Règles conservatrices — en cas de doute, on ne touche pas :
//  ① la référence du virement contient le numéro de facture (chiffres normalisés, ex 2025086)
//    → date du dernier virement correspondant (le solde) ;
//  ② un seul crédit au montant TTC exact (pas plus de 60 j avant l'émission de la facture, et nom
//    compatible ou à moins de 90 j de la date Qonto) ;
//  ③ sous-groupe de factures du même client pointées « payées » le même jour chez Qonto dont la somme
//    correspond exactement à UN virement — montants non ambigus (absents des autres factures du client).
// Une référence de virement cite-t-elle bien CETTE facture ?
// On compare les chiffres (« FACTURE 2026060 » doit matcher F-2026-060), mais on refuse quand la
// référence nomme explicitement un autre type de document : « ACOMPTE D-2026-060 » est un DEVIS,
// il porte les mêmes chiffres que la facture F-2026-060 d'un tout autre client (piège du 09/09/2026).
function refCiteFacture(reference, numero) {
  const s = String(reference ?? '').toUpperCase();
  const cle = String(numero).replace(/\D/g, '');
  if (cle.length < 6 || !s.replace(/\D/g, '').includes(cle)) return false;
  const lettreFacture = (String(numero).match(/[A-Za-z]/) || ['F'])[0].toUpperCase();
  const cite = s.match(/([A-Z])\s*-\s*\d{4}\s*-\s*\d+/);
  return !(cite && cite[1] !== lettreFacture);
}

async function rapprocherDatesPaiement() {
  const [rc, rf] = await Promise.all([
    selectTout(() => sb.from('banque_transactions').select('date_op,libelle,credit,reference').gt('credit', 0).order('transaction_id')),
    sb.from('banque_factures').select('numero,client,ttc,statut,payee_le,date_emission').eq('statut', 'paid')
  ]);
  const creds = (rc.data || []).map(c => ({ ...c, refnum: (c.reference || '').replace(/\D/g, '') }));
  const facs = rf.data || [];

  // Factures encore « impayées » dont le virement est en réalité arrivé (l'export factures est
  // toujours plus vieux que le relevé) : marquées payées si le match est certain — la référence
  // du virement cite le numéro, OU un crédit unique au montant TTC exact APRÈS l'émission ET dont
  // le nom du payeur recoupe celui du client (règle durcie le 23/08 : la F-2026-066 Mercialys 2 170 €
  // avait été confondue avec un virement Handi-Educ de 2 170,01 € antérieur à son émission).
  // Un faux positif serait recorrigé par le prochain export factures Qonto (les statuts officiels priment).
  const motsU = s => new Set((String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().match(/[A-Z]{4,}/g)) || []);
  const communU = (a, b) => [...a].some(x => b.has(x));
  const rUnp = await sb.from('banque_factures').select('numero,client,ttc,statut,date_emission').eq('statut', 'unpaid');
  let payees = 0;
  for (const f of (rUnp.data || [])) {
    // Garde-fou du 09/09/2026 : un virement ne peut pas payer une facture pas encore émise.
    // Sans lui, l'acompte EXA SERVICES « ACOMPTE D-2026-060 » du 02/09 avait marqué payée la
    // facture Insee F-2026-060 du 06/08, avec une date de paiement au 09/02 (six mois avant l'émission).
    let m = creds.filter(c => refCiteFacture(c.reference, f.numero) && (!f.date_emission || c.date_op >= f.date_emission));
    if (!m.length) {
      const ttc = parseFloat(f.ttc) || 0;
      if (ttc > 0 && f.date_emission) {
        // + le virement ne doit pas déjà avoir servi à payer une autre facture du même montant
        // (cas ADAPEI 23/08 : facture coupée en deux moitiés de 1 587,49 €, un seul virement reçu)
        const cand = creds.filter(c => Math.abs(c.credit - ttc) <= 0.011
          && c.date_op >= f.date_emission
          && communU(motsU(c.libelle), motsU(f.client))
          && !facs.some(g => g.numero !== f.numero && g.payee_le === c.date_op && Math.abs((parseFloat(g.ttc) || 0) - ttc) <= 0.011));
        if (cand.length === 1) m = cand;
      }
    }
    if (m.length) {
      m.sort((a, b) => a.date_op.localeCompare(b.date_op));
      await sb.from('banque_factures').update({ statut: 'paid', payee_le: m[m.length - 1].date_op }).eq('numero', f.numero);
      facs.push({ ...f, statut: 'paid', payee_le: m[m.length - 1].date_op });
      payees++;
    }
  }
  if (payees) showToast(`💶 ${payees} facture${payees > 1 ? 's' : ''} marquée${payees > 1 ? 's' : ''} payée${payees > 1 ? 's' : ''} (virement retrouvé en banque)`);
  const mots = s => new Set((String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().match(/[A-Z]{4,}/g)) || []);
  const commun = (a, b) => [...a].some(x => b.has(x));
  const jours = (d1, d2) => (new Date(d1) - new Date(d2)) / 86400000;
  const corrections = {};

  // ① par référence
  for (const f of facs) {
    const m = creds.filter(c => refCiteFacture(c.reference, f.numero)).sort((a, b) => a.date_op.localeCompare(b.date_op));
    if (m.length) corrections[f.numero] = m[m.length - 1].date_op;
  }

  // ② par montant unique
  const reste = [];
  for (const f of facs) {
    if (corrections[f.numero]) continue;
    const ttc = parseFloat(f.ttc) || 0;
    if (ttc <= 0) { reste.push(f); continue; }
    let cand = creds.filter(c => Math.abs(c.credit - ttc) <= 0.011 && (!f.date_emission || jours(c.date_op, f.date_emission) >= -60));
    if (cand.length > 1) cand = cand.filter(c => commun(mots(c.libelle), mots(f.client)));
    if (cand.length === 1 && (commun(mots(cand[0].libelle), mots(f.client)) || (f.payee_le && Math.abs(jours(cand[0].date_op, f.payee_le)) <= 90))) {
      corrections[f.numero] = cand[0].date_op;
    } else reste.push(f);
  }

  // ③ groupes pointés le même jour — sous-combinaisons de la plus grande à la plus petite
  const combinaisons = (arr, k) => {
    if (k === 0) return [[]];
    if (arr.length < k) return [];
    const [tete, ...queue] = arr;
    return [...combinaisons(queue, k - 1).map(c => [tete, ...c]), ...combinaisons(queue, k)];
  };
  const groupes = {};
  reste.forEach(f => { if (f.payee_le) (groupes[f.client + '|' + f.payee_le] = groupes[f.client + '|' + f.payee_le] || []).push(f); });
  for (const grp of Object.values(groupes)) {
    if (grp.length < 2 || grp.length > 8) continue;
    let trouve = false;
    for (let taille = grp.length; taille >= 2 && !trouve; taille--) {
      for (const combo of combinaisons(grp, taille)) {
        const numsCombo = new Set(combo.map(f => f.numero));
        const ttcsCombo = new Set(combo.map(f => Math.round((parseFloat(f.ttc) || 0) * 100)));
        const ambigu = facs.some(g => g.client === grp[0].client && !numsCombo.has(g.numero) && ttcsCombo.has(Math.round((parseFloat(g.ttc) || 0) * 100)));
        if (ambigu) continue;
        const s = combo.reduce((a, f) => a + Math.round((parseFloat(f.ttc) || 0) * 100), 0) / 100;
        const em = combo.map(f => f.date_emission || '').sort().pop();
        const cand = creds.filter(c => Math.abs(c.credit - s) <= 0.011 && (!em || jours(c.date_op, em) >= -60));
        if (cand.length === 1) {
          combo.forEach(f => { corrections[f.numero] = cand[0].date_op; });
          trouve = true;
          break;
        }
      }
    }
  }

  const changees = facs.filter(f => corrections[f.numero] && corrections[f.numero] !== f.payee_le);
  for (const f of changees) {
    await sb.from('banque_factures').update({ payee_le: corrections[f.numero] }).eq('numero', f.numero);
  }
  return changees.length;
}

// Import d'un export « Factures » Qonto (CSV invoices) — met aussi à jour les statuts payé/impayé
async function importQontoFactures(rows) {
  const facs = [];
  for (const r of rows) {
    const num = (r['Number'] || '').toString().trim();
    const d = dateQontoVersISO(r['Issue Date']);
    if (!num || !d) continue;
    facs.push({
      numero: num,
      date_emission: d,
      annee: parseInt(d.slice(0, 4)),
      mois: parseInt(d.slice(5, 7)),
      client: r['Client Name'] || null,
      ht: montantQonto(r['Subtotal']),
      tva: montantQonto(r['Vat Amount']),
      ttc: montantQonto(r['Amount Due']),
      statut: r['Status'] || null,
      payee_le: dateQontoVersISO(r['Paid At']),
      objet: r['Header'] ? String(r['Header']).slice(0, 200) : null
    });
  }
  if (!facs.length) { showToast('Aucune facture reconnue dans ce fichier'); return; }
  const { error } = await sb.from('banque_factures').upsert(facs, { onConflict: 'numero' });
  if (error) {
    if (error.code === 'PGRST205') showToast('⚠️ La table banque_factures n\'existe pas encore dans Supabase');
    else showToast('Erreur : ' + error.message);
    return;
  }
  showToast(`✓ ${facs.length} factures importées (statuts payé/impayé mis à jour)`);
  // Les dates « Paid At » de Qonto viennent d'écraser payee_le → on recale sur les virements réels
  const recalees = await rapprocherDatesPaiement();
  if (recalees) showToast(`📌 ${recalees} date${recalees > 1 ? 's' : ''} de paiement recalée${recalees > 1 ? 's' : ''} sur les virements bancaires réels`);
  const sel = document.getElementById('charges-year-sel');
  if (sel && !facs.some(f => f.annee === parseInt(sel.value))) sel.value = String(facs[0].annee);
  await loadCharges();
}

function renderChargesFixesDetail() {
  const container = document.getElementById('charges-fixes-detail');
  const sumEl = document.getElementById('charges-fixes-sum');
  if (!container) return;
  const total = _chargesFixes.reduce((s, c) => s + (parseFloat(c.montant) || 0), 0);
  if (sumEl) sumEl.textContent = total.toLocaleString('fr-FR') + ' €';
  const byCateg = {};
  _chargesFixes.forEach(c => { if (!byCateg[c.categorie]) byCateg[c.categorie] = []; byCateg[c.categorie].push(c); });
  container.innerHTML = Object.entries(byCateg).map(([cat, items]) => `
    <div style="background:var(--bg3);border-radius:10px;padding:12px">
      <div style="font-size:.75rem;font-weight:700;color:var(--text2);text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px">${cat}</div>
      ${items.map(c => `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border)">
          <span style="font-size:.88rem">${c.label}</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="fin-editable" onclick="editChargeFixeItem('${c.id}')" style="color:#f44336;font-weight:700;cursor:pointer;font-size:.88rem">${parseFloat(c.montant).toLocaleString('fr-FR')} €</span>
            <button onclick="deleteChargeFixeItem('${c.id}')" style="background:none;border:none;cursor:pointer;font-size:.8rem;color:var(--text3)">✕</button>
          </div>
        </div>`).join('')}
    </div>`).join('');
}

function editChargeFixeItem(id) {
  const c = _chargesFixes.find(x => x.id === id);
  if (!c) return;
  const f = document.getElementById('form-newChargeFixe');
  f.querySelector('[name=id]').value = c.id;
  f.querySelector('[name=label]').value = c.label;
  f.querySelector('[name=categorie]').value = c.categorie;
  f.querySelector('[name=montant]').value = c.montant;
  document.getElementById('modal-cf-title').textContent = 'Modifier charge fixe';
  openModal('newChargeFixe');
}

async function saveChargeFixeItem(e) {
  e.preventDefault();
  const f = e.target;
  const id = f.querySelector('[name=id]').value;
  const payload = { label: f.querySelector('[name=label]').value, categorie: f.querySelector('[name=categorie]').value, montant: parseFloat(f.querySelector('[name=montant]').value) || 0, actif: true };
  const { error } = id ? await sb.from('charges_fixes').update(payload).eq('id', id) : await sb.from('charges_fixes').insert([payload]);
  if (error) { showToast('Erreur : ' + error.message); return; }
  const { data: allFixes } = await sb.from('charges_fixes').select('montant').eq('actif', true);
  const newTotal = (allFixes || []).reduce((s, c) => s + (parseFloat(c.montant) || 0), 0);
  const annee = parseInt(document.getElementById('charges-year-sel')?.value || 2026);
  await sb.from('charges_monthly').update({ charges_fixes: newTotal }).eq('year', annee);
  showToast('Enregistré ✓');
  closeModal('newChargeFixe');
  f.reset(); f.querySelector('[name=id]').value = '';
  document.getElementById('modal-cf-title').textContent = 'Nouvelle charge fixe';
  await loadCharges();
}

async function deleteChargeFixeItem(id) {
  if (!confirm('Supprimer cette charge fixe ?')) return;
  await sb.from('charges_fixes').update({ actif: false }).eq('id', id);
  const { data: allFixes } = await sb.from('charges_fixes').select('montant').eq('actif', true);
  const newTotal = (allFixes || []).reduce((s, c) => s + (parseFloat(c.montant) || 0), 0);
  const annee = parseInt(document.getElementById('charges-year-sel')?.value || 2026);
  await sb.from('charges_monthly').update({ charges_fixes: newTotal }).eq('year', annee);
  await loadCharges();
}

function renderChargesVarsDetail() {
  const container = document.getElementById('charges-vars-detail');
  const sumEl = document.getElementById('charges-vars-sum');
  if (!container) return;
  const total = _chargesVarsItems.reduce((s, c) => s + (parseFloat(c.montant) || 0), 0);
  if (sumEl) sumEl.textContent = total.toLocaleString('fr-FR') + ' €';
  const byCateg = {};
  _chargesVarsItems.forEach(c => { if (!byCateg[c.categorie]) byCateg[c.categorie] = []; byCateg[c.categorie].push(c); });
  container.innerHTML = Object.entries(byCateg).map(([cat, items]) => `
    <div style="background:var(--bg3);border-radius:10px;padding:12px;margin-bottom:8px">
      <div style="font-size:.75rem;font-weight:700;color:var(--text2);text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px">${cat}</div>
      ${items.map(c => `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border)">
          <span style="font-size:.88rem">${c.label}</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="fin-editable" onclick="editChargeVariableItem('${c.id}')" style="color:#4A9EFF;font-weight:700;cursor:pointer;font-size:.88rem">${parseFloat(c.montant).toLocaleString('fr-FR')} €</span>
            <button onclick="deleteChargeVariableItem('${c.id}')" style="background:none;border:none;cursor:pointer;font-size:.8rem;color:var(--text3)">✕</button>
          </div>
        </div>`).join('')}
    </div>`).join('');
}

function editChargeVariableItem(id) {
  const c = _chargesVarsItems.find(x => x.id === id);
  if (!c) return;
  const f = document.getElementById('form-newChargeVariable');
  f.querySelector('[name=id]').value = c.id;
  f.querySelector('[name=label]').value = c.label;
  f.querySelector('[name=categorie]').value = c.categorie;
  f.querySelector('[name=montant]').value = c.montant;
  document.getElementById('modal-cv-title').textContent = 'Modifier charge variable';
  openModal('newChargeVariable');
}

async function saveChargeVariableItem(e) {
  e.preventDefault();
  const f = e.target;
  const id = f.querySelector('[name=id]').value;
  const payload = { label: f.querySelector('[name=label]').value, categorie: f.querySelector('[name=categorie]').value, montant: parseFloat(f.querySelector('[name=montant]').value) || 0, actif: true };
  const { error } = id ? await sb.from('charges_variables_items').update(payload).eq('id', id) : await sb.from('charges_variables_items').insert([payload]);
  if (error) { showToast('Erreur : ' + error.message); return; }
  const { data: allVars } = await sb.from('charges_variables_items').select('montant').eq('actif', true);
  const newTotal = (allVars || []).reduce((s, c) => s + (parseFloat(c.montant) || 0), 0);
  const annee = parseInt(document.getElementById('charges-year-sel')?.value || 2026);
  await sb.from('charges_monthly').update({ charges_variables: newTotal }).eq('year', annee);
  showToast('Enregistré ✓');
  closeModal('newChargeVariable');
  f.reset(); f.querySelector('[name=id]').value = '';
  document.getElementById('modal-cv-title').textContent = 'Nouvelle charge variable';
  await loadCharges();
}

async function deleteChargeVariableItem(id) {
  if (!confirm('Supprimer cette charge variable ?')) return;
  await sb.from('charges_variables_items').update({ actif: false }).eq('id', id);
  const { data: allVars } = await sb.from('charges_variables_items').select('montant').eq('actif', true);
  const newTotal = (allVars || []).reduce((s, c) => s + (parseFloat(c.montant) || 0), 0);
  const annee = parseInt(document.getElementById('charges-year-sel')?.value || 2026);
  await sb.from('charges_monthly').update({ charges_variables: newTotal }).eq('year', annee);
  await loadCharges();
}

function renderChargesMonthly(annee) {
  const tbody = document.getElementById('charges-monthly-tbody');
  if (!tbody) return;

  // Réel bancaire par mois : familles fixes (+ salaires + rémunération Romain) vs le reste.
  // fixes + variables d'un mois réel = total des sorties du mois (cohérent avec le tableau Réel bancaire).
  const famillesFixesSeuil = [...FAMILLES_FIXES, 'Salaires & équipe', 'Rémunération Romain'];
  const reel = {};
  _banqueTx.forEach(t => {
    const d = parseFloat(t.debit) || 0;
    if (!d) return;
    if (!reel[t.mois]) reel[t.mois] = { fixes: 0, vars: 0 };
    if (famillesFixesSeuil.includes(t.categorie)) reel[t.mois].fixes += d; else reel[t.mois].vars += d;
  });
  // Un mois est « réel » s'il est terminé et qu'on a ses opérations bancaires (mois en cours = encore prévisionnel)
  const now = new Date();
  const moisTermine = m => annee < now.getFullYear() || (annee === now.getFullYear() && m < now.getMonth() + 1);

  let totalFixes = 0, totalVars = 0;

  tbody.innerHTML = MOIS_LABELS.map((label, i) => {
    const mois = i + 1;
    const estReel = !!reel[mois] && moisTermine(mois);
    const row = _chargesMonthly.find(r => r.month === mois) || { charges_fixes: 0, charges_variables: 0 };
    const fixes = estReel ? Math.round(reel[mois].fixes) : (parseFloat(row.charges_fixes) || 0);
    const vars = estReel ? Math.round(reel[mois].vars) : (parseFloat(row.charges_variables) || 0);
    const total = fixes + vars;
    totalFixes += fixes;
    totalVars += vars;
    const badge = estReel
      ? ' <span style="font-size:.65rem;background:rgba(76,175,80,.18);color:#4CAF50;border-radius:6px;padding:1px 7px;vertical-align:middle">réel</span>'
      : ' <span style="font-size:.65rem;background:rgba(255,255,255,.08);color:var(--text3);border-radius:6px;padding:1px 7px;vertical-align:middle">prévu</span>';
    const cell = (val, color, field) => estReel
      ? `<td style="color:${color};font-weight:700">${val.toLocaleString('fr-FR')} €</td>`
      : `<td class="fin-editable" onclick="editChargeCell(${annee},${mois},'${field}',${val})"
          style="color:${color};font-weight:700;cursor:pointer">${val.toLocaleString('fr-FR')} €</td>`;
    return `<tr>
      <td style="font-weight:600;white-space:nowrap">${label}${badge}</td>
      ${cell(fixes, '#f44336', 'charges_fixes')}
      ${cell(vars, '#4A9EFF', 'charges_variables')}
      <td style="color:var(--gold);font-weight:700">${total.toLocaleString('fr-FR')} €</td>
    </tr>`;
  }).join('');

  const annualTotal = totalFixes + totalVars;
  const el = id => document.getElementById(id);
  if (el('charges-annual-fixes')) el('charges-annual-fixes').textContent = totalFixes.toLocaleString('fr-FR') + ' €';
  if (el('charges-annual-vars')) el('charges-annual-vars').textContent = totalVars.toLocaleString('fr-FR') + ' €';
  if (el('charges-annual-total')) el('charges-annual-total').textContent = annualTotal.toLocaleString('fr-FR') + ' €';
}

function editChargeCell(year, month, field, currentVal) {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center';
  const label = field === 'charges_fixes' ? 'Charges fixes' : 'Charges variables';
  const moisLabel = MOIS_LABELS[month - 1];
  overlay.innerHTML = `
    <div style="background:var(--bg2);border-radius:16px;padding:24px;width:320px;box-shadow:0 8px 32px rgba(0,0,0,.4)">
      <h3 style="margin:0 0 16px">${label} — ${moisLabel} ${year}</h3>
      <input id="charge-cell-input" type="number" step="0.01" value="${currentVal}"
        style="width:100%;background:var(--bg3);border:1px solid var(--border);border-radius:8px;padding:10px 14px;color:var(--text1);font-size:1rem;margin-bottom:16px">
      <div style="display:flex;gap:10px;justify-content:flex-end">
        <button onclick="this.closest('div[style]').remove()" style="background:var(--bg3);border:1px solid var(--border);border-radius:8px;padding:8px 16px;color:var(--text1);cursor:pointer">Annuler</button>
        <button id="charge-cell-save" class="btn-primary">Enregistrer</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const input = overlay.querySelector('#charge-cell-input');
  input.focus(); input.select();
  const save = async () => {
    const val = input.value.trim() === '' ? 0 : (parseFloat(input.value) || 0);
    const { error } = await sb.from('charges_monthly')
      .upsert({ year, month, [field]: val }, { onConflict: 'year,month' });
    if (error) { showToast('Erreur : ' + error.message); return; }
    overlay.remove();
    showToast('Sauvegardé ✓');
    await loadCharges();
  };
  overlay.querySelector('#charge-cell-save').onclick = save;
  input.onkeydown = e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') overlay.remove(); };
}
// ===== CALENDRIER ÉDITORIAL =====
let editorialViewDate = new Date();
let allEditorialPosts = [];
let editorialFilterNet = 'all';

const ED_NET_COLORS = {
  Instagram: { bg:'#E1306C', text:'#fff' },
  Facebook:  { bg:'#1877F2', text:'#fff' },
  LinkedIn:  { bg:'#0077B5', text:'#fff' },
  TikTok:    { bg:'#010101', text:'#fff' },
  Email:     { bg:'#F5C518', text:'#000' },
};

const ED_STATUS_ICONS = { idee:'💡', redaction:'✍️', pret:'✅', publie:'🚀' };

async function loadAndRenderEditorial() {
  const year = editorialViewDate.getFullYear();
  const month = editorialViewDate.getMonth();
  const firstDay = `${year}-${String(month+1).padStart(2,'0')}-01`;
  const lastDay = new Date(year, month+1, 0).toISOString().slice(0,10);
  const { data } = await sb.from('editorial_posts').select('*').gte('publish_date', firstDay).lte('publish_date', lastDay).order('publish_date');
  allEditorialPosts = data || [];
  renderEditorialCalendar();
}

function renderEditorialCalendar() {
  const year = editorialViewDate.getFullYear();
  const month = editorialViewDate.getMonth();
  const label = editorialViewDate.toLocaleDateString('fr-FR', { month:'long', year:'numeric' });
  const el = document.getElementById('editorial-month-label');
  if (el) el.textContent = label.charAt(0).toUpperCase() + label.slice(1);

  const filtered = editorialFilterNet === 'all' ? allEditorialPosts : allEditorialPosts.filter(p => p.network === editorialFilterNet);

  const cal = document.getElementById('editorial-calendar');
  if (!cal) return;

  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month+1, 0).getDate();
  let startDow = firstOfMonth.getDay(); // 0=Sun
  startDow = (startDow === 0) ? 6 : startDow - 1; // Lun=0

  const today = new Date();
  const todayStr = today.toISOString().slice(0,10);

  const days = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
  let html = `<div class="ed-calendar-grid">${days.map(d=>`<div class="ed-day-name">${d}</div>`).join('')}`;

  // Jours vides au début
  for (let i = 0; i < startDow; i++) html += `<div class="ed-day other-month"></div>`;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const isToday = dateStr === todayStr;
    const posts = filtered.filter(p => p.publish_date === dateStr);
    const pillsHtml = posts.slice(0,3).map(p => {
      const col = ED_NET_COLORS[p.network] || { bg:'var(--bg4)', text:'var(--text)' };
      return `<div class="ed-post-pill" style="background:${col.bg};color:${col.text}" onclick="event.stopPropagation();openEditorialModal('${p.id}')" title="${p.title||p.network}">${ED_STATUS_ICONS[p.status]||''} ${p.title || p.network}</div>`;
    }).join('');
    const more = posts.length > 3 ? `<div style="font-size:.6rem;color:var(--text3)">+${posts.length-3} autres</div>` : '';
    html += `<div class="ed-day${isToday?' today':''}" onclick="openEditorialModal(null,'${dateStr}')">
      <div class="ed-day-num">${d}</div>
      ${pillsHtml}${more}
    </div>`;
  }

  // Jours vides à la fin
  const total = startDow + daysInMonth;
  const rem = total % 7;
  if (rem) for (let i = 0; i < 7 - rem; i++) html += `<div class="ed-day other-month"></div>`;

  html += '</div>';
  cal.innerHTML = html;
}

function editorialNav(dir) {
  editorialViewDate.setMonth(editorialViewDate.getMonth() + dir);
  loadAndRenderEditorial();
}

function setEditorialFilter(btn, net) {
  document.querySelectorAll('.editorial-filter').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  editorialFilterNet = net;
  renderEditorialCalendar();
}

function openEditorialModal(id, prefillDate) {
  document.getElementById('ed-edit-id').value = id || '';
  document.getElementById('editorial-modal-title').textContent = id ? 'Modifier la publication' : 'Nouvelle publication';
  if (id) {
    const post = allEditorialPosts.find(p => p.id == id);
    if (post) {
      document.getElementById('ed-date').value = post.publish_date || '';
      document.getElementById('ed-network').value = post.network || 'Instagram';
      document.getElementById('ed-title').value = post.title || '';
      document.getElementById('ed-content').value = post.content || '';
      document.getElementById('ed-status').value = post.status || 'idee';
      document.getElementById('ed-assignee').value = post.assignee || '';
    }
  } else {
    document.getElementById('ed-date').value = prefillDate || '';
    document.getElementById('ed-network').value = 'Instagram';
    document.getElementById('ed-title').value = '';
    document.getElementById('ed-content').value = '';
    document.getElementById('ed-status').value = 'idee';
    document.getElementById('ed-assignee').value = '';
  }
  openModal('editorial');
}

async function saveEditorialPost() {
  const id = document.getElementById('ed-edit-id').value;
  const payload = {
    publish_date: document.getElementById('ed-date').value,
    network:      document.getElementById('ed-network').value,
    title:        document.getElementById('ed-title').value,
    content:      document.getElementById('ed-content').value,
    status:       document.getElementById('ed-status').value,
    assignee:     document.getElementById('ed-assignee').value || null,
  };
  if (!payload.publish_date || !payload.title) { showToast('Date et titre requis'); return; }
  if (id) {
    await sb.from('editorial_posts').update(payload).eq('id', id);
  } else {
    await sb.from('editorial_posts').insert(payload);
  }
  closeModal('editorial');
  await loadAndRenderEditorial();
  showToast(id ? 'Publication mise à jour' : 'Publication créée');
}

// ===== AMÉLIORATIONS HUB =====
let allImprovements = [];
let improvFilterStatus = 'all';

const IMPROV_PRIORITY = { high:'🔥 Urgent', normal:'Normal', low:'Plus tard' };
const IMPROV_STATUS = { idea:'💡 Idée', todo:'🔧 À faire', done:'✅ Fait' };
const IMPROV_STATUS_COLORS = { idea:'#F5C518', todo:'#4A9EFF', done:'#4CAF50' };

async function loadImprovements() {
  // Marquer comme vu — efface la pastille
  localStorage.setItem('improvements_last_seen', new Date().toISOString());
  const badge = document.getElementById('nav-badge-improvements');
  if (badge) badge.style.display = 'none';
  const { data } = await sb.from('improvements').select('*').order('created_at', { ascending: false });
  allImprovements = data || [];
  renderImprovements();
}

function filterImprovements(btn, status) {
  document.querySelectorAll('#page-improvements .editorial-filter').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  improvFilterStatus = status;
  renderImprovements();
}

function renderImprovements() {
  const list = document.getElementById('improvements-list');
  if (!list) return;
  const filtered = improvFilterStatus === 'all' ? allImprovements : allImprovements.filter(i => i.status === improvFilterStatus);
  if (!filtered.length) {
    list.innerHTML = '<div style="text-align:center;color:var(--text3);padding:3rem">Aucune suggestion pour l\'instant</div>';
    return;
  }
  list.innerHTML = filtered.map(item => {
    const sc = IMPROV_STATUS_COLORS[item.status] || 'var(--text2)';
    const date = item.created_at ? new Date(item.created_at).toLocaleDateString('fr-FR', { day:'numeric', month:'short', year:'numeric' }) : '';
    return `<div style="background:var(--bg3);border:1px solid var(--border);border-left:3px solid ${sc};border-radius:10px;padding:16px 18px">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
            <span style="font-weight:700;font-size:.95rem">${item.title}</span>
            ${item.priority === 'high' ? '<span style="font-size:.72rem;background:#e74c3c22;color:#e74c3c;border-radius:4px;padding:2px 7px;font-weight:700">🔥 Urgent</span>' : ''}
          </div>
          ${item.description ? `<div style="font-size:.85rem;color:var(--text2);white-space:pre-wrap;line-height:1.5">${item.description}</div>` : ''}
          <div style="margin-top:8px;font-size:.75rem;color:var(--text3)">Par <strong style="color:var(--text2)">${item.author || '—'}</strong> · ${date}</div>
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0">
          <select onchange="updateImprovementStatus('${item.id}', this.value)"
            style="background:var(--bg4);color:${sc};border:1px solid var(--border);border-radius:6px;padding:4px 8px;font-size:.78rem;font-weight:600;cursor:pointer">
            ${Object.entries(IMPROV_STATUS).map(([v,l]) => `<option value="${v}" ${item.status===v?'selected':''}>${l}</option>`).join('')}
          </select>
          <div style="display:flex;gap:6px">
            <button onclick="openEditImprovement('${item.id}')" style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:.8rem">✏️</button>
            <button onclick="deleteImprovement('${item.id}')" style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:.8rem">🗑</button>
          </div>
        </div>
      </div>
    </div>`;
  }).join('');
}

async function saveImprovement() {
  const idEl = document.getElementById('improv-edit-id');
  const titleEl = document.getElementById('improv-title');
  const descEl = document.getElementById('improv-desc');
  const prioEl = document.getElementById('improv-priority');

  if (!titleEl || !titleEl.value.trim()) { showToast('Le titre est requis'); return; }

  const id = idEl ? idEl.value.trim() : '';
  const title = titleEl.value.trim();
  const description = descEl ? (descEl.value.trim() || null) : null;
  const priority = prioEl ? prioEl.value : 'normal';

  let result;
  if (id) {
    result = await sb.from('improvements').update({ title, description, priority }).eq('id', id);
  } else {
    result = await sb.from('improvements').insert({ title, description, priority, status: 'idea' });
  }

  if (result.error) {
    console.error('Improvements error:', result.error);
    showToast('Erreur : ' + result.error.message);
    return;
  }

  closeModal('newImprovement');
  await loadImprovements();
  showToast(id ? 'Mise à jour ✓' : 'Suggestion ajoutée ✓');
}

function openNewImprovement() {
  document.getElementById('improv-edit-id').value = '';
  document.getElementById('improv-modal-title').textContent = 'Nouvelle suggestion';
  document.getElementById('improv-title').value = '';
  document.getElementById('improv-desc').value = '';
  document.getElementById('improv-priority').value = 'normal';
  openModal('newImprovement');
}

function openEditImprovement(id) {
  const item = allImprovements.find(i => i.id == id);
  if (!item) return;
  document.getElementById('improv-edit-id').value = id;
  document.getElementById('improv-modal-title').textContent = 'Modifier la suggestion';
  document.getElementById('improv-title').value = item.title || '';
  document.getElementById('improv-desc').value = item.description || '';
  document.getElementById('improv-priority').value = item.priority || 'normal';
  openModal('newImprovement');
}

async function updateImprovementStatus(id, status) {
  await sb.from('improvements').update({ status }).eq('id', id);
  const item = allImprovements.find(i => i.id == id);
  if (item) item.status = status;
  renderImprovements();
}

async function deleteImprovement(id) {
  if (!confirm('Supprimer cette suggestion ?')) return;
  await sb.from('improvements').delete().eq('id', id);
  await loadImprovements();
}

// ===== CALENDRIER KILOMÉTRIQUE =====
let mileageCalDate = new Date();
let mileageCalPerson = 'Tous';
let _allMileageTrips = [];

const PERSON_COLORS = {
  'Romain Capdepont': '#F5C518',
  'Ketsia': '#4A9EFF',
  'Flora Boyer': '#FF6B9D',
  'Gloria': '#9B59B6',
};

async function loadMileageCalendar() {
  const year = mileageCalDate.getFullYear();
  const month = mileageCalDate.getMonth();
  const firstDay = `${year}-${String(month+1).padStart(2,'0')}-01`;
  const lastDayDate = new Date(year, month+1, 0);
  const lastDay = `${lastDayDate.getFullYear()}-${String(lastDayDate.getMonth()+1).padStart(2,'0')}-${String(lastDayDate.getDate()).padStart(2,'0')}`;
  const { data } = await sb.from('mileage').select('*').gte('trip_date', firstDay).lte('trip_date', lastDay).order('trip_date');
  _allMileageTrips = data || [];
  renderMileageCalendar();
}

function setMileagePerson(btn, person) {
  document.querySelectorAll('.mileage-person-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  mileageCalPerson = person;
  renderMileageCalendar();
}

function mileageCalNav(dir) {
  mileageCalDate.setMonth(mileageCalDate.getMonth() + dir);
  loadMileageCalendar();
}

function renderMileageCalendar() {
  const year = mileageCalDate.getFullYear();
  const month = mileageCalDate.getMonth();
  const label = mileageCalDate.toLocaleDateString('fr-FR', { month:'long', year:'numeric' });
  const el = document.getElementById('mileage-cal-label');
  if (el) el.textContent = label.charAt(0).toUpperCase() + label.slice(1);

  const cal = document.getElementById('mileage-calendar');
  if (!cal) return;

  const filtered = mileageCalPerson === 'Tous' ? _allMileageTrips : _allMileageTrips.filter(t => t.user_name === mileageCalPerson);

  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month+1, 0).getDate();
  let startDow = firstOfMonth.getDay();
  startDow = startDow === 0 ? 6 : startDow - 1;
  const todayStr = new Date().toISOString().slice(0,10);

  const days = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
  let html = `<div class="km-cal-grid">${days.map(d=>`<div class="km-day-name">${d}</div>`).join('')}`;

  for (let i = 0; i < startDow; i++) html += `<div class="km-day other-month"></div>`;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const isToday = dateStr === todayStr;
    const trips = filtered.filter(t => t.trip_date === dateStr);
    const pillsHtml = trips.slice(0,3).map(t => {
      const col = t.is_utility ? '#27ae60' : (PERSON_COLORS[t.user_name] || 'var(--gold)');
      const label = t.is_utility
        ? `🚐 ${t.km}km${t.departure ? ' · ' + t.departure + '→' + (t.destination||'') : ''}`
        : `${t.km}km${t.departure ? ' · ' + t.departure + '→' + (t.destination||'') : ''}${t.motif ? ' · ' + t.motif : ''}`;
      return `<div class="km-trip-pill" style="border-color:${col}${t.is_utility ? ';color:#27ae60' : ''}" title="${label}"><span onclick="event.stopPropagation();openEditMileage('${t.id}')" style="flex:1;overflow:hidden;text-overflow:ellipsis">${label}</span><span onclick="event.stopPropagation();kmDeleteTrip('${t.id}')" title="Supprimer" style="margin-left:4px;opacity:.5;cursor:pointer;flex-shrink:0">🗑</span></div>`;
    }).join('');
    const more = trips.length > 3 ? `<div style="font-size:.62rem;color:var(--text3)">+${trips.length-3} autres</div>` : '';

    const addBtn = `<span onclick="event.stopPropagation();kmForceNewOnDate('${dateStr}')" title="Ajouter un trajet" style="margin-left:auto;opacity:.4;cursor:pointer;font-size:.9rem;line-height:1;padding:0 2px;flex-shrink:0">＋</span>`;
    html += `<div class="km-day${isToday?' today':''}" onclick="_kmCopiedTrip ? kmPasteTrip('${dateStr}') : openNewMileageOnDate('${dateStr}')" onmouseenter="_kmHoverDate='${dateStr}'">
      <div class="km-day-num" style="display:flex;align-items:center">${d}${trips.length ? `<span style="font-size:.6rem;color:var(--gold);margin-left:4px">${trips.reduce((s,t)=>s+(parseFloat(t.km)||0),0)}km</span>` : ''}${trips.length ? addBtn : ''}</div>
      ${pillsHtml}${more}
    </div>`;
  }

  const total = startDow + daysInMonth;
  const rem = total % 7;
  if (rem) for (let i = 0; i < 7 - rem; i++) html += `<div class="km-day other-month"></div>`;
  html += '</div>';
  cal.innerHTML = html;
}

function kmForceNewOnDate(dateStr) {
  const f = document.getElementById('form-newMileage');
  if (!f) return;
  f.reset();
  f.querySelector('[name=trip_date]').value = dateStr;
  if (mileageCalPerson !== 'Tous') { const s = f.querySelector('[name=user_name]'); if (s) s.value = mileageCalPerson; }
  applyMileageRate();
  if (f.dataset) f.dataset.editId = '';
  document.querySelector('#modal-newMileage .modal-header h3').textContent = 'Nouvelle saisie kilométrique';
  openModal('newMileage');
}

function openNewMileageOnDate(dateStr) {
  if (_kmCopiedTrip) { kmPasteTrip(dateStr); return; }
  const existing = _allMileageTrips.filter(t => t.trip_date === dateStr);
  if (existing.length === 1) { openEditMileage(existing[0].id); return; }
  const f = document.getElementById('form-newMileage');
  if (!f) return;
  f.reset();
  f.querySelector('[name=trip_date]').value = dateStr;
  if (mileageCalPerson !== 'Tous') {
    const sel = f.querySelector('[name=user_name]');
    if (sel) sel.value = mileageCalPerson;
  }
  applyMileageRate();
  // Vider l'id d'édition si existant
  if (f.dataset) f.dataset.editId = '';
  document.querySelector('#modal-newMileage .modal-header h3').textContent = 'Nouvelle saisie kilométrique';
  openModal('newMileage');
}

function openEditMileage(id) {
  const trip = _allMileageTrips.find(t => t.id == id);
  if (!trip) return;
  const f = document.getElementById('form-newMileage');
  if (!f) return;
  f.querySelector('[name=trip_date]').value = trip.trip_date || '';
  f.querySelector('[name=user_name]').value = trip.user_name || '';
  f.querySelector('[name=departure]').value = trip.departure || '';
  f.querySelector('[name=destination]').value = trip.destination || '';
  const clientField = f.querySelector('[name=client]');
  if (clientField) clientField.value = trip.client || '';
  f.querySelector('[name=km]').value = trip.km || '';
  f.querySelector('[name=rate]').value = trip.rate || 0.47;
  f.querySelector('[name=motif]').value = trip.motif || '';
  const utilField = f.querySelector('[name=is_utility]');
  if (utilField) utilField.checked = !!trip.is_utility;
  f.dataset.editId = id;
  calcMileageAmount();
  document.querySelector('#modal-newMileage .modal-header h3').textContent = 'Modifier le trajet';
  openModal('newMileage');
}

// ——— Copier-coller de trajets kilométriques (Cmd+C / Cmd+V) ———
let _kmHoverDate = null;
let _kmCopiedTrip = null;

function kmCopyTrip(id) {
  const trip = _allMileageTrips.find(t => String(t.id) === String(id));
  if (!trip) return;
  _kmCopiedTrip = { ...trip };
  showToast(`📋 Trajet copié — clique sur une date pour le coller`);
  document.querySelectorAll('.km-day').forEach(el => el.classList.add('km-paste-mode'));
}

async function kmDeleteTrip(id) {
  if (!confirm('Supprimer ce trajet ?')) return;
  const { error } = await sb.from('mileage').delete().eq('id', id);
  if (error) { showToast('Erreur : ' + error.message); return; }
  _allMileageTrips = _allMileageTrips.filter(t => t.id != id);
  renderMileageCalendar();
}

async function kmPasteTrip(dateStr) {
  if (!_kmCopiedTrip) return;
  const newTrip = { ..._kmCopiedTrip, trip_date: dateStr };
  delete newTrip.id; delete newTrip.created_at; delete newTrip.updated_at;
  const km = parseFloat(newTrip.km) || 0;
  const rate = parseFloat(newTrip.rate) || 0.47;
  newTrip.amount = newTrip.is_utility ? 0 : Math.round(km * rate * 100) / 100;
  const { data, error } = await sb.from('mileage').insert([newTrip]).select();
  if (error) { showToast('Erreur : ' + error.message); return; }
  if (data && data[0]) _allMileageTrips.push(data[0]);
  _kmCopiedTrip = null;
  const d = dateStr.split('-'); showToast(`✅ Collé le ${d[2]}/${d[1]}/${d[0]}`);
  renderMileageCalendar();
  loadAndRenderMileage();
}

window.addEventListener('keydown', async function(e) {
  if (['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)) return;
  if (!_kmHoverDate) return;

  if ((e.metaKey || e.ctrlKey) && e.key === 'c') {
    const trips = (_allMileageTrips || []).filter(t => t.trip_date === _kmHoverDate);
    if (!trips.length) return;
    _kmCopiedTrip = { ...trips[trips.length - 1] };
    showToast(`📋 Copié — survole une date et fais Cmd+V`);
    e.preventDefault();
  }

  if ((e.metaKey || e.ctrlKey) && e.key === 'v' && _kmCopiedTrip) {
    await kmPasteTrip(_kmHoverDate);
    e.preventDefault();
  }
});

function openFilePreview(url) {
  const modal = document.getElementById('modal-filePreview');
  const img   = document.getElementById('filePreview-img');
  const link  = document.getElementById('filePreview-link');
  const isImage = /\.(png|jpe?g|gif|webp|bmp|svg)(\?|$)/i.test(url);
  if (isImage) {
    img.src = url;
    img.style.display = 'block';
    link.style.display = 'none';
  } else {
    img.style.display = 'none';
    link.href = url;
    link.textContent = url.split('/').pop().split('?')[0] || 'Ouvrir le fichier';
    link.style.display = 'inline-block';
  }
  modal.classList.add('active');
}

function closeFilePreview() {
  const modal = document.getElementById('modal-filePreview');
  modal.classList.remove('active');
  document.getElementById('filePreview-img').src = '';
}

function openEditSupplierById(id) {
  const s = allSuppliers.find(x => x.id == id);
  if (s) openEditSupplier(s);
}

function openEditSupplier(s) {
  document.getElementById('editSupplier-id').value = s.id || '';
  document.getElementById('editSupplier-name').value = s.name || '';
  document.getElementById('editSupplier-category').value = s.category || 'Traiteur';
  document.getElementById('editSupplier-rating').value = s.rating || 4;
  document.getElementById('editSupplier-phone').value = s.phone || '';
  document.getElementById('editSupplier-email').value = s.email || '';
  document.getElementById('editSupplier-price').value = s.price || '';
  document.getElementById('editSupplier-notes').value = s.notes || '';
  const tags = Array.isArray(s.tags) ? s.tags : (s.tags ? JSON.parse(s.tags) : []);
  document.querySelectorAll('#editSupplier-tags input[type=checkbox]').forEach(cb => {
    cb.checked = tags.includes(cb.value);
  });
  openModal('editSupplier');
}

async function saveEditSupplier() {
  const id = document.getElementById('editSupplier-id').value;
  if (!id) return;
  const selectedTags = [...document.querySelectorAll('#editSupplier-tags input[type=checkbox]:checked')].map(cb => cb.value);
  const updates = {
    name:     document.getElementById('editSupplier-name').value.trim(),
    category: document.getElementById('editSupplier-category').value,
    rating:   parseInt(document.getElementById('editSupplier-rating').value),
    phone:    document.getElementById('editSupplier-phone').value.trim() || null,
    email:    document.getElementById('editSupplier-email').value.trim() || null,
    notes:    document.getElementById('editSupplier-notes').value.trim() || null,
    price:    document.getElementById('editSupplier-price').value.trim() || null,
    tags:     selectedTags,
  };
  const { error } = await sb.from('suppliers').update(updates).eq('id', id);
  if (error) { alert('Erreur : ' + error.message); return; }
  closeModal('editSupplier');
  const fresh = await fetchSuppliers();
  renderSuppliers(fresh);
  allSuppliers = fresh;
}

async function deleteSupplier() {
  const id = document.getElementById('editSupplier-id').value;
  if (!id) return;
  if (!confirm('Supprimer ce fournisseur définitivement ?')) return;
  const { error } = await sb.from('suppliers').delete().eq('id', id);
  if (error) { alert('Erreur : ' + error.message); return; }
  closeModal('editSupplier');
  const fresh = await fetchSuppliers();
  renderSuppliers(fresh);
  allSuppliers = fresh;
}

// ── Export PDF frais kilométriques ──────────────────────────────────────────

// Profils pour l'attestation PDF (personnalisée selon le collaborateur)
const MILEAGE_PDF_PROFILES = {
  'Romain': {
    nom: 'Romain Capdepont', feminin: false, statut: 'gérant',
    qualite: 'Président SASU — Contrat gérant',
    vehicule: 'Mercedes Classe A — Immatriculation DS 591 QS',
    bareme: `le barème kilométrique 2026 correspondant (tranche de + de 20 000 km, avec un coefficient de <strong>0,47 € par km</strong>)`
  },
  'Ketsia': {
    nom: 'Ketsia', feminin: true, statut: 'salariée',
    qualite: 'Responsable Projet — CDI',
    vehicule: 'Véhicule personnel',
    bareme: `le barème retenu par l'entreprise (coefficient de <strong>0,47 € par km</strong>)`
  },
  'Flora': {
    nom: 'Flora Boyer', feminin: true, statut: 'salariée',
    qualite: 'Alternante',
    vehicule: 'Peugeot 207 (4 CV)',
    bareme: `le barème kilométrique 2026, véhicule 4 CV (coefficient de <strong>0,606 € par km</strong>)`
  },
  'Gloria': {
    nom: 'Gloria Dijoux', feminin: true, statut: 'salariée',
    qualite: 'Chargée de développement commercial — CDD',
    vehicule: 'Kia Sportage — Immatriculation FB-608-GW (6 CV)',
    bareme: `le barème retenu par l'entreprise (coefficient de <strong>0,374 € par km</strong>)`
  }
};

let _exportPDFTrips = [];

async function openExportPDFModal() {
  const { data, error } = await sb.from('mileage')
    .select('trip_date, user_name')
    .eq('is_utility', false)
    .order('trip_date', { ascending: false });
  if (error) { showToast('Erreur : ' + error.message); return; }
  _exportPDFTrips = data || [];

  // Sélecteur de collaborateur (pré-sélection : personne affichée sur la page, sinon l'utilisateur connecté)
  const sel = document.getElementById('exportPDF-person');
  if (sel) {
    sel.innerHTML = MILEAGE_MEMBERS.map(m => `<option value="${m.name}">${(MILEAGE_PDF_PROFILES[m.name] || {}).nom || m.name}</option>`).join('');
    let def = null;
    if (typeof mileageCalPerson !== 'undefined' && mileageCalPerson && mileageCalPerson !== 'Tous') def = mileageCalPerson;
    if (!def && typeof mileageFocusPerson !== 'undefined' && mileageFocusPerson) def = mileageFocusPerson;
    if (!def && currentProfile?.name) {
      const me = MILEAGE_MEMBERS.find(m => m.aliases.some(a => currentProfile.name.includes(a)));
      if (me) def = me.name;
    }
    if (def && MILEAGE_MEMBERS.some(m => m.name === def)) sel.value = def;
  }

  exportPDFPersonChanged();
  openModal('exportPDF');
}

function exportPDFPersonChanged() {
  const person = document.getElementById('exportPDF-person')?.value || 'Romain';
  const member = MILEAGE_MEMBERS.find(m => m.name === person);
  const mine = _exportPDFTrips.filter(t => member && member.aliases.some(a => (t.user_name || '').includes(a)));
  const months = [...new Set(mine.map(t => t.trip_date.slice(0, 7)))].sort().reverse();
  const container = document.getElementById('exportPDF-months');
  if (!container) return;

  const MOIS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  container.innerHTML = months.length === 0
    ? '<p style="color:var(--text2)">Aucun trajet à exporter pour cette personne.</p>'
    : months.map(m => {
        const [y, mo] = m.split('-');
        const label = `${MOIS[parseInt(mo,10)-1]} ${y}`;
        return `<label style="display:flex;align-items:center;gap:8px;cursor:pointer;padding:6px 10px;background:var(--bg3);border-radius:6px">
          <input type="checkbox" value="${m}" style="accent-color:var(--gold);width:16px;height:16px"> ${label}
        </label>`;
      }).join('');
}

async function generateMileagePDF() {
  try {
  const checked = [...document.querySelectorAll('#exportPDF-months input[type=checkbox]:checked')].map(i => i.value);
  if (!checked.length) { showToast('Sélectionne au moins un mois.'); return; }

  const person = document.getElementById('exportPDF-person')?.value || 'Romain';
  const member = MILEAGE_MEMBERS.find(m => m.name === person) || { aliases: [person] };
  const P = MILEAGE_PDF_PROFILES[person] || {
    nom: person, feminin: false, statut: 'salarié', qualite: '—',
    vehicule: 'Véhicule personnel', bareme: `le barème retenu par l'entreprise`
  };

  const MOIS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const MOIS_LONG = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];

  const sorted = [...checked].sort();
  const firstDay = sorted[0] + '-01';
  const [ly, lm] = sorted[sorted.length - 1].split('-');
  const lastDayDate = new Date(parseInt(ly), parseInt(lm), 0);
  const lastDay = `${lastDayDate.getFullYear()}-${String(lastDayDate.getMonth()+1).padStart(2,'0')}-${String(lastDayDate.getDate()).padStart(2,'0')}`;

  const { data: rawData, error } = await sb.from('mileage')
    .select('*')
    .gte('trip_date', firstDay)
    .lte('trip_date', lastDay)
    .order('trip_date', { ascending: true });

  if (error) { showToast('Erreur : ' + error.message); return; }

  const trips = (rawData || []).filter(t => !t.is_utility && member.aliases.some(a => (t.user_name || '').includes(a)) && checked.includes((t.trip_date || '').slice(0, 7)));
  if (!trips.length) { showToast('Aucun trajet trouvé pour cette personne sur les mois sélectionnés.'); return; }

  // Groupement par mois
  const byMonth = {};
  trips.forEach(t => {
    const key = t.trip_date.slice(0, 7);
    if (!byMonth[key]) byMonth[key] = [];
    byMonth[key].push(t);
  });

  // Période affichée
  const [fy, fm0] = sorted[0].split('-');
  const [lly, llm0] = sorted[sorted.length-1].split('-');
  const lastDayNum = lastDayDate.getDate();
  const periodLabel = sorted.length === 1
    ? `${MOIS[parseInt(fm0,10)-1]} ${fy}`
    : `du 1er ${MOIS_LONG[parseInt(fm0,10)-1]} ${fy} au ${lastDayNum} ${MOIS_LONG[parseInt(llm0,10)-1]} ${lly}`;
  const periodHeader = sorted.length === 1
    ? `Du 1er ${MOIS[parseInt(fm0,10)-1]} ${fy} au ${lastDayNum} ${MOIS[parseInt(fm0,10)-1]} ${fy}`
    : `Du 1er ${MOIS[parseInt(fm0,10)-1]} ${fy} au ${lastDayNum} ${MOIS[parseInt(llm0,10)-1]} ${lly}`;

  // Date du jour (génération)
  const now = new Date();
  const dateJour = `${String(now.getDate()).padStart(2,'0')} ${MOIS_LONG[now.getMonth()]} ${now.getFullYear()}`;

  // Tableau détaillé par mois
  let tablesSections = '';
  let bulletsMois = '';

  for (const [monthKey, mTrips] of Object.entries(byMonth).sort()) {
    const [y, mo] = monthKey.split('-');
    const monthLabel = `${MOIS[parseInt(mo,10)-1]} ${y}`;
    const totalKm = mTrips.reduce((s, t) => s + (parseFloat(t.km) || 0), 0);
    const totalAmt = mTrips.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);

    const rows = mTrips.map(t => {
      const [yy, mm, dd] = t.trip_date.split('-');
      const trajet = t.departure ? `${t.departure} → ${t.destination || '—'}` : '—';
      return `<tr>
        <td>${dd}/${mm}/${yy}</td>
        <td>${trajet}</td>
        <td>${t.motif || '—'}</td>
        <td>${t.client || '—'}</td>
        <td style="text-align:right">${parseFloat(t.km)||0} km</td>
        <td style="text-align:right">${parseFloat(t.amount||0).toFixed(2)} €</td>
      </tr>`;
    }).join('');

    tablesSections += `
      <h3>${monthLabel}</h3>
      <table>
        <thead><tr><th>Date</th><th>Trajet</th><th>Motif</th><th>Client</th><th style="text-align:right">Km</th><th style="text-align:right">Indemnité</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr>
          <td colspan="4"><strong>Total ${monthLabel}</strong></td>
          <td style="text-align:right"><strong>${totalKm.toFixed(0)} km</strong></td>
          <td style="text-align:right"><strong>${totalAmt.toFixed(2)} €</strong></td>
        </tr></tfoot>
      </table>`;

    bulletsMois += `<li>En ${monthLabel} : <strong>${totalKm.toFixed(0)} km</strong></li>`;
  }

  const totalKmAll = trips.reduce((s, t) => s + (parseFloat(t.km)||0), 0);
  const totalAmtAll = trips.reduce((s, t) => s + (parseFloat(t.amount)||0), 0);

  const personSlug = person.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const fileSlug = `attestation-km-${personSlug}-${sorted[0]}-${sorted[sorted.length-1]}`;

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8">
<title>Note de frais kilométriques — ${P.nom}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: "Times New Roman", serif; font-size: 13pt; color: #1a1a1a; margin: 30mm 25mm; line-height: 1.6; }
  .toolbar { display:flex; gap:10px; margin-bottom:28px; font-family:Arial,sans-serif; }
  .toolbar button { padding:8px 18px; border:none; border-radius:6px; cursor:pointer; font-size:13px; font-weight:bold; }
  .btn-print { background:#1a1a1a; color:#c8a84b; }
  .btn-dl { background:#c8a84b; color:#1a1a1a; }
  .doc-title { text-align:center; font-size:18pt; font-weight:bold; text-decoration:underline; margin-bottom:28px; letter-spacing:1px; }
  .infos-bloc { margin-bottom:24px; }
  .infos-bloc table { border:none; }
  .infos-bloc td { padding:2px 12px 2px 0; font-size:12pt; border:none; }
  .infos-bloc td:first-child { font-weight:bold; width:120px; }
  .attestation-text { margin: 24px 0 16px; font-size:12pt; }
  h3 { font-size:13pt; margin:28px 0 6px; border-bottom:1px solid #999; padding-bottom:3px; }
  table { width:100%; border-collapse:collapse; margin-bottom:8px; font-size:11pt; }
  thead th { background:#1a1a1a; color:#fff; padding:5px 8px; text-align:left; font-size:10pt; }
  tbody td { padding:4px 8px; border-bottom:1px solid #ddd; }
  tfoot td { padding:5px 8px; background:#f5f5f5; border-top:2px solid #999; }
  .resume-mois { margin:24px 0 8px; font-size:12pt; }
  .resume-mois ul { margin:8px 0; padding-left:24px; }
  .total-box { margin:20px 0; padding:14px 18px; border:2px solid #1a1a1a; border-radius:4px; font-size:13pt; }
  .legal-text { margin-top:20px; font-size:11pt; color:#333; }
  .signature-bloc { margin-top:48px; font-size:12pt; }
  .signature-line { margin-top:40px; border-top:1px solid #333; width:220px; }
  @media print { .toolbar { display:none; } body { margin:15mm 20mm; } }
</style>
</head><body>

  <div class="toolbar">
    <button class="btn-print" onclick="window.print()">🖨 Imprimer</button>
    <button class="btn-dl" onclick="dlDoc()">⬇️ Télécharger</button>
  </div>

  <div class="doc-title">NOTE DE FRAIS KILOMÉTRIQUES</div>

  <div class="infos-bloc">
    <table>
      <tr><td>Société :</td><td>Pull Up Événements</td></tr>
      <tr><td>${person === 'Romain' ? 'Gérant' : (P.feminin ? 'Salariée' : 'Salarié')} :</td><td>${P.nom}</td></tr>
      <tr><td>Qualité :</td><td>${P.qualite}</td></tr>
      <tr><td>Véhicule :</td><td>${P.vehicule}</td></tr>
      <tr><td>Période :</td><td>${periodHeader}</td></tr>
    </table>
  </div>

  <p class="attestation-text">
    Je soussigné${P.feminin ? 'e' : ''}, <strong>${P.nom}</strong>, ${P.statut} de la société <strong>Pull Up Événements</strong>,
    atteste sur l'honneur avoir effectué les déplacements suivants dans le cadre de l'activité de l'entreprise :
  </p>

  ${tablesSections}

  <div class="resume-mois">
    <strong>Récapitulatif :</strong>
    <ul>${bulletsMois}</ul>
  </div>

  <div class="total-box">
    Ce qui représente un <strong>total remboursable de ${totalAmtAll.toFixed(2).replace('.',',')} €</strong>
    en appliquant ${P.bareme}.
  </div>

  <p class="legal-text">
    Ce document accompagne le virement de cette somme depuis le compte de la société en guise de justification comptable.<br>
    <strong>Fait pour servir et valoir ce que de droit.</strong>
  </p>

  ${person === 'Romain' ? `<div class="signature-bloc">
    Au Tampon, le ${dateJour}<br><br>
    <img src="data:image/png;base64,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Hjxo+nElVEn4WrVq2TfffBPFkdkFAQQQyEwBApnMvO9J8a737t3r8l7++c9/2vLlyz1fk3pcFLxosspUnFvCMwAHSDsBTTq5atUqW7p0qeup1KSufv1ir7yc733ve66S32233WaXXnpp2vn6/YZmzpxpsgzVVLFN95uGAAIIIBCeAIFMeE5sFSMB/RKp/5m/9NJLbj6LkydPejqyZjNX3st9993nEqM9HYydEUigQCBoWbFihQUeKpusXhi/mnJd1JupEuT6wk2uRmzlx4wZY4MHDw55UFWfmzNnTsj1rEAAAQQQyC1AIJPbg1dxEli3bp0LXjR0bOfOnZ7OopKzKmfbp08fV3Y2k0q3eoJj56QQOHHihH355Zf26aef5nqolLifQcv5GCo4oBnlf/KTn5hKJNPiI/DTn/7UJk6cGPLgd911l7355psh17MCAQQQQCC3AIFMbg9exVAgMHRMvS/6hdlLU5J++/btXfCiGdJV8YmGQDILKCjZsGGDy2lZs2aNC1o+++wzt+zMmTNxvXTNKXPNNde4UuXq6QnVNJ/JH//4Rzckk5yXUEqxW66/YQsXLgx5QAU6KptNQwABBBAIT4BAJjwntgpTQF/QNHRMs1bPmDHDTp06FeaewTfT0DH1vOihOShoCCSjgD73Kljx8ccfu3yvTz75xNauXetLCeRixYpZixYtrE2bNi4JX4n4mjxTbciQITZ69OigZApidL3VqlULup6FsRdQz5eC21DtsccesyeeeCLUapYjgAACCOQRIJDJA8LL6AT0P2cFL0rc3759e3QH+e9e+mLWtWtX69u3r3Xu3DmjZv32BMfOvglokkkl4OuhYEA9jvn1fMTywipXruxKH7dt29b00PwtoUofjx8/3h588MGgpx81apQLdIKuZGFcBCpVqmSa3DdU+/vf/273339/qNUsRwABBBDII0AgkweEl+ELHDt2zDTXyz/+8Q9XBvbcuXPh7xxky5YtW7rgpWfPnozTD+LDosQIqECFelg090fgsXXrVl8uRkMqNURMc4+0a9fOPWti13BbfoGMcnKYtDJcydhsV6JECTfhZaijvffee65kfKj1LEcAAQQQyC1AIJPbg1dhCCxbtswFL6+99pppXgQvrXz58m58fr9+/dzM5l6Oxb4IxEJg3759tnjx4pygRZ/3o0ePxuLQFz1G4cKFrVmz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" alt="Signature Romain Capdepont" style="height:80px;display:block;margin:8px 0">
    <strong>Romain Capdepont</strong>
  </div>` : `<div class="signature-bloc" style="display:flex;justify-content:space-between;gap:40px;flex-wrap:wrap">
    <div>
      Au Tampon, le ${dateJour}<br><br>
      ${P.feminin ? 'La salariée' : 'Le salarié'}<br>
      <div class="signature-line" style="margin-top:52px"></div>
      <strong>${P.nom}</strong>
    </div>
    <div>
      Pour Pull Up Événements<br><br>
      L'employeur<br>
      <div class="signature-line" style="margin-top:52px"></div>
      <strong>Romain Capdepont</strong>
    </div>
  </div>`}

<script>
function dlDoc() {
  const blob = new Blob([document.documentElement.outerHTML], {type:'text/html;charset=utf-8'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '${fileSlug}.html';
  a.click();
}
</script>
</body></html>`;

  const win = window.open('', '_blank');
  if (!win) { showToast('⚠️ Pop-up bloquée — autorise les pop-ups pour ce site dans ton navigateur.'); return; }
  win.document.write(html);
  win.document.close();
  win.focus();
  closeModal('exportPDF');
  } catch(err) { showToast('Erreur PDF : ' + err.message); console.error(err); }
}
