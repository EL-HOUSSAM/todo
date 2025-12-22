<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="theme-color" content="#0b1020" />
  <title>قائمة المهام</title>

  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <noscript>
    <div class="noscript">تحتاج لتفعيل JavaScript لتعمل قائمة المهام.</div>
  </noscript>

  <header class="topbar">
    <div class="topbar__inner">
      <div class="brand">
        <h1 class="brand__title">قائمة المهام</h1>
        <div class="brand__meta" id="appStats" aria-live="polite"></div>
      </div>

      <div class="topbar__actions">
        <button class="iconBtn" id="refreshBtn" type="button" aria-label="تحديث">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-2.64-6.36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            <path d="M21 3v6h-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>

        <button class="iconBtn primary" id="openAddBtn" type="button" aria-controls="addDrawer" aria-expanded="false" aria-label="إضافة مهمة">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
    </div>

    <div class="topbar__search">
      <div class="searchBox">
        <svg viewBox="0 0 24 24" width="20" height="20" class="searchBox__icon" aria-hidden="true">
          <path d="M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Z" fill="none" stroke="currentColor" stroke-width="2"/>
          <path d="M16.5 16.5 21 21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
        <input id="searchInput" type="search" placeholder="ابحث بالعنوان..." autocomplete="off" />
        <button class="iconBtn ghost" id="clearSearchBtn" type="button" aria-label="مسح البحث" hidden>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </button>
      </div>

      <button class="btn ghost" id="filtersBtn" type="button" aria-haspopup="dialog" aria-controls="filtersOverlay" aria-expanded="false">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M3 5h18l-7 8v5l-4 2v-7L3 5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
        </svg>
      
      </button>
    </div>

    <nav class="tabs" role="tablist" aria-label="عرض المهام">
      <button class="tab is-active" type="button" data-tab="undone" role="tab" aria-selected="true">غير منجز</button>
      <button class="tab" type="button" data-tab="completed" role="tab" aria-selected="false">المكتمل</button>
      <button class="tab" type="button" data-tab="all" role="tab" aria-selected="false">الكل</button>
    </nav>

    <section class="drawer" id="addDrawer" hidden>
      <form id="addTaskForm" class="addForm" autocomplete="off">
        <label class="field">
          <span class="field__label">عنوان المهمة</span>
          <input id="taskTitle" type="text" placeholder="مثال: تجهيز تقرير المشروع" maxlength="120" required />
        </label>
        <label class="field">
          <span class="field__label">????? ??????</span>
          <input id="taskDate" type="date" required />
        </label>
        <button class="btn primary" type="submit">إضافة</button>
      </form>
      <p class="hint">المهمة تُكتمل تلقائياً عندما تُنجز كل مهامها الفرعية.</p>
    </section>
  </header>

  <main class="content" id="main">
    <section class="panel" id="tasksPanel" role="tabpanel" aria-label="المهام">
      <div id="tasksList" class="list" aria-live="polite"></div>
    </section>

    <section class="panel" id="completedPanel" role="tabpanel" aria-label="المهام المكتملة" hidden>
      <div class="completedHeader">
        <h2 class="panelTitle">المهام المكتملة حسب اليوم</h2>

        <div class="completedControls">
          <label class="field field--inline">
            <span class="field__label">اختر يوماً</span>
            <select id="completedDaySelect">
              <option value="">اختر يوماً...</option>
            </select>
          </label>
        </div>

        <div id="completedInfo" class="muted small"></div>
      </div>

      <div id="completedList" class="list"></div>
      <button class="btn ghost" id="completedMoreBtn" type="button" hidden>تحميل المزيد</button>
    </section>
  </main>

  <div class="toasts" id="toastRegion" aria-live="polite" aria-relevant="additions text"></div>

  <div class="overlay" id="modalOverlay" hidden>
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal__header">
        <h3 class="modal__title" id="modalTitle"></h3>
        <button class="iconBtn ghost" type="button" id="modalCloseBtn" aria-label="إغلاق">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
      <div class="modal__body">
        <p class="modal__message" id="modalMessage" hidden></p>
        <label class="field" id="modalField" hidden>
          <span class="field__label" id="modalLabel">العنوان</span>
          <input id="modalInput" type="text" maxlength="120" />
        </label>
      </div>
      <div class="modal__footer">
        <button class="btn ghost" type="button" id="modalCancelBtn">إلغاء</button>
        <button class="btn primary" type="button" id="modalOkBtn">حفظ</button>
      </div>
    </div>
  </div>

  <div class="overlay" id="filtersOverlay" hidden>
    <div class="modal modal--sheet" role="dialog" aria-modal="true" aria-labelledby="filtersTitle">
      <div class="modal__header">
        <h3 class="modal__title" id="filtersTitle">الفلترة</h3>
        <button class="iconBtn ghost" type="button" id="filtersCloseBtn" aria-label="إغلاق">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </button>
      </div>

      <div class="modal__body">
        <div class="sheetGrid">
          <label class="toggle">
            <input type="checkbox" id="filterHasSubtasks" />
            <span>فقط المهام التي لديها مهام فرعية</span>
          </label>

          <label class="field">
            <span class="field__label">الترتيب</span>
            <select id="sortSelect">
              <option value="newest">الأحدث أولاً</option>
              <option value="oldest">الأقدم أولاً</option>
            </select>
          </label>

          <div class="sheetActions">
            <button class="btn" type="button" id="expandAllBtn">توسيع الكل</button>
            <button class="btn" type="button" id="collapseAllBtn">طي الكل</button>
            <button class="btn ghost" type="button" id="resetFiltersBtn">إعادة ضبط</button>
          </div>

          <p class="muted small">البحث يعمل مباشرة أثناء الكتابة. التغييرات تُحفظ تلقائياً.</p>
        </div>
      </div>

      <div class="modal__footer">
        <button class="btn primary" type="button" id="filtersDoneBtn">تم</button>
      </div>
    </div>
  </div>

  <script src="app.js" defer></script>
</body>
</html>
