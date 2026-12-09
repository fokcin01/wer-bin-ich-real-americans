/* One audio element for the entire site, including the finale. */
(() => {
  'use strict';
  const media = window.LocalMedia;
  const $ = id => document.getElementById(id);
  const audio = $('soundtrackAudio');
  const select = $('soundtrackSelect');
  const introSelect = $('introSoundtrackSelect');
  const player = $('musicPlayer');
  const playButton = $('playPause');
  const seek = $('seekTrack');
  const volume = $('trackVolume');
  const intro = $('soundtrackDialog');
  const library = $('mediaDialog');
  const mediaInput = $('localMediaInput');
  const mediaStatus = $('mediaStatus');
  const mediaSummary = $('mediaSummary');
  const cardNodes = new Map();
  let current = 'none';
  let activeUrl = null;
  let backgroundSignature = null;
  let artworkKey = null;
  let onStart = null;
  let ready = false;
  let playbackToken = 0;
  audio.loop = true;
  audio.volume = Number(volume.value);
  const byId = id => media.tracks.find(track => track.id === id);

  function time(value) {
    if (!Number.isFinite(value)) return '0:00';
    const seconds = Math.max(0, Math.floor(value));
    return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
  }
  function syncTimeline() {
    const valid = Number.isFinite(audio.duration) && audio.duration > 0;
    seek.disabled = !valid;
    seek.max = valid ? audio.duration : 1;
    seek.value = valid ? audio.currentTime : 0;
    seek.style.setProperty('--range-progress', `${valid ? 100*audio.currentTime/audio.duration : 0}%`);
    seek.setAttribute('aria-valuetext', `${time(audio.currentTime)} von ${time(audio.duration)}`);
    $('currentTime').textContent = time(audio.currentTime);
    $('totalTime').textContent = time(audio.duration);
  }
  function syncPlay() {
    const paused = audio.paused;
    playButton.dataset.playing = String(!paused);
    playButton.setAttribute('aria-label', paused ? 'Abspielen' : 'Pause');
    playButton.title = paused ? 'Abspielen' : 'Pause';
  }
  async function play() {
    const token = ++playbackToken;
    $('playStatus').textContent = '';
    try { await audio.play(); }
    catch (error) {
      if (token !== playbackToken || current === 'none') return;
      $('playStatus').textContent = 'Wiedergabe nicht möglich. Drücke erneut auf Play oder prüfe die Audiodatei.';
    }
    syncPlay();
  }
  function setBackground(track) {
    const image = track && media.get(`background:${track.id}`);
    document.body.dataset.soundtrack = track?.id || 'none';
    document.body.classList.toggle('has-track-background', Boolean(image));
    if (image) document.body.style.setProperty('--track-image', `url("${image.url}")`);
    else document.body.style.removeProperty('--track-image');
    const art = $('playerCover');
    art.style.backgroundImage = image ? `url("${image.url}")` : '';
    art.textContent = image ? '' : track?.initials || '';
    const signature = `${track?.id || 'none'}:${image?.url || ''}`;
    if (signature !== backgroundSignature) {
      backgroundSignature = signature;
      for (const layer of document.querySelectorAll('.ambient-art, .finale__art')) {
        layer.classList.remove('track-reveal');
        void layer.offsetWidth;
        layer.classList.add('track-reveal');
      }
    }
  }
  function selectTrack(id, autoplay = true) {
    const track = byId(id);
    const entry = track && media.get(`audio:${id}`);
    if (!entry) id = 'none';
    const same = id === current && (entry?.url || null) === activeUrl;
    current = id;
    select.value = introSelect.value = id;
    player.hidden = id === 'none';
    document.body.classList.toggle('has-music-player', id !== 'none');
    setBackground(id === 'none' ? null : track);
    if (id !== 'none') {
      $('playerTitle').textContent = track.title;
      $('playerArtist').textContent = track.artist;
    }
    if (!same) {
      ++playbackToken;
      audio.pause();
      activeUrl = entry?.url || null;
      $('playStatus').textContent = '';
      if (id === 'none') audio.removeAttribute('src');
      else audio.src = activeUrl;
      audio.load();
      syncTimeline();
    }
    if (id !== 'none' && autoplay && audio.paused) void play();
    syncPlay();
  }
  function buildOptions(control) {
    const previous = current;
    control.replaceChildren(new Option('Ohne Musik', 'none'));
    for (const track of media.tracks) {
      const loaded = Boolean(media.get(`audio:${track.id}`));
      const option = new Option(`${track.artist} – ${track.title}${loaded ? '' : ' (nicht geladen)'}`, track.id);
      option.disabled = !loaded;
      control.add(option);
    }
    control.value = media.get(`audio:${previous}`) ? previous : 'none';
  }
  function makeCards() {
    for (const track of media.tracks) {
      const card = document.createElement('article');
      card.className = 'soundtrack-card';
      card.dataset.track = track.id;
      const cover = document.createElement('div');
      cover.className = 'soundtrack-card__cover';
      cover.setAttribute('aria-hidden','true');
      const info = document.createElement('div');
      const mood = document.createElement('p'); mood.className = 'soundtrack-card__mood'; mood.textContent = track.mood;
      const title = document.createElement('h3'); title.textContent = track.title;
      const artist = document.createElement('p'); artist.className = 'soundtrack-card__artist'; artist.textContent = track.artist;
      if (track.subtitle) artist.textContent += ` · ${track.subtitle}`;
      const meta = document.createElement('p'); meta.className = 'soundtrack-card__meta'; meta.textContent = `${track.genre} / ${track.languages}`;
      const status = document.createElement('p'); status.className = 'soundtrack-card__status';
      info.append(mood, title, artist, meta, status);
      card.append(cover,info);
      $('soundtrackCards').insertBefore(card, $('silentCard'));
      cardNodes.set(track.id,{cover,status});
    }
  }
  function refresh() {
    const draft = intro.open ? introSelect.value : current;
    buildOptions(select); buildOptions(introSelect);
    const list = $('mediaTrackList'); list.replaceChildren();
    for (const track of media.tracks) {
      const hasAudio = Boolean(media.get(`audio:${track.id}`));
      const bg = media.get(`background:${track.id}`);
      const {cover,status} = cardNodes.get(track.id);
      cover.style.backgroundImage = bg ? `url("${bg.url}")` : '';
      cover.textContent = bg ? '' : track.initials;
      status.textContent = hasAudio ? 'Audio verfügbar' : 'Audio noch nicht geladen';
      status.dataset.available = String(hasAudio);
      const row = document.createElement('li');
      const name = document.createElement('strong'); name.textContent = track.title;
      const state = document.createElement('span'); state.textContent = `Audio: ${hasAudio ? '✓' : '–'} · Hintergrund: ${bg ? '✓' : '–'}`;
      row.append(name,state); list.append(row);
    }
    const audioCount = media.tracks.filter(t => media.get(`audio:${t.id}`)).length;
    const imageCount = media.tracks.filter(t => media.get(`background:${t.id}`)).length;
    mediaSummary.textContent = `${audioCount}/5 Audio · ${imageCount}/5 Hintergründe · ${media.listIllustrations().length}/14 Motive`;
    $('mediaStorage').textContent = media.persistent ? 'Die Dateien bleiben lokal in diesem Browser gespeichert.' : 'Lokaler Dauerspeicher nicht verfügbar. Dateien bleiben nur für diese Sitzung erhalten.';
    if (current !== 'none') selectTrack(current, false);
    else { select.value = introSelect.value = 'none'; }
    if (intro.open && (draft === 'none' || media.get(`audio:${draft}`))) introSelect.value = draft;
    if (artworkKey) {
      const item = media.get(artworkKey);
      if (item) setArtwork(item);
      else restoreCover();
    }
  }
  const artwork = $('quizArtwork');
  const original = {src:artwork.getAttribute('src'), alt:artwork.alt};
  function setArtwork(item) {
    artworkKey = item.key;
    artwork.src = item.url;
    artwork.alt = item.label;
    artwork.classList.add('is-object');
  }
  function restoreCover() {
    artworkKey = null;
    artwork.src = original.src;
    artwork.alt = original.alt;
    artwork.classList.remove('is-object','is-revealed');
  }
  function randomArtwork() {
    const items = media.listIllustrations();
    if (!items.length) return;
    setArtwork(items[Math.floor(Math.random()*items.length)]);
    artwork.classList.remove('is-revealed');
    void artwork.offsetWidth;
    artwork.classList.add('is-revealed');
  }
  function openIntro(callback) {
    onStart = callback;
    introSelect.value = current;
    if (!intro.open) intro.showModal();
  }
  function openLibrary() {
    if (!library.open) library.showModal();
  }
  function setBusy(busy) {
    mediaInput.disabled = busy;
    $('importMediaButton').disabled = busy;
    $('clearMediaButton').disabled = busy;
  }

  select.addEventListener('change', () => selectTrack(select.value));
  introSelect.addEventListener('change', () => { /* selection is applied only on start */ });
  $('confirmSoundtrack').addEventListener('click', () => {
    selectTrack(introSelect.value);
    intro.close();
    const callback = onStart; onStart = null; callback?.();
  });
  $('cancelSoundtrack').addEventListener('click', () => intro.close());
  $('openMedia').addEventListener('click', openLibrary);
  $('introOpenMedia').addEventListener('click', openLibrary);
  $('closeMedia').addEventListener('click', () => library.close());
  $('closeMediaBottom').addEventListener('click', () => library.close());
  $('importMediaButton').addEventListener('click', () => mediaInput.click());
  mediaInput.addEventListener('change', async () => {
    const files = [...mediaInput.files];
    if (!files.length) return;
    setBusy(true); mediaStatus.textContent = 'Dateien werden lokal eingelesen …';
    try {
      const result = await media.importFiles(files);
      mediaStatus.textContent = `${result.count} Datei(en) geladen.${result.skipped.length ? ` Nicht erkannt: ${result.skipped.join(', ')}.` : ''}${!result.persistent ? ' Speicherung nur für diese Sitzung möglich.' : ''}`;
    } catch (error) { mediaStatus.textContent = 'Import fehlgeschlagen. Bitte erneut versuchen.'; console.error(error); }
    finally { mediaInput.value = ''; setBusy(false); }
  });
  $('clearMediaButton').addEventListener('click', async () => {
    if (!window.confirm('Alle lokal gespeicherten Mediendateien aus diesem Browser entfernen?')) return;
    setBusy(true);
    try { await media.clear(); mediaStatus.textContent = 'Lokale Mediendateien entfernt.'; }
    catch (error) { mediaStatus.textContent = 'Dateien konnten nicht gelöscht werden. Bitte erneut versuchen.'; console.error(error); }
    finally { setBusy(false); }
  });
  playButton.addEventListener('click', () => { if (audio.paused) void play(); else { ++playbackToken; audio.pause(); } });
  seek.addEventListener('input', () => { if (Number.isFinite(audio.duration)) { audio.currentTime = Number(seek.value); syncTimeline(); } });
  volume.addEventListener('input', () => { audio.volume = Number(volume.value); });
  for (const event of ['timeupdate','durationchange','loadedmetadata','emptied','seeking']) audio.addEventListener(event, syncTimeline);
  for (const event of ['play','pause','ended']) audio.addEventListener(event, syncPlay);
  audio.addEventListener('error', () => { if (current !== 'none') $('playStatus').textContent = 'Diese Audiodatei kann nicht abgespielt werden. Bitte eine gültige Datei laden.'; });
  // Do not resume audio automatically on reload. The visitor starts in the original theme.
  makeCards();
  select.disabled = introSelect.disabled = true;
  setBusy(true);
  media.subscribe(refresh);
  media.ready.then(() => { ready = true; refresh(); select.disabled = introSelect.disabled = false; setBusy(false); });
  window.Soundtrack = Object.freeze({openIntro, randomArtwork, get ready(){return ready;}});
})();
