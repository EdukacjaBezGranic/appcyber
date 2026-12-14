const projectLogo = 'grafiki/logo-projektu-symbol-transparent.png';
const competencesLogo = 'grafiki/kierunek-kompetencje.png';
let portalData = window.portalSiteData || {};
const siteLang = () => localStorage.getItem('ebgSiteLanguageV115') === 'en' ? 'en' : 'pl';
const siteT = (value) => {
  const text = String(value ?? '').trim();
  if (siteLang() !== 'en') return value;
  return window.EBG_SITE_I18N?.dict?.[text] || window.EBG_SITE_I18N?.t?.(text) || value;
};

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
}[char]));

const localizedNewsField = (post, field) => {
  if (!post) return '';
  if (siteLang() === 'en' && post[`${field}En`]) return post[`${field}En`];
  return post[field] || '';
};

const normalizeDescription = (description) => {
  if (Array.isArray(description)) return description;
  if (!description) return [];
  return String(description).split('\n').map((line) => line.trim()).filter(Boolean);
};

const inferTone = (event) => {
  if (event.tone) return event.tone;
  if (event.id === 'fake-news') return 'gold';
  if (event.id === 'komunikacja' || event.id === 'sel' || event.id === 'mindfulness') return 'green';
  if (event.id === 'ai') return 'cyan';
  return 'blue';
};

const buildTrainingEvents = (data) => (data.trainings || []).map((event) => ({
  ...event,
  description: normalizeDescription(event.description),
  logo: event.logo || (event.source === 'Kierunek Kompetencje 4.0' ? competencesLogo : projectLogo),
  button: event.button || (event.open ? 'Zapisz się' : 'Zapisy wkrótce'),
  tone: inferTone(event)
}));
let trainingEvents = buildTrainingEvents(portalData);

const minMonth = { year: 2026, month: 8 };
const maxMonth = { year: 2027, month: 11 };
const monthNames = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];

let currentYear = 2026;
let currentMonth = 8;
let selectedEventId = '';

const detailPanel = document.querySelector('.calendar-details');
const calendarGrid = document.querySelector('[data-calendar-grid]');
const calendarList = document.querySelector('[data-calendar-list]');
const calendarTitle = document.querySelector('[data-calendar-title]');
const prevButton = document.querySelector('[data-calendar-prev]');
const nextButton = document.querySelector('[data-calendar-next]');
const nearestButton = document.querySelector('[data-calendar-nearest]');
const calendarModeButtons = document.querySelectorAll('[data-calendar-mode]');
const calendarViews = document.querySelectorAll('[data-calendar-view]');

function parseDate(value) {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

function monthIndex(year, month) {
  return year * 12 + month;
}


function clampCalendarMonth(year, month) {
  const index = monthIndex(year, month);
  const min = monthIndex(minMonth.year, minMonth.month);
  const max = monthIndex(maxMonth.year, maxMonth.month);
  if (index < min) return { year: minMonth.year, month: minMonth.month };
  if (index > max) return { year: maxMonth.year, month: maxMonth.month };
  return { year, month };
}

function preferredEventForMonth(year, month, now = new Date()) {
  const monthEvents = eventsInMonth(year, month);
  if (!monthEvents.length) return findNearestEvent(now);

  const today = startOfToday(now);
  const upcoming = monthEvents.find(event => {
    const date = parseDate(event.date);
    return date && date >= today;
  });
  return upcoming || monthEvents.at(-1) || findNearestEvent(now);
}

function syncCalendarToCurrentMonth(now = new Date(), forceMonth = true) {
  const target = clampCalendarMonth(now.getFullYear(), now.getMonth());
  const monthChanged = currentYear !== target.year || currentMonth !== target.month;

  if (forceMonth || monthChanged) {
    currentYear = target.year;
    currentMonth = target.month;
    const preferred = preferredEventForMonth(currentYear, currentMonth, now);
    if (preferred) selectedEventId = preferred.id;
  }

  renderMonth();
}

function scheduleMidnightRefresh() {
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  const delay = Math.max(1000, nextMidnight.getTime() - now.getTime());

  window.setTimeout(() => {
    const afterMidnight = new Date();
    const target = clampCalendarMonth(afterMidnight.getFullYear(), afterMidnight.getMonth());
    const monthChanged = currentYear !== target.year || currentMonth !== target.month;

    if (monthChanged) {
      syncCalendarToCurrentMonth(afterMidnight, true);
    } else {
      // Odśwież także statusy zakończonych terminów po zmianie dnia.
      renderMonth();
    }
    scheduleMidnightRefresh();
  }, delay);
}

function formatMonth(year, month) {
  if (siteLang() === 'en') return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(year, month, 1));
  return `${monthNames[month][0].toUpperCase()}${monthNames[month].slice(1)} ${year}`;
}

