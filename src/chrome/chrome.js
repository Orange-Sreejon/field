'use strict';

const SEARCH_URL = 'https://duckduckgo.com/?q=';
const HISTORY_KEY = 'search.history.v1';
const SESSION_KEY = 'search.session.v1';
const MAX_HISTORY = 3000;

const field = document.getElementById('field');
const tabList = document.getElementById('tabs');
const newTabButton = document.getElementById('new-tab');
const views = document.getElementById('views');
const suggest = document.getElementById('suggest');
const shield = document.getElementById('shield');
const shieldText = document.createElement('span');
const shieldDot = document.createElement('span');
shieldText.className = 'text';
shieldDot.className = 'dot';
shield.append(shieldDot, shieldText);

const blank = document.createElement('div');
blank.className = 'blank';
blank.textContent = 'Type an address or a few words, then press Return.';
views.appendChild(blank);

/** @type {{id:number,url:string,title:string,favicon:string,loading:boolean,view:HTMLElement|null,el:HTMLElement,icon:HTMLImageElement,label:HTMLElement}[]} */
let tabs = [];
let activeId = null;
let nextId = 1;
let closedTabs = [];
let history = load(HISTORY_KEY, []);
let suggestions = [];
let selected = 0;

function load(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* A full store should not break browsing. */
  }
}

const saveHistorySoon = debounce(() => save(HISTORY_KEY, history.slice(0, MAX_HISTORY)));
const saveSessionSoon = debounce(() =>
  save(SESSION_KEY, tabs.filter((tab) => tab.url).map((tab) => tab.url))
);

function debounce(fn, wait = 400) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/* ---------------------------------------------------------------- addresses */

function isLikelyHost(text) {
  if (/\s/.test(text)) return false;
  if (/^localhost(:\d+)?(\/|$)/i.test(text)) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(text)) return true;
  return /^[^\s/?#]+\.[a-z]{2,63}(:\d+)?([/?#]|$)/i.test(text);
}

function toUrl(input) {
  const text = input.trim();
  if (!text) return null;
  const scheme = text.match(/^([a-z][a-z0-9+.-]*):/i);
  if (scheme) {
    const name = scheme[1].toLowerCase();
    if (name === 'javascript' || name === 'data' || name === 'vbscript') return null;
    if (name === 'file' || name === 'http' || name === 'https' || name === 'about') return text;
    return SEARCH_URL + encodeURIComponent(text);
  }
  if (isLikelyHost(text)) return 'https://' + text;
  return SEARCH_URL + encodeURIComponent(text);
}

function displayUrl(url) {
  return url;
}

/* -------------------------------------------------------------------- tabs */

function activeTab() {
  return tabs.find((tab) => tab.id === activeId) || null;
}

function createTab(url = '', { activate = true, index = tabs.length } = {}) {
  const tab = {
    id: nextId++,
    url: '',
    title: url ? 'Loading…' : 'New Tab',
    favicon: '',
    loading: false,
    view: null,
    el: document.createElement('li'),
    icon: document.createElement('img'),
    label: document.createElement('span'),
  };

  tab.el.className = 'tab';
  tab.el.draggable = true;
  tab.el.setAttribute('role', 'tab');
  tab.icon.className = 'icon empty';
  tab.icon.alt = '';
  tab.label.className = 'label';
  tab.label.textContent = tab.title;

  const close = document.createElement('button');
  close.className = 'close';
  close.type = 'button';
  close.textContent = '\u00d7';
  close.title = 'Close tab (Ctrl+W)';
  close.addEventListener('click', (event) => {
    event.stopPropagation();
    closeTab(tab.id);
  });

  tab.el.append(tab.icon, tab.label, close);
  tab.el.addEventListener('mousedown', (event) => {
    if (event.button === 0) activateTab(tab.id);
    if (event.button === 1) {
      event.preventDefault();
      closeTab(tab.id);
    }
  });

  tab.el.addEventListener('dragstart', (event) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(tab.id));
    tab.el.classList.add('dragging');
  });
  tab.el.addEventListener('dragend', () => tab.el.classList.remove('dragging'));
  tab.el.addEventListener('dragover', (event) => {
    if (event.dataTransfer.types.includes('text/plain')) event.preventDefault();
  });
  tab.el.addEventListener('drop', (event) => {
    event.preventDefault();
    const source = tabs.find((other) => other.id === Number(event.dataTransfer.getData('text/plain')));
    if (!source || source.id === tab.id) return;
    tabs = tabs.filter((other) => other.id !== source.id);
    tabs.splice(tabs.indexOf(tab), 0, source);
    tabList.innerHTML = '';
    for (const item of tabs) tabList.appendChild(item.el);
    saveSessionSoon();
  });

  tabs.splice(Math.max(0, Math.min(index, tabs.length)), 0, tab);
  tabList.appendChild(tab.el);

  if (url) navigateTab(tab.id, url);
  if (activate || activeId === null) activateTab(tab.id);

  return tab;
}

