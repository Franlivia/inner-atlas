(() => {
  'use strict';

  const marker = document.querySelector('meta[name="inner-atlas-storage"]');
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
  const fileService = location.protocol === 'http:' && loopback && marker?.content === 'loopback-file-v1';
  const sitePath = location.pathname.replace(/\/index\.html?$/i, '/').replace(/\/+$/, '') || '/';
  const prefix = 'inner-atlas.2027.' + encodeURIComponent(sitePath) + (fileService ? '.pending.' : '.browser.');
  const volatileMessage = '浏览器未能保存。关闭页面前，请到年度轨迹导出备份。';
  let records = {days: {}, months: {}, compass: {}};
  let running, timer, warning = '';
  const pending = new Map();
  const unsaved = new Map();
  const slot = entry => entry.scope + '/' + entry.period + '/' + entry.id;

  function put(entry) {
    const collection = entry.scope === 'month' ? records.months : records.days;
    const fields = entry.scope === 'compass' ? records.compass : (collection[entry.period] ||= {});
    if (entry.value.trim()) fields[entry.id] = entry.value;
    else delete fields[entry.id];
  }

  function state(message, notice = '') {
    warning = notice;
    document.dispatchEvent(new CustomEvent('save-state', {detail: message}));
  }

  function readEntry(key, value) {
    if (!key?.startsWith(prefix)) return null;
    const [scope, period, id, extra] = key.slice(prefix.length).split('/');
    if (extra !== undefined) return null;
    const valid = (scope === 'compass' && period === '2027' && /^c[1236]$/.test(id)) ||
      (scope === 'month' && /^2027-(0[1-9]|1[0-2])$/.test(period) && id === 'c4') ||
      (scope === 'day' && /^2027-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(period) &&
        /^(m([1-9]|1[0-4])|d[1-9]|e[1-7]|c5)$/.test(id));
    return valid ? {scope, period, id, value: value || ''} : null;
  }

  async function post(entries, fillOnly = false) {
    const response = await fetch('/api/entries', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      redirect: 'error', mode: 'same-origin', body: JSON.stringify({entries, fillOnly})
    });
    if (!response.ok) throw Error('本机文件写入失败。');
  }

  async function refresh() {
    const response = await fetch('/api/records', {cache: 'no-store', redirect: 'error', mode: 'same-origin'});
    if (!response.ok) throw Error('无法读取本机年度记录。');
    const saved = await response.json();
    if (!saved.days || !saved.months || !saved.compass) throw Error('年度记录格式异常。');
    records = saved;
    for (const entry of pending.values()) put(entry);
  }

  async function flush() {
    if (!fileService) return;
    if (running) return running;
    running = (async () => {
      while (pending.size) {
        const batch = [...pending.values()];
        await post(batch);
        for (const entry of batch) {
          const key = slot(entry);
          if (pending.get(key) !== entry) continue;
          pending.delete(key);
          unsaved.delete(key);
          try {
            if (localStorage.getItem(prefix + key) === entry.value) localStorage.removeItem(prefix + key);
          } catch { /* The file already contains this entry. */ }
        }
      }
      state('已保存');
    })();
    try { await running; }
    catch (error) {
      state('等待写入文件', '本机文件写入失败，页面会自动重试。也可以在年度轨迹导出备份。');
      throw error;
    } finally { running = null; }
  }

  function queue(delay = 320) {
    clearTimeout(timer);
    timer = setTimeout(() => flush().catch(() => { if (pending.size) queue(5000); }), delay);
  }

  function persistBrowserEntries() {
    // Retry earlier entries too, so a later successful edit never hides unsaved answers.
    for (const [key, entry] of unsaved) {
      try {
        if (entry.value.trim()) localStorage.setItem(prefix + key, entry.value);
        else localStorage.removeItem(prefix + key);
        unsaved.delete(key);
      } catch { /* Keep the current value available for export and another attempt. */ }
    }
    if (unsaved.size) state('仅暂存在页面', volatileMessage);
    else state('已保存');
  }

  function write(entry) {
    const key = slot(entry);
    put(entry);
    if (!fileService) {
      unsaved.set(key, entry);
      persistBrowserEntries();
      return;
    }
    pending.set(key, entry);
    try {
      localStorage.setItem(prefix + key, entry.value);
      unsaved.delete(key);
    } catch { unsaved.set(key, entry); }
    state('保存中…');
    queue();
  }

  async function init() {
    if (fileService) await refresh();
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(prefix)) continue;
        const entry = readEntry(key, localStorage.getItem(key));
        if (entry) {
          put(entry);
          if (fileService) pending.set(slot(entry), entry);
        }
      }
    } catch {
      if (!fileService) state('浏览器存储不可用', volatileMessage);
    }
    if (pending.size) queue(0);
  }

  async function merge(data) {
    const incoming = [];
    const collect = (scope, period, fields) => {
      for (const [id, value] of Object.entries(fields)) {
        if (value.trim()) incoming.push({scope, period, id, value});
      }
    };
    for (const [date, fields] of Object.entries(data.days || {})) collect('day', date, fields);
    for (const [month, fields] of Object.entries(data.months || {})) collect('month', month, fields);
    collect('compass', '2027', data.compass || {});
    if (fileService) {
      await flush();
      for (let i = 0; i < incoming.length; i += 50) await post(incoming.slice(i, i + 50), true);
      await refresh();
    } else {
      for (const entry of incoming) {
        const fields = entry.scope === 'compass' ? records.compass :
          records[entry.scope === 'month' ? 'months' : 'days'][entry.period];
        if (!fields?.[entry.id]?.trim()) {
          put(entry);
          unsaved.set(slot(entry), entry);
        }
      }
      persistBrowserEntries();
    }
    return records;
  }

  window.addEventListener('online', () => { if (pending.size) queue(0); });
  window.addEventListener('pagehide', () => { if (pending.size) flush().catch(() => {}); });
  window.addEventListener('beforeunload', event => {
    if (unsaved.size) { event.preventDefault(); event.returnValue = ''; }
  });
  window.addEventListener('storage', event => {
    if (fileService || event.storageArea !== localStorage) return;
    const entry = readEntry(event.key, event.newValue);
    if (entry && !unsaved.has(slot(entry))) put(entry);
  });

  window.ArchiveStore = {
    init, write, merge,
    get records() { return records; },
    get fileService() { return fileService; },
    get warning() { return warning; },
    get storageLabel() {
      return fileService ? '记录保存在本机网站目录的「我的手记」文件夹。' : '记录保存在当前浏览器。换设备或清除网站数据前，请先导出备份。';
    }
  };
})();