function formatFullDate(value) {
  const date = parseDate(value);
  if (!date) return siteT('Termin wkrótce');
  return new Intl.DateTimeFormat(siteLang() === 'en' ? 'en-GB' : 'pl-PL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(date);
}

function eventsInMonth(year, month) {
  return trainingEvents
    .filter(event => {
      const eventDate = parseDate(event.date);
      return eventDate && eventDate.getFullYear() === year && eventDate.getMonth() === month;
    })
    .sort((a, b) => parseDate(a.date) - parseDate(b.date));
}

function eventById(id) {
  return trainingEvents.find(event => event.id === id) || trainingEvents.find(event => parseDate(event.date)) || trainingEvents[0];
}

function relatedNews(event) {
  // An explicitly empty newsId means this training has no dedicated report.
  if (event && Object.prototype.hasOwnProperty.call(event, 'newsId') && !event.newsId) return null;
  const posts = Array.isArray(portalData.news) ? portalData.news.filter(post => post.published !== false) : [];
  if (event?.newsId) {
    const explicit = posts.find(post => post.id === event.newsId);
    if (explicit) return explicit;
  }
  if (!event?.date) return null;
  const sameDate = posts.filter(post => post.date === event.date);
  return sameDate.length === 1 ? sameDate[0] : null;
}

function startOfToday(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function isPastEvent(event, now = new Date()) {
  if (event?.completed === true) return true;
  const eventDate = parseDate(event.date);
  if (!eventDate) return false;
  return eventDate < startOfToday(now);
}

function isRegistrationOpen(event) {
  return event.open === true && event.registrationClosed !== true;
}

function registrationState(event) {
  if (isPastEvent(event)) {
    return { className: 'is-past', label: siteLang() === 'en' ? 'Date passed' : 'Termin minął' };
  }
  const isOpen = isRegistrationOpen(event);
  const isWaiting = !isOpen && event.registrationClosed !== true;
  return {
    className: isOpen ? 'is-registration-open' : isWaiting ? 'is-registration-waiting' : 'is-registration-closed',
    label: siteT(isOpen ? 'Zapisy otwarte' : isWaiting ? 'Zapisy wkrótce' : 'Zapisy zamknięte')
  };
}

function setText(selector, value) {
  const element = detailPanel?.querySelector(selector);
  if (element) element.textContent = value;
}

function setDescription(paragraphs) {
  const container = detailPanel?.querySelector('[data-detail-description]');
  if (!container) return;
  container.innerHTML = '';
  paragraphs.forEach(paragraph => {
    const item = document.createElement('p');
    item.textContent = paragraph;
    container.append(item);
  });
}

function renderRelatedNews(event) {
  const container = detailPanel?.querySelector('[data-detail-news]');
  if (!container) return;
  const post = isPastEvent(event) ? relatedNews(event) : null;
  if (!post) {
    container.hidden = true;
    container.innerHTML = '';
    return;
  }

  const title = localizedNewsField(post, 'title');
  const lead = localizedNewsField(post, 'lead');
  const alt = localizedNewsField(post, 'imageAlt') || title;
  const label = siteLang() === 'en' ? 'Training report' : 'Relacja ze szkolenia';
  const button = siteLang() === 'en' ? 'Read the story' : 'Czytaj relację';
  const href = `aktualnosci.html?wpis=${encodeURIComponent(post.id)}`;
  container.innerHTML = `
    <article class="calendar-news-card">
      <a class="calendar-news-media" href="${href}">
        <img src="${escapeHtml(post.image || '')}" alt="${escapeHtml(alt)}" loading="lazy">
      </a>
      <div class="calendar-news-copy">
        <span>${escapeHtml(label)}</span>
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(lead)}</p>
        <a class="public-btn calendar-news-link" href="${href}">${escapeHtml(button)}</a>
      </div>
    </article>`;
  container.hidden = false;
}

function renderAction(event) {
  const action = detailPanel?.querySelector('[data-detail-action]');
  if (!action) return;

  if (isPastEvent(event)) {
    action.innerHTML = `<span class="signup-status is-closed is-past">${siteLang() === 'en' ? 'Date passed' : 'Termin minął'}</span>`;
    return;
  }

  if (event.registrationClosed) {
    action.innerHTML = `<span class="signup-status is-closed">${siteT('Zapisy zakończone')}</span>`;
    return;
  }

  if (event.open && event.link) {
    action.innerHTML = `<a class="public-btn calendar-form-btn" href="${event.link}" target="_blank" rel="noopener noreferrer">${siteT('Otwórz formularz zapisów')}</a>`;
    return;
  }

  action.innerHTML = `<span class="signup-status is-waiting">${siteT(event.open ? 'Formularz zapisów wkrótce' : 'Zapisy wkrótce')}</span>`;
}

function renderDetailLogo(event) {
  const logo = detailPanel?.querySelector('[data-detail-logo]');
  const logoWrap = detailPanel?.querySelector('[data-detail-icon]');
  if (!logo || !logoWrap) return;

  logo.src = event.logo || projectLogo;
  logoWrap.style.setProperty('--detail-color', event.calendarColor || event.color);
  detailPanel?.style.setProperty('--detail-color', event.calendarColor || event.color || '#0b3fa8');
}

function selectEvent(id) {
  const event = eventById(id);
  if (!event) return;
  selectedEventId = event.id;

  setText('[data-detail-source]', siteT(event.source));
  setText('[data-detail-title]', siteT(event.title));
  setText('[data-detail-date]', `${formatFullDate(event.date)}${event.tentative ? ` (${siteT('termin wstępny')})` : ''}`);
  setText('[data-detail-time]', event.time || siteT('Wkrótce'));
  setText('[data-detail-place]', event.place || siteT('Wkrótce'));
  setText('[data-detail-audience]', siteT(event.audience));
  setDescription(event.description.map(siteT));
  renderDetailLogo(event);
  renderAction(event);
  renderRelatedNews(event);

  document.querySelectorAll('[data-event-id]').forEach(item => {
    item.classList.toggle('is-active', item.dataset.eventId === event.id);
  });
}

function makeEventButton(event) {
  const button = document.createElement('button');
  const state = registrationState(event);
  button.className = `calendar-event ${state.className} is-${event.tone}`;
  button.type = 'button';
  button.dataset.eventId = event.id;
  button.setAttribute('aria-label', `${siteT(event.shortTitle || event.title)}. ${event.tentative ? `${siteT('Termin wstępny')}. ` : ''}${state.label}. ${event.time || ''}`.trim());
  button.style.setProperty('--event-color', event.calendarColor || event.color || '#2563eb');
  const audienceTag = event.audienceTag ? ` · ${siteT(event.audienceTag)}` : '';
  const newsTag = isPastEvent(event) && relatedNews(event) ? `<em class="calendar-event-news">${siteLang() === 'en' ? 'Report' : 'Relacja'}</em>` : '';
  const timeLine = event.time ? `<small>${event.time}${audienceTag}</small>` : (event.audienceTag ? `<small>${siteT(event.audienceTag)}</small>` : '');
  button.innerHTML = `${timeLine}${event.tentative ? `<small>${siteT('Termin wstępny')}</small>` : ''}${siteT(event.shortTitle)}${newsTag}`;
  return button;
}

function renderMonth() {
  if (!calendarGrid || !calendarTitle) return;

  calendarTitle.textContent = formatMonth(currentYear, currentMonth);
  calendarGrid.innerHTML = '';

  const firstDay = new Date(currentYear, currentMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const startDate = new Date(currentYear, currentMonth, 1 - startOffset);
  const monthEvents = eventsInMonth(currentYear, currentMonth);

  for (let index = 0; index < 42; index += 1) {
    const cellDate = new Date(startDate);
    cellDate.setDate(startDate.getDate() + index);

    const day = document.createElement('div');
    day.className = 'calendar-day';
    if (cellDate.getMonth() !== currentMonth) day.classList.add('is-muted');

    const dayNumber = document.createElement('span');
    dayNumber.textContent = String(cellDate.getDate());
    day.append(dayNumber);

    const events = monthEvents.filter(event => {
      const eventDate = parseDate(event.date);
      return eventDate && eventDate.toDateString() === cellDate.toDateString();
    });

    events.forEach(event => day.append(makeEventButton(event)));
    calendarGrid.append(day);
  }

  renderList(monthEvents);
  updateMonthButtons();
  selectEvent(selectedEventId);
}

function renderList(monthEvents) {
  if (!calendarList) return;
  calendarList.innerHTML = '';

  if (!monthEvents.length) {
    const empty = document.createElement('p');
    empty.className = 'calendar-empty';
    empty.textContent = siteT('W tym miesiącu nie ma jeszcze opublikowanych terminów szkoleń.');
    calendarList.append(empty);
    return;
  }

  monthEvents.forEach(event => {
    const button = document.createElement('button');
    const state = registrationState(event);
    button.className = `calendar-list-item ${state.className}`;
    button.type = 'button';
    button.dataset.eventId = event.id;
    button.setAttribute('aria-label', `${formatFullDate(event.date)}. ${siteT(event.title)}. ${event.tentative ? `${siteT('Termin wstępny')}. ` : ''}${state.label}.`);
    button.style.setProperty('--event-color', event.calendarColor || event.color || '#2563eb');
    const audienceTag = event.audienceTag ? ` · ${siteT(event.audienceTag)}` : '';
    const newsTag = isPastEvent(event) && relatedNews(event) ? `<span class="calendar-list-news">${siteLang() === 'en' ? 'Training report available' : 'Relacja ze szkolenia'}</span>` : '';
    const timeMeta = event.time || event.audienceTag ? `<small>${event.time || ''}${audienceTag}</small>` : '';
    button.innerHTML = `<span><strong>${formatFullDate(event.date)}</strong>${timeMeta}${event.tentative ? `<small>${siteT('Termin wstępny')}</small>` : ''}<span class="calendar-list-status">${state.label}</span>${newsTag}</span><b>${siteT(event.title)}</b>`;
    calendarList.append(button);
  });
}

function updateMonthButtons() {
  const current = monthIndex(currentYear, currentMonth);
  const min = monthIndex(minMonth.year, minMonth.month);
  const max = monthIndex(maxMonth.year, maxMonth.month);

  if (prevButton) prevButton.disabled = current <= min;
  if (nextButton) nextButton.disabled = current >= max;
}

function changeMonth(delta) {
  const next = new Date(currentYear, currentMonth + delta, 1);
  const nextIndex = monthIndex(next.getFullYear(), next.getMonth());
  const min = monthIndex(minMonth.year, minMonth.month);
  const max = monthIndex(maxMonth.year, maxMonth.month);

  if (nextIndex < min || nextIndex > max) return;

  currentYear = next.getFullYear();
  currentMonth = next.getMonth();

  const monthEvents = eventsInMonth(currentYear, currentMonth);
  if (monthEvents.length) selectedEventId = monthEvents[0].id;
  renderMonth();
}

function findNearestEvent(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const datedEvents = trainingEvents
    .map(event => ({ event, date: parseDate(event.date) }))
    .filter(item => item.date)
    .sort((a, b) => a.date - b.date);
  const upcomingEvent = datedEvents.find(item => item.date >= today);
  return upcomingEvent?.event || datedEvents.at(-1)?.event || trainingEvents[0];
}

function goToNearestEvent() {
  const nearestEvent = findNearestEvent();
  if (!nearestEvent) return;
  const date = parseDate(nearestEvent.date);
  if (date) {
    currentYear = date.getFullYear();
    currentMonth = date.getMonth();
  }
  selectedEventId = nearestEvent.id;
  renderMonth();
}

document.addEventListener('click', event => {
  const item = event.target.closest('[data-event-id]');
  if (!item) return;
  selectEvent(item.dataset.eventId);
});

prevButton?.addEventListener('click', () => changeMonth(-1));
nextButton?.addEventListener('click', () => changeMonth(1));
nearestButton?.addEventListener('click', goToNearestEvent);

calendarModeButtons.forEach(button => {
  button.addEventListener('click', () => {
    const selectedMode = button.dataset.calendarMode;

    calendarModeButtons.forEach(item => {
      const isActive = item === button;
      item.classList.toggle('is-active', isActive);
      item.setAttribute('aria-selected', String(isActive));
    });

    calendarViews.forEach(view => {
      view.classList.toggle('is-active', view.dataset.calendarView === selectedMode);
    });
  });
});

document.querySelector('.calendar-close')?.addEventListener('click', () => {
  selectEvent(selectedEventId);
});

document.addEventListener('ebg:site-language-changed', () => renderMonth());

window.addEventListener('message', (event) => {
  if (event.data?.type !== 'ebg-cms-preview' || !Array.isArray(event.data.data?.trainings)) return;
  portalData = event.data.data;
  window.portalSiteData = portalData;
  trainingEvents = buildTrainingEvents(portalData);
  const nearest = findNearestEvent();
  if (nearest) {
    selectedEventId = nearest.id;
    const nearestDate = parseDate(nearest.date);
    if (nearestDate) {
      currentYear = nearestDate.getFullYear();
      currentMonth = nearestDate.getMonth();
    }
  }
  renderMonth();
});

syncCalendarToCurrentMonth(new Date(), true);
scheduleMidnightRefresh();
