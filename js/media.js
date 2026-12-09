/* Local media only. No fetch, upload, tracking or external services. */
(() => {
  'use strict';
  const tracks = [
    {id:'made-in-russia', artist:'Slaughter to Prevail', title:'Made in Russia', genre:'Deathcore', languages:'Russisch · Englisch', initials:'STP', mood:'Widerstand · Energie'},
    {id:'song-3', artist:'BABYMETAL × Slaughter to Prevail', title:'Song 3', genre:'Kawaii Metal / Deathcore', languages:'Japanisch · Russisch · Englisch', initials:'3', mood:'Kontrast · Chaos'},
    {id:'somewhere-i-belong', artist:'Linkin Park', title:'Somewhere I Belong', genre:'Nu Metal / Alternative Rock', languages:'Englisch', initials:'LP', mood:'Identität · Zugehörigkeit'},
    {id:'leanje', artist:'LeanJe', title:'О боге на войне', subtitle:'Über Gott im Krieg', genre:'Hip-Hop / Dark Rap', languages:'Russisch', initials:'LJ', mood:'Krieg · Menschlichkeit'},
    {id:'attack-on-titan', artist:'Hiroyuki Sawano feat. Eliana', title:'Attack on Titan (WMId)', genre:'Orchestraler Anime-Soundtrack', languages:'Deutsch', initials:'AOT', mood:'Freiheit · Kampf'}
  ];
  const illustrations = {
    '02_broken_chain':'Zerbrochene Kette', '03_key':'Schlüssel', '05_mask':'Maske',
    '06_skull':'Totenkopf', '07_spray_can':'Sprühdose', '08_microphone':'Mikrofon',
    '09_rose_thorns':'Rose mit Dornen', '10_barbed_wire':'Stacheldraht',
    '11_toy_helicopter':'Spielzeughubschrauber', '12_teddy_bear':'Teddybär',
    '13_flower_ruins':'Blume in Ruinen', '14_candle':'Kerze', '15_eye':'Auge',
    'scout_corps_1024':'Flügel der Freiheit'
  };
  const entries = new Map();
  const listeners = new Set();
  const dbName = 'wer-bin-ich-local-media-v1';
  let db = null;
  let persistent = false;
  let busy = false;

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Datenbank blockiert'));
    });
  }
  function transact(mode, operation) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', mode);
      let result;
      try { result = operation(tx.objectStore('files')); }
      catch (error) { tx.abort(); reject(error); return; }
      tx.oncomplete = () => resolve(result?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaktion abgebrochen'));
    });
  }
  function register(record) {
    const old = entries.get(record.key);
    const entry = {...record, url:URL.createObjectURL(record.blob)};
    entries.set(record.key, entry);
    return old?.url;
  }
  function emit() { listeners.forEach(fn => fn()); }
  const ready = (async () => {
    try {
      db = await openDatabase();
      const saved = await transact('readonly', store => store.getAll());
      for (const record of saved) {
        if (record?.blob instanceof Blob && typeof record.key === 'string') register(record);
      }
      persistent = true;
      db.onversionchange = () => { db.close(); db = null; persistent = false; emit(); };
    } catch (error) {
      console.warn('Lokaler Medienspeicher nicht verfügbar:', error);
      if (db) db.close();
      db = null;
      persistent = false;
    }
  })();

  function identify(file) {
    const name = file.name.normalize('NFKC').toLowerCase();
    const base = name.replace(/\.[^.]+$/, '');
    const isAudio = /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(name);
    const isImage = /\.(png|jpe?g|webp|gif|avif)$/i.test(name);
    if (!isAudio && !isImage) return null;
    const exact = tracks.find(track => base === track.id || base === `${track.id}-background`);
    let id = exact?.id;
    if (!id && /made[ _-]+in[ _-]+russia/.test(base)) id = 'made-in-russia';
    if (!id && /song[ _-]*3/.test(base)) id = 'song-3';
    if (!id && /somewhere[ _-]+i[ _-]+belong/.test(base)) id = 'somewhere-i-belong';
    if (!id && /leanje|о боге на войне/.test(base)) id = 'leanje';
    if (!id && /attack[ _-]+on[ _-]+titan|wmid|sawano/.test(base)) id = 'attack-on-titan';
    if (!id && isImage) {
      const match = base.match(/^photo_([1-5])_2026-12-09/);
      if (match) id = ['attack-on-titan','made-in-russia','song-3','leanje','somewhere-i-belong'][Number(match[1])-1];
    }
    if (isAudio && id) return {key:`audio:${id}`, name:file.name, blob:file};
    if (isImage && id) return {key:`background:${id}`, name:file.name, blob:file};
    if (isImage && Object.hasOwn(illustrations, base)) {
      return {key:`illustration:${base}`, name:file.name, label:illustrations[base], blob:file};
    }
    return null;
  }
  async function importFiles(files) {
    await ready;
    if (busy) throw new Error('Ein Import läuft bereits.');
    busy = true;
    const records = new Map();
    const skipped = [];
    const retired = [];
    try {
      for (const file of files) {
        const record = identify(file);
        if (!record || !file.size) { skipped.push(file.name); continue; }
        records.set(record.key, record);
      }
      if (records.size && db) {
        try {
          await transact('readwrite', store => { for (const record of records.values()) store.put(record, record.key); });
        } catch (error) {
          console.warn('Speichern fehlgeschlagen:', error);
          persistent = false;
        }
      }
      for (const record of records.values()) { const old = register(record); if (old) retired.push(old); }
      emit();
      // Listeners have already updated the audio and image references.
      retired.forEach(url => URL.revokeObjectURL(url));
      return {count:records.size, skipped, persistent};
    } finally { busy = false; }
  }
  async function clear() {
    await ready;
    if (busy) throw new Error('Ein Import läuft bereits.');
    if (db) await transact('readwrite', store => store.clear());
    const old = [...entries.values()];
    entries.clear();
    emit();
    old.forEach(entry => URL.revokeObjectURL(entry.url));
  }
  const get = key => entries.get(key);
  const listIllustrations = () => [...entries.values()].filter(entry => entry.key.startsWith('illustration:'));
  window.LocalMedia = Object.freeze({tracks, illustrations, ready, get, listIllustrations, importFiles, clear,
    get persistent(){ return persistent; }, subscribe(fn){ listeners.add(fn); return () => listeners.delete(fn); }});
})();