function closeTab(id) {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index === -1) return;
  const [tab] = tabs.splice(index, 1);

  if (tab.url) {
    closedTabs.push(tab.url);
    if (closedTabs.length > 25) closedTabs.shift();
  }

  if (tab.view) tab.view.remove();
  tab.el.remove();

  if (activeId === id) {
    const next = tabs[Math.min(index, tabs.length - 1)];
    if (next) activateTab(next.id);
    else createTab();
  }

  updateBlank();
  saveSessionSoon();
}

function reopenTab() {
  const url = closedTabs.pop();
  if (url) createTab(url);
  else createTab();
}

function activateTab(id) {
  const tab = tabs.find((item) => item.id === id);
  if (!tab) return;
  activeId = id;

  for (const item of tabs) {
    item.el.classList.toggle('active', item.id === id);
    if (item.view) item.view.classList.toggle('visible', item.id === id);
  }

  field.value = tab.url ? displayUrl(tab.url) : '';
  updateBlank();
  refreshShield();
  saveSessionSoon();
  if (tab.view) tab.view.focus();
}

function cycleTab(step) {
  if (tabs.length < 2) return;
  const index = tabs.findIndex((tab) => tab.id === activeId);
  const next = (index + step + tabs.length) % tabs.length;
  activateTab(tabs[next].id);
}

function navigateTab(id, input) {
  const tab = tabs.find((item) => item.id === id);
  if (!tab) return;
  const url = toUrl(input);
  if (!url) return;

  tab.url = url;
  tab.loading = true;
  tab.el.classList.add('loading');
  if (!tab.title || tab.title === 'New Tab') tab.label.textContent = hostOf(url);
  updateBlank();

  if (!tab.view) {
    const view = document.createElement('webview');
    view.setAttribute('allowpopups', '');
    view.setAttribute('webpreferences', 'contextIsolation=yes,nodeIntegration=no');
    view.src = url;
    attachPageEvents(tab, view);
    tab.view = view;
    views.appendChild(view);
  } else {
    tab.view.loadURL(url);
  }

  tab.view.classList.toggle('visible', tab.id === activeId);
  if (tab.id === activeId) field.value = displayUrl(url);
  saveSessionSoon();
}

