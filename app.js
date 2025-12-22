(() => {
  "use strict";

  const qs = (sel, root = document) => root.querySelector(sel);
  const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const PREF_KEY = "todo.ui.prefs.v1";

  const el = {
    refreshBtn: qs("#refreshBtn"),
    openAddBtn: qs("#openAddBtn"),
    addDrawer: qs("#addDrawer"),
    addTaskForm: qs("#addTaskForm"),
    taskTitle: qs("#taskTitle"),
    taskDate: qs("#taskDate"),
    searchInput: qs("#searchInput"),
    clearSearchBtn: qs("#clearSearchBtn"),
    filtersBtn: qs("#filtersBtn"),
    tasksPanel: qs("#tasksPanel"),
    completedPanel: qs("#completedPanel"),
    tasksList: qs("#tasksList"),
    completedDaySelect: qs("#completedDaySelect"),
    completedList: qs("#completedList"),
    completedInfo: qs("#completedInfo"),
    completedMoreBtn: qs("#completedMoreBtn"),
    appStats: qs("#appStats"),
    tabs: qsa(".tab"),
    toastRegion: qs("#toastRegion"),

    modalOverlay: qs("#modalOverlay"),
    modalTitle: qs("#modalTitle"),
    modalMessage: qs("#modalMessage"),
    modalField: qs("#modalField"),
    modalLabel: qs("#modalLabel"),
    modalInput: qs("#modalInput"),
    modalCloseBtn: qs("#modalCloseBtn"),
    modalCancelBtn: qs("#modalCancelBtn"),
    modalOkBtn: qs("#modalOkBtn"),

    filtersOverlay: qs("#filtersOverlay"),
    filtersCloseBtn: qs("#filtersCloseBtn"),
    filtersDoneBtn: qs("#filtersDoneBtn"),
    filterHasSubtasks: qs("#filterHasSubtasks"),
    sortSelect: qs("#sortSelect"),
    expandAllBtn: qs("#expandAllBtn"),
    collapseAllBtn: qs("#collapseAllBtn"),
    resetFiltersBtn: qs("#resetFiltersBtn")
  };

  const state = {
    tasks: [],
    tab: "undone", // undone | completed | all
    query: "",
    hasSubtasksOnly: false,
    sort: "newest", // newest | oldest (tasks: createdAt, completed: completedAt)
    expanded: new Set(),
    subFormOpen: new Set(),
    completedDay: "",
    completedPage: 1,
    pageSize: 20,
    loading: true,
    busy: 0
  };

  const fmt = new Intl.DateTimeFormat("ar", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });

  const escapeHtml = (s) =>
    String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#039;" }[m]));

  const normalize = (s) => String(s || "").trim().toLowerCase().normalize("NFKC");
  const dayKey = (iso) => (typeof iso === "string" ? iso.slice(0, 10) : "");
  const todayInputValue = () => {
    const d = new Date();
    const tzOffsetMs = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - tzOffsetMs).toISOString().slice(0, 10);
  };
  const isOnOrBeforeToday = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return true;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const day = new Date(d);
    day.setHours(0, 0, 0, 0);
    return day.getTime() <= today.getTime();
  };
  const formatDate = (iso) => {
    if (!iso) return "-";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "-" : fmt.format(d);
  };

  let renderQueued = false;
  let saveTimer = 0;

  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      render();
    });
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(savePrefs, 150);
  }

  function savePrefs() {
    const prefs = {
      tab: state.tab,
      query: state.query,
      hasSubtasksOnly: state.hasSubtasksOnly,
      sort: state.sort,
      completedDay: state.completedDay
    };
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) { /* ignore */ }
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREF_KEY);
      if (!raw) return;
      const p = JSON.parse(raw) || {};
      if (p.tab === "undone" || p.tab === "completed" || p.tab === "all") state.tab = p.tab;
      if (typeof p.query === "string") state.query = p.query;
      if (typeof p.hasSubtasksOnly === "boolean") state.hasSubtasksOnly = p.hasSubtasksOnly;
      if (p.sort === "newest" || p.sort === "oldest") state.sort = p.sort;
      if (typeof p.completedDay === "string") state.completedDay = p.completedDay;
    } catch (_) { /* ignore */ }
  }

  async function api(action, { method = "GET", body } = {}) {
    const res = await fetch(`api.php?action=${encodeURIComponent(action)}`, {
      method,
      cache: "no-store",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    let data = {};
    try { data = await res.json(); } catch (_) { /* ignore */ }
    if (!res.ok) throw new Error((data && data.error) || "حدث خطأ أثناء الاتصال بالخادم.");
    return data;
  }

  function setBusy(on) {
    state.busy = Math.max(0, state.busy + (on ? 1 : -1));
    const disabled = state.busy > 0;
    el.refreshBtn.disabled = disabled;
    el.openAddBtn.disabled = disabled;
    el.filtersBtn.disabled = disabled;
    el.modalOkBtn.disabled = disabled;
    el.modalCancelBtn.disabled = disabled;
    el.modalCloseBtn.disabled = disabled;
    el.filtersDoneBtn.disabled = disabled;
    el.filtersCloseBtn.disabled = disabled;
  }

  function toast(message, type = "info", { duration = 3200 } = {}) {
    const node = document.createElement("div");
    node.className = `toast ${type === "error" ? "error" : type === "success" ? "success" : ""}`.trim();
    node.innerHTML = `<div class="toast__msg">${escapeHtml(message)}</div><div class="toast__actions"><button class="toast__btn" type="button">إغلاق</button></div>`;
    qs(".toast__btn", node).addEventListener("click", () => node.remove());
    el.toastRegion.appendChild(node);
    setTimeout(() => node.isConnected && node.remove(), duration);
  }

  let lastFocus = null;
  const modal = { kind: null, resolve: null };

  function openOverlay(overlay) {
    lastFocus = document.activeElement;
    document.documentElement.classList.add("noScroll");
    overlay.hidden = false;
  }

  function closeOverlay(overlay) {
    overlay.hidden = true;
    document.documentElement.classList.remove("noScroll");
    if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
    lastFocus = null;
  }

  function closeModal(result) {
    if (typeof modal.resolve === "function") modal.resolve(result);
    modal.kind = null;
    modal.resolve = null;
    closeOverlay(el.modalOverlay);
  }

  function promptModal({ title, label, value, placeholder, okText = "حفظ" }) {
    el.modalTitle.textContent = title;
    el.modalMessage.hidden = true;
    el.modalField.hidden = false;
    el.modalLabel.textContent = label || "العنوان";
    el.modalInput.value = value || "";
    el.modalInput.placeholder = placeholder || "";
    el.modalOkBtn.textContent = okText;
    el.modalOkBtn.classList.remove("danger");
    el.modalOkBtn.classList.add("primary");
    openOverlay(el.modalOverlay);
    setTimeout(() => el.modalInput.focus(), 0);
    return new Promise((resolve) => {
      modal.kind = "prompt";
      modal.resolve = resolve;
    });
  }

  function confirmModal({ title, message, okText = "حذف" }) {
    el.modalTitle.textContent = title;
    el.modalField.hidden = true;
    el.modalMessage.hidden = false;
    el.modalMessage.textContent = message;
    el.modalOkBtn.textContent = okText;
    el.modalOkBtn.classList.remove("primary");
    el.modalOkBtn.classList.add("danger");
    openOverlay(el.modalOverlay);
    setTimeout(() => el.modalCancelBtn.focus(), 0);
    return new Promise((resolve) => {
      modal.kind = "confirm";
      modal.resolve = resolve;
    });
  }

  function openFilters() {
    el.filtersBtn.setAttribute("aria-expanded", "true");
    el.filterHasSubtasks.checked = state.hasSubtasksOnly;
    el.sortSelect.value = state.sort;
    openOverlay(el.filtersOverlay);
    setTimeout(() => el.filterHasSubtasks.focus(), 0);
  }

  function closeFilters() {
    el.filtersBtn.setAttribute("aria-expanded", "false");
    closeOverlay(el.filtersOverlay);
  }

  function toggleAddDrawer(forceOpen) {
    const open = typeof forceOpen === "boolean" ? forceOpen : el.addDrawer.hidden;
    el.addDrawer.hidden = !open;
    el.openAddBtn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      if (el.taskDate && !el.taskDate.value) el.taskDate.value = todayInputValue();
      setTimeout(() => el.taskTitle.focus(), 0);
    }
  }

  function findTask(id) {
    return state.tasks.find((t) => t && t.id === id) || null;
  }

  function upsertTask(task) {
    if (!task || !task.id) return;
    const idx = state.tasks.findIndex((t) => t.id === task.id);
    if (idx === -1) state.tasks.unshift(task);
    else state.tasks[idx] = task;
  }

  function removeTask(id) {
    state.tasks = state.tasks.filter((t) => t.id !== id);
    state.expanded.delete(id);
    state.subFormOpen.delete(id);
  }

  function subStats(t) {
    const subs = Array.isArray(t.subtasks) ? t.subtasks : [];
    const total = subs.length;
    let done = 0;
    for (const s of subs) if (s && s.done) done += 1;
    return { total, done, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  function getMainTasks() {
    const q = normalize(state.query);
    const base = state.sort === "oldest" ? Array.from(state.tasks).reverse() : state.tasks;
    return base.filter((t) => {
      if (!t) return false;
      if (state.tab === "undone" && t.done) return false;
      if (state.tab === "all") { /* keep */ } else if (state.tab !== "undone") return false;
      if (!t.done && !isOnOrBeforeToday(t.createdAt)) return false;
      const subs = Array.isArray(t.subtasks) ? t.subtasks : [];
      if (state.hasSubtasksOnly && subs.length === 0) return false;
      return !q || normalize(t.title).includes(q);
    });
  }

  function getCompletedDays() {
    const m = new Map();
    for (const t of state.tasks) {
      if (!t || !t.done || !t.completedAt) continue;
      const d = dayKey(t.completedAt);
      if (!d) continue;
      m.set(d, (m.get(d) || 0) + 1);
    }
    return Array.from(m.entries()).sort((a, b) => b[0].localeCompare(a[0])).map(([day, count]) => ({ day, count }));
  }

  function ensureCompletedDay(days) {
    if (!days.length) {
      state.completedDay = "";
      state.completedPage = 1;
      return;
    }
    if (!state.completedDay || !days.some((d) => d.day === state.completedDay)) {
      state.completedDay = days[0].day;
      state.completedPage = 1;
    }
  }

  function getCompletedTasksForDay(day) {
    const q = normalize(state.query);
    let out = state.tasks.filter((t) => t && t.done && dayKey(t.completedAt) === day);
    if (q) out = out.filter((t) => normalize(t.title).includes(q));
    out.sort((a, b) => {
      const ta = Date.parse(a.completedAt || "") || 0;
      const tb = Date.parse(b.completedAt || "") || 0;
      return state.sort === "oldest" ? ta - tb : tb - ta;
    });
    return out;
  }

  function emptyState(title, text, actionsHtml = "") {
    return `<div class="emptyState"><div class="emptyState__title">${escapeHtml(title)}</div><div class="emptyState__text">${escapeHtml(text)}</div>${actionsHtml ? `<div class="emptyState__actions">${actionsHtml}</div>` : ""}</div>`;
  }

  function renderTaskBody(t) {
    const id = t.id;
    const subs = Array.isArray(t.subtasks) ? t.subtasks : [];
    const showForm = state.subFormOpen.has(id);

    const listHtml = subs.length
      ? subs.map((s) => {
          const doneCls = s.done ? "done" : "";
          return `<div class="subRow"><div class="subLeft">
          <input type="checkbox" data-action="toggle-sub" data-id="${escapeHtml(id)}" data-sid="${escapeHtml(s.id)}" ${s.done ? "checked" : ""}/>
          <div class="subContent"><div class="subTitle ${doneCls}">${escapeHtml(s.title)}</div>
     
          
          </div>
          
          <div class="subActions">
          <button class="iconBtn ghost" type="button" data-action="edit-sub" data-id="${escapeHtml(id)}" data-sid="${escapeHtml(s.id)}" aria-label="تعديل">✎</button>
          <button class="iconBtn danger" type="button" data-action="delete-sub" data-id="${escapeHtml(id)}" data-sid="${escapeHtml(s.id)}" aria-label="حذف">🗑</button>
          </div>
          </div>
          <div class="subMeta">أنشئت: ${formatDate(s.createdAt)} • اكتملت: ${formatDate(s.completedAt)}</div>
         
          
          </div>`;
        }).join("")
      : emptyState("لا توجد مهام فرعية", "اضغط إضافة لإنشاء أول مهمة فرعية.", `<button class="btn primary" type="button" data-action="toggle-sub-form" data-id="${escapeHtml(id)}">＋ إضافة</button>`);

    return `<div class="subHeader"><div class="subHeaderTitle">المهام الفرعية</div><button class="btn ghost" type="button" data-action="toggle-sub-form" data-id="${escapeHtml(id)}">＋ <span>إضافة</span></button></div><div class="subList">${listHtml}</div><form class="subAddForm" data-action="add-subtask" data-id="${escapeHtml(id)}" ${showForm ? "" : "hidden"} autocomplete="off"><label class="field"><span class="field__label">مهمة فرعية جديدة</span><input type="text" maxlength="120" placeholder="اكتب مهمة فرعية..." required /></label><button class="btn primary" type="submit">إضافة</button></form>`;
  }

  function renderTaskCard(t) {
    const { total, done, pct } = subStats(t);
    const expanded = state.expanded.has(t.id);
    const bodyId = `taskBody_${t.id}`;
    const pill =   t.done ? `<span class="pill success">مكتملة</span>` : `<span class="pill">${total ? "جارية" : "بدون مهام"}</span>`;
    const progress = total ? `<div class="progressRow"><div class="progressBar" style="--p:${pct}%"><span></span></div><div class="progressText">${done}/${total}</div></div>` : "";
    const body = expanded ? renderTaskBody(t) : "";
    return `<article class="taskCard ${expanded ? "is-expanded" : ""}" data-id="${escapeHtml(t.id)}">
    <div class="taskHeader">
      <button class="taskMainBtn" type="button" data-action="toggle-task" data-id="${escapeHtml(t.id)}" aria-expanded="${expanded ? "true" : "false"}" aria-controls="${escapeHtml(bodyId)}">
        <span class="taskChevron" aria-hidden="true">▾</span>
        <div class="taskText">
          <div class="taskTitleRow">
            <h3 class="taskTitle">${escapeHtml(t.title)}</h3>
                ${pill}

          

      </button>

                  <!-- Actions    -->
            <div class="taskActions">
              <button class="iconBtn ghost" type="button" data-action="edit-task" data-id="${escapeHtml(t.id)}" aria-label="تعديل">✎</button>
              <button class="iconBtn danger" type="button" data-action="delete-task" data-id="${escapeHtml(t.id)}" aria-label="حذف">🗑</button>
          
            </div>
          </div>

                    <div class="metaLine"><span>أنشئت: ${formatDate(t.createdAt)}</span>
          <span>اكتملت: ${t.done ? formatDate(t.completedAt) : "—"}</span></div>
          ${progress}
        </div>
    </div>
    
    <div class="taskBody" id="${escapeHtml(bodyId)}">${body}</div>
    </article>`;
  }

  function renderTasks() {
    if (state.loading) {
      el.tasksList.innerHTML = `<div class="skeletonCard"></div><div class="skeletonCard"></div><div class="skeletonCard"></div>`;
      return;
    }

    const items = getMainTasks();
    if (!items.length) {
      const hasAny = state.tasks.length > 0;
      el.tasksList.innerHTML = hasAny
        ? emptyState("لا توجد نتائج", "جرّب تعديل البحث/الفلترة أو فتح تبويب \"الكل\".", `<button class="btn" type="button" data-action="clear-search">مسح البحث</button><button class="btn ghost" type="button" data-action="reset-filters">إعادة ضبط</button>`)
        : emptyState("لا توجد مهام بعد", "ابدأ بإضافة مهمة، ثم أضف داخلها مهاماً فرعية.", `<button class="btn primary" type="button" data-action="open-add">＋ إضافة أول مهمة</button>`);
      return;
    }

    el.tasksList.innerHTML = items.map(renderTaskCard).join("");
  }

  function renderCompleted() {
    if (state.loading) {
      el.completedList.innerHTML = `<div class="skeletonCard"></div><div class="skeletonCard"></div>`;
      el.completedInfo.textContent = "";
      el.completedDaySelect.innerHTML = `<option value="">اختر يوماً...</option>`;
      el.completedMoreBtn.hidden = true;
      return;
    }

    const days = getCompletedDays();
    ensureCompletedDay(days);

    el.completedDaySelect.innerHTML = `<option value="">اختر يوماً...</option>` + days.map((d) => `<option value="${escapeHtml(d.day)}">${escapeHtml(`${d.day} (${d.count})`)}</option>`).join("");
    el.completedDaySelect.disabled = !days.length;
    el.completedDaySelect.value = state.completedDay || "";

    if (!days.length) {
      el.completedInfo.textContent = "لا توجد مهام مكتملة بعد.";
      el.completedList.innerHTML = emptyState("لا يوجد مكتمل", "عند إكمال كل المهام الفرعية لمهمة ما، ستظهر هنا حسب يوم الإكمال.", `<button class="btn primary" type="button" data-action="switch-tab" data-tab="undone">اذهب لغير المنجز</button>`);
      el.completedMoreBtn.hidden = true;
      return;
    }

    if (!state.completedDay) {
      el.completedList.innerHTML = emptyState("اختر يوماً", "اختر يوماً من القائمة لعرض المهام المكتملة.");
      el.completedInfo.textContent = "";
      el.completedMoreBtn.hidden = true;
      return;
    }

    const all = getCompletedTasksForDay(state.completedDay);
    const total = all.length;
    const shown = state.completedPage * state.pageSize;
    const slice = all.slice(0, shown);

    el.completedInfo.textContent = `المكتمل بتاريخ ${state.completedDay}: ${total}`;
    el.completedList.innerHTML = slice.length ? slice.map(renderTaskCard).join("") : emptyState("لا يوجد بهذا اليوم", "جرّب اختيار يوم آخر.");
    el.completedMoreBtn.hidden = slice.length >= total;
  }

  function renderStats() {
    if (!el.appStats) return;
    if (state.loading) { el.appStats.textContent = "جارٍ التحميل..."; return; }
    const total = state.tasks.length;
    const undone = state.tasks.filter((t) => t && !t.done).length;
    el.appStats.textContent = `إجمالي: ${total} • غير منجز: ${undone} • مكتمل: ${total - undone}`;
  }

  function renderTabs() {
    for (const b of el.tabs) {
      const active = b.dataset.tab === state.tab;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    }
    el.tasksPanel.hidden = state.tab === "completed";
    el.completedPanel.hidden = state.tab !== "completed";
  }

  function render() {
    renderTabs();
    renderStats();
    if (state.tab === "completed") renderCompleted();
    else renderTasks();
    if (el.searchInput.value !== state.query) el.searchInput.value = state.query;
    el.clearSearchBtn.hidden = !state.query;
  }

  async function loadTasks({ silent = false } = {}) {
    if (!silent) { state.loading = true; scheduleRender(); }
    try {
      const data = await api("tasks");
      state.tasks = Array.isArray(data.tasks) ? data.tasks : [];

      const ids = new Set(state.tasks.map((t) => t && t.id).filter(Boolean));
      state.expanded = new Set(Array.from(state.expanded).filter((id) => ids.has(id)));
      state.subFormOpen = new Set(Array.from(state.subFormOpen).filter((id) => ids.has(id)));
    } catch (err) {
      toast(err.message || "تعذر تحميل المهام.", "error", { duration: 4200 });
    } finally {
      state.loading = false;
      scheduleRender();
    }
  }

  function ensureBody(card, id) {
    const body = qs(".taskBody", card);
    if (!body || body.childElementCount) return;
    const t = findTask(id);
    if (t) body.innerHTML = renderTaskBody(t);
  }

  function setExpanded(card, id, expanded) {
    if (expanded) state.expanded.add(id);
    else { state.expanded.delete(id); state.subFormOpen.delete(id); }
    card.classList.toggle("is-expanded", expanded);
    const btn = qs('[data-action="toggle-task"]', card);
    if (btn) btn.setAttribute("aria-expanded", expanded ? "true" : "false");
    if (expanded) ensureBody(card, id);
  }

  function setSubForm(card, id, show) {
    if (show) state.subFormOpen.add(id);
    else state.subFormOpen.delete(id);
    ensureBody(card, id);
    const form = qs('form[data-action="add-subtask"]', card);
    if (form) form.hidden = !show;
    if (show) {
      const input = qs('input[type="text"]', form);
      if (input) setTimeout(() => input.focus(), 0);
    }
  }

  async function onAddTask(e) {
    e.preventDefault();
    if (state.busy) return;
    const title = (el.taskTitle.value || "").trim();
    const dateStr = el.taskDate ? (el.taskDate.value || "").trim() : "";
    const createdAt = dateStr || todayInputValue();
    if (!title) { toast("اكتب عنوان المهمة أولاً.", "error"); el.taskTitle.focus(); return; }
    if (Number.isNaN(Date.parse(createdAt))) { toast("التاريخ غير صالح.", "error"); el.taskDate && el.taskDate.focus(); return; }
    setBusy(true);
    try {
      const { task } = await api("addTask", { method: "POST", body: { title, createdAt } });
      if (task) {
        upsertTask(task);
        state.tab = "undone";
        state.expanded.add(task.id);
        state.subFormOpen.add(task.id);
        el.taskTitle.value = "";
        if (el.taskDate) el.taskDate.value = todayInputValue();
        toggleAddDrawer(false);
        toast("تمت إضافة المهمة. أضف مهاماً فرعية داخلها.", "success");
        scheduleSave();
        render();
        const card = qs(`.taskCard[data-id="${task.id}"]`);
        if (card) setSubForm(card, task.id, true);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (err) {
      toast(err.message || "تعذر إضافة المهمة.", "error", { duration: 4200 });
    } finally {
      setBusy(false);
    }
  }

  async function onMainClick(e) {
    const target = e.target;
    if (!(target instanceof Element)) return;
    const a = target.closest("[data-action]");
    if (!a) return;
    const action = a.dataset.action;

    if (action === "open-add") return toggleAddDrawer(true);
    if (action === "clear-search") { state.query = ""; scheduleSave(); scheduleRender(); return; }
    if (action === "reset-filters") { state.hasSubtasksOnly = false; state.sort = "newest"; scheduleSave(); scheduleRender(); return; }
    if (action === "switch-tab") {
      const tab = a.dataset.tab;
      if (tab === "undone" || tab === "completed" || tab === "all") {
        state.tab = tab; state.completedPage = 1; scheduleSave(); scheduleRender();
      }
      return;
    }

    const id = a.dataset.id;
    const sid = a.dataset.sid;
    const card = a.closest(".taskCard");
    if (!id) return;

    if (action === "toggle-task" && card) {
      setExpanded(card, id, !card.classList.contains("is-expanded"));
      return;
    }

    if (action === "toggle-sub-form" && card) {
      if (!state.expanded.has(id)) setExpanded(card, id, true);
      setSubForm(card, id, !state.subFormOpen.has(id));
      return;
    }

    if (state.busy) return;

    if (action === "edit-task") {
      const t = findTask(id);
      if (!t) return;
      const next = await promptModal({ title: "تعديل مهمة", label: "العنوان", value: t.title, placeholder: "اكتب العنوان..." });
      if (next == null) return;
      const title = String(next).trim();
      if (!title) { toast("العنوان لا يمكن أن يكون فارغاً.", "error"); return; }
      setBusy(true);
      try {
        const data = await api("editTask", { method: "POST", body: { id, title } });
        if (data && data.task) upsertTask(data.task);
        toast("تم حفظ التعديل.", "success");
        scheduleRender();
      } catch (err) {
        toast(err.message || "تعذر تعديل المهمة.", "error", { duration: 4200 });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (action === "delete-task") {
      const ok = await confirmModal({ title: "حذف مهمة", message: "هل تريد حذف هذه المهمة وكل مهامها الفرعية؟ لا يمكن التراجع.", okText: "حذف" });
      if (!ok) return;
      setBusy(true);
      try {
        await api("deleteTask", { method: "POST", body: { id } });
        removeTask(id);
        toast("تم حذف المهمة.", "success");
        scheduleRender();
      } catch (err) {
        toast(err.message || "تعذر حذف المهمة.", "error", { duration: 4200 });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (action === "edit-sub" && sid) {
      const t = findTask(id);
      const subs = t && Array.isArray(t.subtasks) ? t.subtasks : [];
      const s = subs.find((x) => x && x.id === sid);
      if (!s) return;
      const next = await promptModal({ title: "تعديل مهمة فرعية", label: "العنوان", value: s.title, placeholder: "اكتب العنوان..." });
      if (next == null) return;
      const title = String(next).trim();
      if (!title) { toast("العنوان لا يمكن أن يكون فارغاً.", "error"); return; }
      setBusy(true);
      try {
        const data = await api("editSubtask", { method: "POST", body: { id, sid, title } });
        if (data && data.task) upsertTask(data.task);
        toast("تم حفظ التعديل.", "success");
        scheduleRender();
      } catch (err) {
        toast(err.message || "تعذر تعديل المهمة الفرعية.", "error", { duration: 4200 });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (action === "delete-sub" && sid) {
      const ok = await confirmModal({ title: "حذف مهمة فرعية", message: "هل تريد حذف هذه المهمة الفرعية؟ لا يمكن التراجع.", okText: "حذف" });
      if (!ok) return;
      setBusy(true);
      try {
        const data = await api("deleteSubtask", { method: "POST", body: { id, sid } });
        if (data && data.task) upsertTask(data.task);
        toast("تم حذف المهمة الفرعية.", "success");
        scheduleRender();
      } catch (err) {
        toast(err.message || "تعذر حذف المهمة الفرعية.", "error", { duration: 4200 });
      } finally {
        setBusy(false);
      }
      return;
    }
  }

  async function onMainChange(e) {
    const cb = e.target.closest('[data-action="toggle-sub"]');
    if (!cb) return;
    if (state.busy) return;
    const id = cb.getAttribute("data-id");
    const sid = cb.getAttribute("data-sid");
    if (!id || !sid) return;
    setBusy(true);
    try {
      const data = await api("toggleSubtask", { method: "POST", body: { id, sid } });
      if (data && data.task) upsertTask(data.task);
      scheduleRender();
    } catch (err) {
      toast(err.message || "تعذر تحديث الحالة.", "error", { duration: 4200 });
    } finally {
      setBusy(false);
    }
  }

  async function onMainSubmit(e) {
    const form = e.target.closest('form[data-action="add-subtask"]');
    if (!form) return;
    e.preventDefault();
    if (state.busy) return;
    const id = form.dataset.id;
    const input = qs('input[type="text"]', form);
    const title = input ? (input.value || "").trim() : "";
    if (!id || !title) { toast("اكتب عنوان المهمة الفرعية أولاً.", "error"); input && input.focus(); return; }
    setBusy(true);
    try {
      const data = await api("addSubtask", { method: "POST", body: { id, title } });
      if (data && data.task) upsertTask(data.task);
      toast("تمت إضافة المهمة الفرعية.", "success");
      if (input) input.value = "";
      state.expanded.add(id);
      state.subFormOpen.add(id);
      scheduleRender();
      const card = qs(`.taskCard[data-id="${id}"]`);
      if (card) setSubForm(card, id, true);
    } catch (err) {
      toast(err.message || "تعذر إضافة المهمة الفرعية.", "error", { duration: 4200 });
    } finally {
      setBusy(false);
    }
  }

  function initEvents() {
    el.openAddBtn.addEventListener("click", () => toggleAddDrawer());
    el.refreshBtn.addEventListener("click", () => loadTasks());
    el.addTaskForm.addEventListener("submit", onAddTask);

    el.searchInput.addEventListener("input", () => {
      state.query = el.searchInput.value || "";
      el.clearSearchBtn.hidden = !state.query;
      scheduleSave();
      scheduleRender();
    });
    el.clearSearchBtn.addEventListener("click", () => {
      state.query = "";
      el.searchInput.value = "";
      el.clearSearchBtn.hidden = true;
      scheduleSave();
      scheduleRender();
      el.searchInput.focus();
    });

    for (const b of el.tabs) {
      b.addEventListener("click", () => {
        const tab = b.dataset.tab;
        if (tab !== "undone" && tab !== "completed" && tab !== "all") return;
        state.tab = tab;
        state.completedPage = 1;
        scheduleSave();
        scheduleRender();
      });
    }

    el.completedDaySelect.addEventListener("change", () => {
      state.completedDay = el.completedDaySelect.value || "";
      state.completedPage = 1;
      scheduleSave();
      scheduleRender();
    });
    el.completedMoreBtn.addEventListener("click", () => {
      state.completedPage += 1;
      scheduleRender();
    });

    el.filtersBtn.addEventListener("click", openFilters);
    el.filtersCloseBtn.addEventListener("click", closeFilters);
    el.filtersDoneBtn.addEventListener("click", closeFilters);
    el.filterHasSubtasks.addEventListener("change", () => {
      state.hasSubtasksOnly = !!el.filterHasSubtasks.checked;
      scheduleSave();
      scheduleRender();
    });
    el.sortSelect.addEventListener("change", () => {
      state.sort = el.sortSelect.value === "oldest" ? "oldest" : "newest";
      scheduleSave();
      scheduleRender();
    });

    el.expandAllBtn.addEventListener("click", () => {
      const list = state.tab === "completed" ? getCompletedTasksForDay(state.completedDay) : getMainTasks();
      for (const t of list) state.expanded.add(t.id);
      scheduleRender();
    });
    el.collapseAllBtn.addEventListener("click", () => {
      state.expanded.clear();
      state.subFormOpen.clear();
      scheduleRender();
    });
    el.resetFiltersBtn.addEventListener("click", () => {
      state.hasSubtasksOnly = false;
      state.sort = "newest";
      el.filterHasSubtasks.checked = false;
      el.sortSelect.value = "newest";
      scheduleSave();
      scheduleRender();
    });

    const main = qs("#main");
    main.addEventListener("click", onMainClick);
    main.addEventListener("change", onMainChange);
    main.addEventListener("submit", onMainSubmit);

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (!el.modalOverlay.hidden) closeModal(modal.kind === "confirm" ? false : null);
      if (!el.filtersOverlay.hidden) closeFilters();
    });
    document.addEventListener("click", (e) => {
      if (e.target === el.modalOverlay) closeModal(modal.kind === "confirm" ? false : null);
      if (e.target === el.filtersOverlay) closeFilters();
    });

    el.modalCloseBtn.addEventListener("click", () => closeModal(modal.kind === "confirm" ? false : null));
    el.modalCancelBtn.addEventListener("click", () => closeModal(modal.kind === "confirm" ? false : null));
    el.modalOkBtn.addEventListener("click", () => {
      if (state.busy) return;
      if (modal.kind === "confirm") return closeModal(true);
      if (modal.kind === "prompt") {
        const v = (el.modalInput.value || "").trim();
        if (!v) { toast("العنوان لا يمكن أن يكون فارغاً.", "error"); el.modalInput.focus(); return; }
        return closeModal(v);
      }
    });
  }

  async function init() {
    loadPrefs();
    el.searchInput.value = state.query;
    el.clearSearchBtn.hidden = !state.query;
    if (el.taskDate) el.taskDate.value = todayInputValue();
    el.filterHasSubtasks.checked = state.hasSubtasksOnly;
    el.sortSelect.value = state.sort;
    initEvents();
    render();
    await loadTasks();
    scheduleSave();
  }

  init();
})();
