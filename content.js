// 유튜브 사용자 차단: 차단 목록에 있는 채널의 영상/댓글을 숨기고, 카드에 '차단' 버튼을 붙인다.
const ITEM_SELECTOR = [
  'ytd-rich-item-renderer',
  'ytd-video-renderer',
  'ytd-compact-video-renderer',
  'ytd-grid-video-renderer',
  'ytd-channel-renderer',
  'ytd-reel-item-renderer',
  'yt-lockup-view-model',
  'yt-official-card-view-model',
  'ytd-playlist-renderer',
  'ytd-compact-playlist-renderer',
  'ytd-grid-playlist-renderer',
  'ytd-comment-thread-renderer',
  'ytd-comment-view-model',
].join(',');

const CHANNEL_LINK = 'a[href^="/@"], a[href^="/channel/"], a[href^="/c/"], a[href^="/user/"]';

let blocked = []; // [{ key, name }]
let hideShorts = false;

// "/@Handle?x=1" -> "/@handle"
function normalize(href) {
  try {
    const path = new URL(href, location.origin).pathname;
    return decodeURIComponent(path).replace(/\/+$/, '').toLowerCase();
  } catch {
    return null;
  }
}

function isBlocked(key) {
  return key && blocked.some((b) => b.key === key);
}

function findChannel(root) {
  // 영상 제목 링크(/watch)가 아니라 채널 링크만 찾는다.
  const a = root.querySelector(CHANNEL_LINK);
  if (!a) return null;
  const key = normalize(a.getAttribute('href'));
  if (!key) return null;
  const name = (a.textContent || '').trim() || key.replace(/^\/@?/, '');
  return { key, name };
}

function matchesByName(item) {
  if (!blocked.length) return false;
  const names = new Set(blocked.map((b) => (b.name || '').trim().toLowerCase()).filter(Boolean));
  return (item.innerText || '')
    .split('\n')
    .some((line) => names.has(line.trim().toLowerCase()));
}

async function save() {
  await chrome.storage.sync.set({ blocked });
}

async function block(channel) {
  if (!isBlocked(channel.key)) {
    blocked.push(channel);
    await save();
  }
  scan(document);
}

function addButton(item, channel) {
  if (item.querySelector(':scope > .ytb-btn')) return;
  const btn = document.createElement('button');
  btn.className = 'ytb-btn';
  btn.textContent = '🚫 차단';
  btn.title = `${channel.name} 차단`;
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const current = findChannel(item) || channel;
    if (confirm(`"${current.name}" 을(를) 차단할까요?`)) block(current);
  });
  item.classList.add('ytb-host');
  if (getComputedStyle(item).position === 'static') item.style.position = 'relative';
  item.appendChild(btn);
}

function scan(root) {
  const lookup = isDirectLookup();
  const items = root.querySelectorAll ? root.querySelectorAll(ITEM_SELECTOR) : [];
  items.forEach((item) => {
    const ch = findChannel(item);
    if (!ch) {
      // 재생목록/시리즈 카드: 채널 링크가 없고 채널명이 글자로만 있다. 한 줄이 채널명과 정확히 같을 때만 숨긴다.
      item.classList.toggle('ytb-hidden', !lookup && matchesByName(item));
      return;
    }
    const hide = !lookup && isBlocked(ch.key);
    item.classList.toggle('ytb-hidden', hide);
    if (!hide) addButton(item, ch);
  });
  scanShelves();
  scanReels();
  watchPage();
  applyShortsSetting();
}

function applyShortsSetting() {
  document.documentElement.classList.toggle('ytb-no-shorts', hideShorts);
  if (hideShorts && location.pathname.startsWith('/shorts')) {
    location.replace('https://www.youtube.com/');
  }
}

// 채널 페이지 주소에서 채널 키를 뽑는다: /@handle/videos -> /@handle
function channelPageKey() {
  try {
    const parts = decodeURIComponent(location.pathname).split('/');
    const first = parts[1] || '';
    if (first.startsWith('@')) return '/' + first.toLowerCase();
    if (['channel', 'c', 'user'].includes(first) && parts[2]) return `/${first}/${parts[2]}`.toLowerCase();
  } catch {}
  return null;
}

// 검색 결과와 채널 페이지는 직접 찾아간 화면이므로 숨기지 않는다. (알고리즘 노출에서만 숨김)
function isDirectLookup() {
  return location.pathname.startsWith('/results') || channelPageKey() !== null;
}

// 선반(검색 결과의 채널 게시물/쇼츠 묶음): 안의 채널이 모두 같은 채널일 때만 그 채널 기준으로 숨긴다.
function scanShelves() {
  document.querySelectorAll('ytd-shelf-renderer, grid-shelf-view-model').forEach((shelf) => {
    const keys = new Set();
    shelf.querySelectorAll(CHANNEL_LINK).forEach((a) => {
      const k = normalize(a.getAttribute('href'));
      if (k) keys.add(k);
    });
    let hide = false;
    if (keys.size === 1) {
      hide = isBlocked([...keys][0]);
    } else if (keys.size === 0 && shelf.tagName === 'GRID-SHELF-VIEW-MODEL') {
      // 쇼츠 선반은 채널 링크가 없어서 제목("OOO의 최신 Shorts 동영상")에 채널명이 있는지 본다.
      const text = (shelf.innerText || '').toLowerCase();
      hide = blocked.some((b) => b.name && b.name.length >= 2 && text.includes(b.name.toLowerCase()));
    }
    shelf.classList.toggle('ytb-hidden', hide && !isDirectLookup());
  });
}

// 쇼츠 재생 화면: 차단된 채널이 현재 재생 중이면 다음 쇼츠로 넘기고, 아니면 차단 버튼을 붙인다.
function scanReels() {
  document.querySelectorAll('ytd-reel-video-renderer').forEach((reel) => {
    const ch = findChannel(reel);
    if (!ch) return;
    if (isBlocked(ch.key)) {
      if (reel.hasAttribute('is-active')) {
        const down = document.querySelector('#navigation-button-down button');
        if (down) down.click();
      }
    } else {
      addButton(reel, ch);
    }
  });
}

// 시청 페이지: 채널명 옆에 차단 버튼을 붙인다 (이미 차단한 채널은 직접 연 영상이므로 그대로 둔다)
function watchPage() {
  if (!location.pathname.startsWith('/watch')) return;
  const owner = document.querySelector('ytd-watch-metadata ytd-video-owner-renderer, #owner');
  if (!owner) return;
  const ch = findChannel(owner);
  if (!ch) return;
  if (isBlocked(ch.key) || owner.querySelector('.ytb-inline')) return;
  const btn = document.createElement('button');
  btn.className = 'ytb-btn ytb-inline';
  btn.style.display = 'inline-block';
  btn.textContent = '🚫 차단';
  btn.addEventListener('click', async () => {
    if (!confirm(`"${ch.name}" 을(를) 차단할까요?`)) return;
    await block(ch);
    location.href = 'https://www.youtube.com/';
  });
  owner.appendChild(btn);
}

let timer = null;
function scheduleScan() {
  clearTimeout(timer);
  timer = setTimeout(() => scan(document), 200);
}

async function init() {
  const data = await chrome.storage.sync.get(['blocked', 'hideShorts']);
  blocked = data.blocked || [];
  hideShorts = !!data.hideShorts;
  scan(document);
  new MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('yt-navigate-finish', scheduleScan);
}

// 팝업에서 목록을 바꾸면 즉시 반영
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  if (changes.blocked) blocked = changes.blocked.newValue || [];
  if (changes.hideShorts) hideShorts = !!changes.hideShorts.newValue;
  scan(document);
});

init();
