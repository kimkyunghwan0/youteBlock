const list = document.getElementById('list');
const form = document.getElementById('form');
const input = document.getElementById('handle');

async function load() {
  const { blocked = [] } = await chrome.storage.sync.get('blocked');
  return blocked;
}

async function render() {
  const blocked = await load();
  list.innerHTML = '';
  if (!blocked.length) {
    list.innerHTML = '<li class="empty">차단한 채널이 없습니다.</li>';
    return;
  }
  blocked.forEach((b) => {
    const li = document.createElement('li');
    const info = document.createElement('div');
    info.textContent = b.name;
    const small = document.createElement('small');
    small.textContent = b.key;
    info.appendChild(small);
    const btn = document.createElement('button');
    btn.textContent = '해제';
    btn.onclick = async () => {
      await chrome.storage.sync.set({ blocked: (await load()).filter((x) => x.key !== b.key) });
      render();
    };
    li.append(info, btn);
    list.appendChild(li);
  });
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  let v = input.value.trim().toLowerCase();
  if (!v) return;
  if (!v.startsWith('/')) v = '/' + (v.startsWith('@') ? v : '@' + v);
  const blocked = await load();
  if (!blocked.some((b) => b.key === v)) {
    blocked.push({ key: v, name: v.replace(/^\/@?/, '') });
    await chrome.storage.sync.set({ blocked });
  }
  input.value = '';
  render();
});

render();

const shortsBox = document.getElementById('hideShorts');
chrome.storage.sync.get('hideShorts').then(({ hideShorts }) => {
  shortsBox.checked = !!hideShorts;
});
shortsBox.addEventListener('change', () => {
  chrome.storage.sync.set({ hideShorts: shortsBox.checked });
});
