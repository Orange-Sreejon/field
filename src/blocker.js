'use strict';

// Field's blocker stops known advertising and tracking hosts before the request
// leaves the machine, so there is nothing to download and nothing to render.
//
// The list is deliberately a curated set of hosts rather than a copy of a public
// filter list: it stays small, readable and free of other people's licence
// terms. Every entry is a hostname, so blocking never depends on a path or a
// page's markup.

const fs = require('node:fs');
const path = require('node:path');
const { ipcMain, webContents } = require('electron');

const TRACKER_HOSTS = new Set([
  // Advertising networks and exchanges
  '2mdn.net',
  '33across.com',
  '360yield.com',
  'adentifi.com',
  'adform.net',
  'adhigh.net',
  'adition.com',
  'adkernel.com',
  'adnxs.com',
  'adotmob.com',
  'adroll.com',
  'adsafeprotected.com',
  'adsrvr.org',
  'adsymptotic.com',
  'advertising.com',
  'adzerk.net',
  'agkn.com',
  'amazon-adsystem.com',
  'applovin.com',
  'appnexus.com',
  'bidr.io',
  'bidswitch.net',
  'bluekai.com',
  'brightroll.com',
  'casalemedia.com',
  'conversantmedia.com',
  'criteo.com',
  'criteo.net',
  'crwdcntrl.net',
  'demdex.net',
  'dotomi.com',
  'doubleclick.net',
  'exelator.com',
  'exponential.com',
  'eyeota.net',
  'flashtalking.com',
  'googleadservices.com',
  'googlesyndication.com',
  'googletagservices.com',
  'gumgum.com',
  'improvedigital.com',
  'indexww.com',
  'inmobi.com',
  'innovid.com',
  'ipredictive.com',
  'jivox.com',
  'krxd.net',
  'lijit.com',
  'loopme.me',
  'mathtag.com',
  'media.net',
  'moatads.com',
  'mookie1.com',
  'narrative.io',
  'nexage.com',
  'onetag.com',
  'openx.net',
  'outbrain.com',
  'outbrainimg.com',
  'permutive.com',
  'pubmatic.com',
  'quantcast.com',
  'quantserve.com',
  'richaudience.com',
  'rlcdn.com',
  'rubiconproject.com',
  's-onetag.com',
  'semasio.net',
  'serving-sys.com',
  'sharethrough.com',
  'sitescout.com',
  'sizmek.com',
  'smartadserver.com',
  'sovrn.com',
  'spotxchange.com',
  'stickyadstv.com',
  'taboola.com',
  'tapad.com',
  'teads.tv',
  'tradelab.fr',
  'tremorhub.com',
  'tribalfusion.com',
  'trustedstack.com',
  'turn.com',
  'undertone.com',
  'viantinc.com',
  'yieldlab.net',
  'yieldmo.com',
  'zemanta.com',
  'zemanta.net',

  // Analytics, session recording and A/B testing
  'abtasty.com',
  'amplitude.com',
  'api.segment.io',
  'chartbeat.com',
  'clarity.ms',
  'clicktale.net',
  'crazyegg.com',
  'cdn.segment.com',
  'fullstory.com',
  'google-analytics.com',
  'googletagmanager.com',
  'heap.io',
  'heapanalytics.com',
  'histats.com',
  'hotjar.com',
  'hotjar.io',
  'inspectlet.com',
  'logrocket.com',
  'luckyorange.net',
  'matomo.cloud',
  'mixpanel.com',
  'mouseflow.com',
  'newrelic.com',
  'nr-data.net',
  'optimizely.com',
  'parsely.com',
  'scorecardresearch.com',
  'segment.com',
  'segment.io',
  'smartlook.com',
  'statcounter.com',
  'vwo.com',

  // Mobile and cross-device attribution
  'adjust.com',
  'appsflyer.com',
  'branch.io',
  'kochava.com',
  'singular.net',
  'in.treasuredata.com',

  // Social pixels, kept as narrow hosts so the sites themselves still work
  'ads-twitter.com',
  'static.ads-twitter.com',
  'analytics.twitter.com',
  'connect.facebook.net',
  'an.facebook.com',
  'ads.linkedin.com',
  'px.ads.linkedin.com',
  'ads.pinterest.com',
  'analytics.pinterest.com',
  'ct.pinterest.com',
  'ads.tiktok.com',
  'analytics.tiktok.com',
  'an.yandex.ru',
  'mc.yandex.ru',
]);