function hostOf(url) {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function attachPageEvents(tab, view) {
  view.addEventListener('page-title-updated', (event) => {
    tab.title = event.title || hostOf(tab.url);
    tab.label.textContent = tab.title;
    tab.el.title = tab.title;
    addHistory(tab.url, tab.title);
  });

  view.addEventListener('page-favicon-updated', (event) => {
    const icon = event.favicons && event.favicons[0];
    if (!icon) return;
    tab.favicon = icon;
    tab.icon.src = icon;
    tab.icon.classList.remove('empty');
  });

  view.addEventListener('did-start-loading', () => {
    tab.loading = true;
    tab.el.classList.add('loading');
  });

  view.addEventListener('did-stop-loading', () => {
    tab.loading = false;
    tab.el.classList.remove('loading');
    refreshShield();
  });

  view.addEventListener('did-navigate', (event) => {
    tab.url = event.url;
    if (tab.id === activeId) field.value = displayUrl(tab.url);
    addHistory(tab.url, tab.title || hostOf(tab.url));
    refreshShield();
    saveSessionSoon();
  });

  view.addEventListener('did-navigate-in-page', (event) => {
    tab.url = event.url;
    if (tab.id === activeId) field.value = displayUrl(tab.url);
  });

  view.addEventListener('did-fail-load', (event) => {
    if (event.errorCode === -3) return; // user aborted
    tab.loading = false;
    tab.el.classList.remove('loading');
    tab.title = 'Could not load ' + hostOf(event.validatedURL || tab.url);
    tab.label.textContent = tab.title;
  });
}

function updateBlank() {
  const tab = activeTab();
  const empty = !tab || (!tab.view && !tab.url);
  blank.classList.toggle('visible', empty);
}

/* ----------------------------------------------------------------- history */

function addHistory(url, title) {
  if (!/^https?:\/\//i.test(url)) return;
  const existing = history.findIndex((entry) => entry.url === url);
  if (existing !== -1) history.splice(existing, 1);
  history.unshift({ url, title: title || hostOf(url), at: Date.now() });
  if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;
  saveHistorySoon();
}

/* ------------------------------------------------------------- suggestions */

function matchesFor(query) {
  const text = query.trim();
  const rows = [];

  if (text) {
    const direct = toUrl(text);
    if (direct && !direct.startsWith(SEARCH_URL)) {
      rows.push({ kind: 'Go to', title: direct, value: direct });
    } else if (direct) {
      rows.push({ kind: 'Search', title: text, value: direct });
    }
  }

  const needle = text.toLowerCase();
  const seen = new Set();
  for (const entry of history) {
    if (rows.length >= 8) break;
    if (seen.has(entry.url)) continue;
    const haystack = (entry.url + ' ' + (entry.title || '')).toLowerCase();
    if (needle && !haystack.includes(needle)) continue;
    seen.add(entry.url);
    rows.push({ kind: 'History', title: entry.title || entry.url, subtitle: entry.url, value: entry.url });
  }

  return rows;
}

function renderSuggestions() {
  suggestions = matchesFor(field.value);
  if (!suggestions.length) {
    hideSuggestions();
    return;
  }

  selected = Math.min(selected, suggestions.length - 1);
  suggest.innerHTML = '';

  suggestions.forEach((row, index) => {
    const item = document.createElement('div');
    item.className = 'row' + (index === selected ? ' selected' : '');
    item.setAttribute('role', 'option');

    const text = document.createElement('span');
    text.className = 'text';
    text.textContent = row.title;
    item.appendChild(text);

    if (row.subtitle && row.subtitle !== row.title) {
      const sub = document.createElement('span');
      sub.className = 'text sub';
      sub.textContent = row.subtitle;
      item.appendChild(sub);
    }

    const kind = document.createElement('span');
    kind.className = 'kind';
    kind.textContent = row.kind;
    item.appendChild(kind);

    item.addEventListener('mousedown', (event) => {
      event.preventDefault();
      chooseSuggestion(index);
    });
    suggest.appendChild(item);
  });

  suggest.hidden = false;
  scrollSelectedIntoView();
}

function scrollSelectedIntoView() {
  const row = suggest.children[selected];
  if (row) row.scrollIntoView({ block: 'nearest' });
}

function hideSuggestions() {
  suggest.hidden = true;
  suggest.innerHTML = '';
  suggestions = [];
  selected = 0;
}

function chooseSuggestion(index) {
  const row = suggestions[index];
  if (!row) return;
  const tab = activeTab();
  hideSuggestions();
  field.blur();
  if (!tab) createTab(row.value);
  else navigateTab(tab.id, row.value);
}

function commitField() {
  const value = field.value.trim();
  if (!value) return;
  const row = suggestions[selected];
  const target = suggest.hidden || !row ? value : row.value;
  hideSuggestions();
  field.blur();

  const tab = activeTab();
  if (!tab) createTab(target);
  else if (tab.url && toUrl(target) === tab.url) reload();
  else navigateTab(tab.id, target);
}

/* ---------------------------------------------------------------- commands */

function reload() {
  const tab = activeTab();
  if (tab && tab.view) tab.view.reload();
}

function goBack() {
  const tab = activeTab();
  if (tab && tab.view && tab.view.canGoBack()) tab.view.goBack();
}

function goForward() {
  const tab = activeTab();
  if (tab && tab.view && tab.view.canGoForward()) tab.view.goForward();
}

function focusAddress() {
  const tab = activeTab();
  field.value = tab && tab.url ? displayUrl(tab.url) : '';
  field.focus();
  field.select();
  selected = 0;
  renderSuggestions();
}

const commands = {
  'new-tab': () => {
    createTab();
    focusAddress();
  },
  'close-tab': () => {
    if (activeId !== null) closeTab(activeId);
  },
  'reopen-tab': reopenTab,
  'focus-address': focusAddress,
  reload,
  back: goBack,
  forward: goForward,
  'next-tab': () => cycleTab(1),
  'prev-tab': () => cycleTab(-1),
  'open-url': (url) => {
    createTab(url);
    field.blur();
  },
};

/* -------------------------------------------------------------------- shield */

let shieldTarget = 0;

function renderShield(state) {
  shield.hidden = false;
  const host = state.host || '';

  if (!state.enabled) {
    shield.classList.add('off');
    shieldText.textContent = 'Blocking off' + (host ? ' for ' + host : '');
    shield.title = 'Ad and tracker blocking is off for this site. Click to turn it back on.';
    return;
  }

  shield.classList.remove('off');
  const count = state.blocked || 0;
  shieldText.textContent =
    count === 0 ? 'Nothing blocked here' : count === 1 ? '1 tracker blocked' : count + ' trackers blocked';
  shield.title =
    'Ad and tracker blocking is on' +
    (host ? ' for ' + host : '') +
    '. Click to turn it off for this site.';
}

async function refreshShield() {
  const tab = activeTab();
  let id = 0;
  if (tab && tab.view) {
    try {
      id = tab.view.getWebContentsId();
    } catch {
      id = 0;
    }
  }

  if (!id) {
    shieldTarget = 0;
    shield.hidden = true;
    return;
  }

  shieldTarget = id;
  try {
    renderShield(await window.search.blocker.stats(id));
  } catch {
    shield.hidden = true;
  }
}

shield.addEventListener('click', async () => {
  if (!shieldTarget) return;
  try {
    renderShield(await window.search.blocker.toggle(shieldTarget));
  } catch {
    /* The switch will correct itself on the next refresh. */
  }
});

/* ------------------------------------------------------------------- wiring */

field.addEventListener('focus', () => {
  const tab = activeTab();
  if (tab && tab.url) field.value = displayUrl(tab.url);
  field.select();
  selected = 0;
  renderSuggestions();
});

field.addEventListener('input', () => {
  selected = 0;
  renderSuggestions();
});

field.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitField();
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    hideSuggestions();
    field.blur();
    return;
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    if (!suggestions.length) renderSuggestions();
    if (suggestions.length) {
      selected = (selected + 1) % suggestions.length;
      renderSuggestions();
    }
    return;
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault();
    if (suggestions.length) {
      selected = (selected - 1 + suggestions.length) % suggestions.length;
      renderSuggestions();
    }
  }
});

field.addEventListener('blur', () => {
  hideSuggestions();
  const tab = activeTab();
  if (tab && tab.url) field.value = displayUrl(tab.url);
  else field.value = '';
});

newTabButton.addEventListener('click', () => {
  createTab();
  focusAddress();
});

document.addEventListener('mousedown', (event) => {
  if (event.target === blank) focusAddress();
});

window.search.onBlocked(() => refreshShield());

window.search.onCommand((name, arg) => {
  const command = commands[name];
  if (command) command(arg);
});

/* -------------------------------------------------------------- first paint */

const session = load(SESSION_KEY, []);
if (session.length) {
  for (const url of session) createTab(url, { activate: false });
  activateTab(tabs[0].id);
} else {
  createTab();
}

window.addEventListener('beforeunload', () => {
  save(HISTORY_KEY, history.slice(0, MAX_HISTORY));
  save(SESSION_KEY, tabs.filter((tab) => tab.url).map((tab) => tab.url));
});
