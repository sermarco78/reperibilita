(() => {
      const STORAGE_KEY = 'reperibilitaTelefonate_v1';

      const $ = id => document.getElementById(id);
      const els = {
        tabCurrent: $('tabCurrent'), tabArchive: $('tabArchive'),
        currentView: $('currentView'), archiveView: $('archiveView'),
        currentWeekLabel: $('currentWeekLabel'), caller: $('caller'), callDate: $('callDate'), callTime: $('callTime'),
        durationHours: $('durationHours'), reason: $('reason'), reasonFree: $('reasonFree'), onSite: $('onSite'),
        saveCall: $('saveCall'), currentCalls: $('currentCalls'), sumCalls: $('sumCalls'), sumDuration: $('sumDuration'), sumOnSite: $('sumOnSite'),
        archiveWeek: $('archiveWeek'), archiveList: $('archiveList'), exportBackup: $('exportBackup'), importBackupBtn: $('importBackupBtn'), importBackup: $('importBackup'),
        modal: $('modal'), modalTitle: $('modalTitle'), modalSummary: $('modalSummary'), modalCalls: $('modalCalls'), closeModal: $('closeModal')
      };

      const DEFAULT_REASONS = ['Apertura VPN', 'Allerta trapianto', 'Problema in Ellipse', 'Altro'];
      let editId = null;
      let state = loadState();

      // Turno: da lunedì 16:30 al lunedì successivo 8:00.
      // Dal lunedì alle 8:00 l'app passa alla settimana nuova.
      function weekKey(d) {
        const m = mondayOf(d);
        const switchAt = new Date(m); switchAt.setHours(8, 0, 0, 0);
        if (d < switchAt) m.setDate(m.getDate() - 7);
        return localDateISO(m);
      }

      function newWeek(start) {
        return { id: cryptoRandom(), start, end: localDateISO(nextMonday(parseISODate(start))), calls: [] };
      }

      // Porta la settimana corrente a oggi e mette ogni chiamata nella sua settimana.
      function syncWeek() {
        const nowKey = weekKey(new Date());
        const pending = state.currentWeek.calls;
        const changedWeek = state.currentWeek.start !== nowKey;
        if (changedWeek) {
          const i = state.archives.findIndex(w => w.start === nowKey);
          state.currentWeek = i >= 0 ? state.archives.splice(i, 1)[0] : newWeek(nowKey);
          pending.push(...state.currentWeek.calls);
        }
        state.currentWeek.calls = [];
        let moved = 0;
        pending.forEach(c => {
          const key = weekKey(new Date(`${c.date}T${c.time}`));
          if (key >= nowKey) { state.currentWeek.calls.push(c); return; }
          let w = state.archives.find(x => x.start === key);
          if (!w) { w = { ...newWeek(key), archivedAt: new Date().toISOString() }; state.archives.push(w); }
          w.calls.push(c);
          moved++;
        });
        if (changedWeek || moved) saveState();
        return changedWeek || moved > 0;
      }

      function renderReasons(selected) {
        const list = [...state.reasons.filter(r => r !== 'Altro'), 'Altro'];
        if (selected && !list.includes(selected)) list.unshift(selected);
        els.reason.innerHTML = list.map(r => `<option value="${escapeHtml(r)}">${r === 'Altro' ? 'Altro / freetext' : escapeHtml(r)}</option>`).join('');
        els.reason.value = selected || list[0];
      }

      function addReason() {
        const name = $('newReason').value.trim();
        if (!name) { $('newReason').focus(); return; }
        const existing = state.reasons.find(r => r.toLowerCase() === name.toLowerCase());
        if (!existing) { state.reasons.push(name); saveState(); }
        renderReasons(existing || name);
        $('newReason').value = '';
        $('newReasonBox').classList.add('hidden');
      }

      function removeReason() {
        const r = els.reason.value;
        if (r === 'Altro') { alert('La voce “Altro” non si può rimuovere.'); return; }
        if (!confirm(`Rimuovere “${r}” dalla lista? Le telefonate già salvate non cambiano.`)) return;
        state.reasons = state.reasons.filter(x => x !== r);
        saveState();
        renderReasons();
      }

      function localDateISO(d = new Date()) {
        const y = d.getFullYear();
        const m = String(d.getMonth()+1).padStart(2,'0');
        const day = String(d.getDate()).padStart(2,'0');
        return `${y}-${m}-${day}`;
      }

      function localTimeHM(d = new Date()) {
        return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
      }

      function mondayOf(date) {
        const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        const day = d.getDay();
        const diff = day === 0 ? -6 : 1 - day;
        d.setDate(d.getDate() + diff);
        d.setHours(0,0,0,0);
        return d;
      }

      function nextMonday(date) {
        const d = new Date(date);
        d.setDate(d.getDate() + 7);
        return d;
      }

      function parseISODate(s) {
        const [y,m,d] = s.split('-').map(Number);
        return new Date(y, m-1, d);
      }

      function formatDate(dateOrISO) {
        const d = typeof dateOrISO === 'string' ? parseISODate(dateOrISO) : dateOrISO;
        return new Intl.DateTimeFormat('it-IT', { day:'2-digit', month:'2-digit', year:'numeric' }).format(d);
      }

      function formatWeek(startISO, endISO) {
        return `Da lunedì ${formatDate(startISO)} ore 16:30 a lunedì ${formatDate(endISO)} ore 8:00`;
      }

      function defaultState() {
        const start = mondayOf(new Date());
        const end = nextMonday(start);
        return {
          version: 2,
          reasons: [...DEFAULT_REASONS],
          currentWeek: {
            id: cryptoRandom(),
            start: localDateISO(start),
            end: localDateISO(end),
            calls: []
          },
          archives: []
        };
      }

      function loadState() {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (!raw) return defaultState();
          const parsed = JSON.parse(raw);
          if (!parsed.currentWeek || !Array.isArray(parsed.archives)) return defaultState();
          const normalizeCall = call => {
            const normalized = { ...call, durationHours: callHours(call) || 1 };
            delete normalized.durationMinutes;
            return normalized;
          };
          parsed.currentWeek.calls = (parsed.currentWeek.calls || []).map(normalizeCall);
          parsed.archives = parsed.archives.map(w => ({ ...w, calls: (w.calls || []).map(normalizeCall) }));
          parsed.version = 2;
          if (!Array.isArray(parsed.reasons)) parsed.reasons = [...DEFAULT_REASONS];
          return parsed;
        } catch (e) {
          return defaultState();
        }
      }

      function saveState() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }

      function cryptoRandom() {
        if (window.crypto && crypto.getRandomValues) {
          const a = new Uint32Array(2); crypto.getRandomValues(a); return [...a].map(n => n.toString(36)).join('');
        }
        return Date.now().toString(36) + Math.random().toString(36).slice(2);
      }

      function resetForm() {
        const now = new Date();
        els.caller.value = '';
        els.callDate.value = localDateISO(now);
        els.callTime.value = localTimeHM(now);
        els.durationHours.value = 1;
        renderReasons();
        els.reasonFree.value = '';
        els.onSite.checked = false;
        editId = null;
        els.saveCall.textContent = 'Salva telefonata';
      }

      function callHours(call) {
        const hours = Number(call.durationHours) || 0;
        const legacyMinutes = Number(call.durationMinutes) || 0;
        return hours + (legacyMinutes / 60);
      }

      function formatHours(hours) {
        const value = Math.round((Number(hours) || 0) * 100) / 100;
        return `${value.toLocaleString('it-IT', { maximumFractionDigits: 2 })} h`;
      }

      function escapeHtml(str='') {
        return String(str).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
      }

      function callReasonText(c) {
        const free = (c.reasonFree || '').trim();
        if (c.reason === 'Altro') return free || 'Altro';
        return free ? `${c.reason} — ${free}` : c.reason;
      }

      function renderCurrent() {
        els.currentWeekLabel.textContent = formatWeek(state.currentWeek.start, state.currentWeek.end);
        const calls = [...state.currentWeek.calls].sort((a,b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
        const hours = calls.reduce((s,c)=>s+callHours(c),0);
        els.sumCalls.textContent = calls.length;
        els.sumDuration.textContent = formatHours(hours);
        els.sumOnSite.textContent = calls.filter(c=>c.onSite).length;

        if (!calls.length) {
          els.currentCalls.innerHTML = '<div class="empty">Nessuna telefonata registrata in questa settimana.</div>';
          return;
        }
        els.currentCalls.innerHTML = calls.map(c => `
          <div class="call-item">
            <div class="call-head">
              <div class="call-user">${escapeHtml(c.caller)}</div>
              <div class="call-date">${formatDate(c.date)}<br>${escapeHtml(c.time)}</div>
            </div>
            <div class="call-motive">${escapeHtml(callReasonText(c))}</div>
            <div class="chips">
              <span class="chip">Durata: ${formatHours(callHours(c))}</span>
              ${c.onSite ? '<span class="chip office">Intervento in sede</span>' : '<span class="chip">Da remoto</span>'}
            </div>
            <div class="item-actions">
              <button class="btn-small" data-edit="${c.id}">Modifica</button>
              <button class="btn-small btn-danger" data-delete="${c.id}">Elimina</button>
            </div>
          </div>`).join('');
      }

      function renderArchive() {
        if (!state.archives.length) {
          els.archiveList.innerHTML = '<div class="empty">Non ci sono ancora settimane archiviate.</div>';
          return;
        }
        const sorted = [...state.archives].sort((a,b)=>b.start.localeCompare(a.start));
        els.archiveList.innerHTML = sorted.map(w => {
          const hours = w.calls.reduce((s,c)=>s+callHours(c),0);
          const onsite = w.calls.filter(c=>c.onSite).length;
          return `
            <div class="archive-item">
              <div class="archive-title">${formatDate(w.start)} → ${formatDate(w.end)}</div>
              <div class="archive-meta">${w.calls.length} telefonate · ${formatHours(hours)} · ${onsite} in sede</div>
              <div class="archive-actions">
                <button class="btn-small" data-view-archive="${w.id}">Consulta</button>
                <button class="btn-small btn-danger" data-delete-archive="${w.id}">Elimina archivio</button>
              </div>
            </div>`;
        }).join('');
      }

      function renderAll() { renderCurrent(); renderArchive(); }

      function switchTab(which) {
        const current = which === 'current';
        els.currentView.classList.toggle('hidden', !current);
        els.archiveView.classList.toggle('hidden', current);
        els.tabCurrent.classList.toggle('active', current);
        els.tabArchive.classList.toggle('active', !current);
      }

      function getFormCall() {
        const caller = els.caller.value.trim();
        if (!caller) { alert('Inserisci l’utente che ha chiamato.'); els.caller.focus(); return null; }
        if (!els.callDate.value || !els.callTime.value) { alert('Inserisci data e ora.'); return null; }
        let h = Math.max(0, Number(els.durationHours.value) || 0);
        if (h <= 0) { alert('La durata deve essere maggiore di zero.'); return null; }
        return {
          id: editId || cryptoRandom(),
          caller,
          date: els.callDate.value,
          time: els.callTime.value,
          durationHours: h,
          reason: els.reason.value,
          reasonFree: els.reasonFree.value.trim(),
          onSite: els.onSite.checked,
          updatedAt: new Date().toISOString()
        };
      }

      function editCall(id) {
        const c = state.currentWeek.calls.find(x=>x.id===id);
        if (!c) return;
        editId = id;
        els.caller.value = c.caller;
        els.callDate.value = c.date;
        els.callTime.value = c.time;
        els.durationHours.value = callHours(c);
        renderReasons(c.reason);
        els.reasonFree.value = c.reasonFree || '';
        els.onSite.checked = !!c.onSite;
        els.saveCall.textContent = 'Salva modifiche';
        window.scrollTo({top:0, behavior:'smooth'});
      }

      function openArchive(id) {
        const w = state.archives.find(x=>x.id===id);
        if (!w) return;
        els.modalTitle.textContent = `Settimana ${formatDate(w.start)} → ${formatDate(w.end)}`;
        const hours = w.calls.reduce((s,c)=>s+callHours(c),0);
        const onsite = w.calls.filter(c=>c.onSite).length;
        els.modalSummary.innerHTML = `
          <div class="summary-box"><strong>${w.calls.length}</strong><span>telefonate</span></div>
          <div class="summary-box"><strong>${formatHours(hours)}</strong><span>durata totale</span></div>
          <div class="summary-box"><strong>${onsite}</strong><span>in sede</span></div>`;
        const calls = [...w.calls].sort((a,b)=>`${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
        els.modalCalls.innerHTML = calls.length ? calls.map(c => `
          <div class="call-item">
            <div class="call-head">
              <div class="call-user">${escapeHtml(c.caller)}</div>
              <div class="call-date">${formatDate(c.date)}<br>${escapeHtml(c.time)}</div>
            </div>
            <div class="call-motive">${escapeHtml(callReasonText(c))}</div>
            <div class="chips">
              <span class="chip">Durata: ${formatHours(callHours(c))}</span>
              ${c.onSite ? '<span class="chip office">Intervento in sede</span>' : '<span class="chip">Da remoto</span>'}
            </div>
          </div>`).join('') : '<div class="empty">Settimana senza telefonate.</div>';
        els.modal.classList.remove('hidden');
      }

      function exportBackup() {
        const stamp = localDateISO(new Date());
        const blob = new Blob([JSON.stringify(state, null, 2)], {type:'application/json'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `reperibilita_backup_${stamp}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(()=>URL.revokeObjectURL(url), 1500);
      }

      function importBackup(file) {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const data = JSON.parse(reader.result);
            if (!data || !data.currentWeek || !Array.isArray(data.archives) || !Array.isArray(data.currentWeek.calls)) throw new Error('Formato non valido');
            if (!confirm('Importando il backup sostituirai tutti i dati attuali. Continuare?')) return;
            state = data;
            if (!Array.isArray(state.reasons)) state.reasons = [...DEFAULT_REASONS];
            syncWeek();
            saveState();
            resetForm();
            renderAll();
            switchTab('current');
            alert('Backup importato correttamente.');
          } catch (e) {
            alert('Il file selezionato non è un backup valido di questa applicazione.');
          } finally {
            els.importBackup.value = '';
          }
        };
        reader.readAsText(file);
      }

      els.tabCurrent.addEventListener('click', ()=>switchTab('current'));
      els.tabArchive.addEventListener('click', ()=>switchTab('archive'));

      els.saveCall.addEventListener('click', () => {
        const c = getFormCall(); if (!c) return;
        syncWeek();
        const without = list => list.filter(x => x.id !== c.id);
        state.currentWeek.calls = without(state.currentWeek.calls);
        state.archives.forEach(w => { w.calls = without(w.calls); });
        state.currentWeek.calls.push(c);
        syncWeek();
        saveState();
        const inCurrent = state.currentWeek.calls.some(x => x.id === c.id);
        resetForm();
        renderAll();
        if (!inCurrent) alert('La data è di una settimana passata: la telefonata è nell’Archivio.');
      });

      els.currentCalls.addEventListener('click', e => {
        const edit = e.target.closest('[data-edit]');
        const del = e.target.closest('[data-delete]');
        if (edit) editCall(edit.dataset.edit);
        if (del) {
          if (!confirm('Eliminare questa telefonata?')) return;
          state.currentWeek.calls = state.currentWeek.calls.filter(c=>c.id!==del.dataset.delete);
          saveState(); renderCurrent();
          if (editId === del.dataset.delete) resetForm();
        }
      });

      $('showNewReason').addEventListener('click', () => { $('newReasonBox').classList.toggle('hidden'); $('newReason').focus(); });
      $('addReason').addEventListener('click', addReason);
      $('newReason').addEventListener('keydown', e => { if (e.key === 'Enter') addReason(); });
      $('removeReason').addEventListener('click', removeReason);

      // Aggiorna la settimana anche se l'app resta aperta o torna in primo piano.
      const refreshWeek = () => { if (syncWeek()) renderAll(); };
      document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshWeek(); });
      setInterval(refreshWeek, 60000);
      els.archiveList.addEventListener('click', e => {
        const view = e.target.closest('[data-view-archive]');
        const del = e.target.closest('[data-delete-archive]');
        if (view) openArchive(view.dataset.viewArchive);
        if (del) {
          if (!confirm('Eliminare definitivamente questa settimana archiviata?')) return;
          state.archives = state.archives.filter(w=>w.id!==del.dataset.deleteArchive);
          saveState(); renderArchive();
        }
      });

      els.closeModal.addEventListener('click', ()=>els.modal.classList.add('hidden'));
      els.modal.addEventListener('click', e => { if (e.target === els.modal) els.modal.classList.add('hidden'); });
      els.exportBackup.addEventListener('click', exportBackup);
      els.importBackupBtn.addEventListener('click', ()=>els.importBackup.click());
      els.importBackup.addEventListener('change', e => { if (e.target.files && e.target.files[0]) importBackup(e.target.files[0]); });

      syncWeek();
      resetForm();
      renderAll();
    })();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  });
}