// Suffixes that need three labels to find the site a host belongs to.
const TWO_PART_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'co.jp',
  'co.kr',
  'co.in',
  'co.nz',
  'co.za',
  'co.id',
  'co.il',
  'com.au',
  'com.br',
  'com.cn',
  'com.mx',
  'com.tr',
  'com.tw',
  'com.ar',
  'com.sg',
  'com.hk',
  'com.my',
  'com.pl',
  'com.ua',
]);

let storePath = '';
let disabledSites = new Set();
let onChange = null;
let pendingIds = new Set();
let flushTimer = null;
/** webContents id -> how many requests have been stopped */
const blockedCounts = new Map();
/** webContents id -> the site the tab is showing */
const siteOf = new Map();

function hostnameOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function registrable(host) {
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const lastTwo = parts.slice(-2).join('.');
  return TWO_PART_SUFFIXES.has(lastTwo) ? parts.slice(-3).join('.') : lastTwo;
}

function isSameSite(a, b) {
  return registrable(a) === registrable(b);
}

function isTracker(host) {
  let candidate = host;
  while (true) {
    if (TRACKER_HOSTS.has(candidate)) return true;
    const dot = candidate.indexOf('.');
    if (dot === -1) return false;
    candidate = candidate.slice(dot + 1);
    if (!candidate.includes('.')) return TRACKER_HOSTS.has(candidate);
  }
}

function isEnabled(site) {
  if (!site) return true;
  return !disabledSites.has(registrable(site));
}

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    const sites = Array.isArray(raw && raw.disabledSites) ? raw.disabledSites : [];
    disabledSites = new Set(sites.filter((site) => typeof site === 'string'));
  } catch {
    disabledSites = new Set();
  }
}

function save() {
  try {
    fs.writeFileSync(storePath, JSON.stringify({ disabledSites: [...disabledSites].sort() }, null, 2));
  } catch {
    /* Failing to remember a choice must not break browsing. */
  }
}

function stateFor(id) {
  const site = siteOf.get(id) || '';
  return {
    host: site,
    enabled: isEnabled(site),
    blocked: blockedCounts.get(id) || 0,
  };
}

function handle(details, callback) {
  const self = details.resourceType === 'mainFrame';
  const host = hostnameOf(details.url);

  if (!host) return callback({});

  const id = details.webContentsId;

  if (self) {
    // A new page in this tab: that is the site the switch speaks for.
    if (id > 0) {
      siteOf.set(id, host);
      blockedCounts.set(id, 0);
    }
    return callback({});
  }

  if (!id || id <= 0) return callback({});

  const site = siteOf.get(id);
  // No known site yet, or the blocker is off here, or it is the site's own request.
  if (!site || !isEnabled(site) || isSameSite(host, site)) return callback({});
  if (!isTracker(host)) return callback({});

  blockedCounts.set(id, (blockedCounts.get(id) || 0) + 1);
  noteChanged(id);
  callback({ cancel: true });
}

// A page can ask for trackers long after it has loaded, so the count is pushed
// rather than only read when a load finishes.
function noteChanged(id) {
  if (!onChange) return;
  pendingIds.add(id);
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    const ids = [...pendingIds];
    pendingIds = new Set();
    flushTimer = null;
    try {
      onChange(ids);
    } catch {
      /* A closed window is not an error. */
    }
  }, 200);
}

function forget(id) {
  siteOf.delete(id);
  blockedCounts.delete(id);
}

function install(session, userDataPath, options) {
  storePath = path.join(userDataPath, 'blocker.json');
  onChange = options && typeof options.onChange === 'function' ? options.onChange : null;
  load();

  session.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, handle);

  ipcMain.handle('blocker:stats', (_event, id) => stateFor(Number(id)));

  ipcMain.handle('blocker:toggle', (_event, id) => {
    const contents = webContents.fromId(Number(id));
    const site = siteOf.get(Number(id));
    if (!site) return stateFor(Number(id));

    const key = registrable(site);
    if (disabledSites.has(key)) disabledSites.delete(key);
    else disabledSites.add(key);
    save();

    // The page has to be asked again now that the answer changed.
    if (contents && !contents.isDestroyed()) contents.reload();
    return stateFor(Number(id));
  });
}

module.exports = { install, forget, isTracker, isEnabled, registrable, TRACKER_HOSTS };
