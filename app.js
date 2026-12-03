(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const intro = byId('intro');
  const profilePhoto = byId('profile-photo');
  const profileName = 'Vahziinhaa';
  const player = byId('player');
  const enter = byId('enter');
  const back = byId('back');
  const title = byId('track-title');
  const audio = byId('track-audio');
  const backgrounds = [...document.querySelectorAll('.scenery video')];
  const nightclubBackground = byId('nightclub-background');
  const motion = byId('motion');
  const motionLabel = byId('motion-label');
  const play = byId('play');
  const elapsed = byId('elapsed');
  const duration = byId('duration');
  const seek = byId('seek');
  const mute = byId('mute');
  const volume = byId('volume');
  const status = byId('media-status');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let trackRequest = 0;
  let backgroundRequest = 0;
  let backgroundPaused = reducedMotion.matches;
  let visibleBackground = backgrounds[0];
  let requestedBackground = visibleBackground;
  const unavailableBackgrounds = new Set();
  let scrubbing = false;
  let previousVolume = 0.75;

  function avatarUrls(value) {
    if (typeof value !== 'number' && typeof value !== 'string') return [];
    const setting = String(value).trim();
    if (/^\d+$/.test(setting)) return [`https://xat.me/web_gear/chat/av/${setting}.png`];

    return setting.split(/#(?=(?:https?:)?\/\/)/).flatMap((part) => {
      if (!/^(?:https?:)?\/\//i.test(part)) return [];
      try {
        const url = new URL(part, 'https://xat.me');
        if (url.protocol === 'http:') url.protocol = 'https:';
        return url.protocol === 'https:' && !url.username && !url.password ? [url.href] : [];
      } catch {
        return [];
      }
    });
  }

  async function loadProfilePhoto() {
    const endpoint = new URL('https://xat.me/web_gear/chat/profile2.php');
    endpoint.search = new URLSearchParams({ n: profileName, cb: String(Date.now()) });

    try {
      const response = await fetch(endpoint, { cache: 'no-store', credentials: 'omit' });
      if (!response.ok) return;
      const media = (await response.json()).Err?.Media;
      if (!media) return;

      for (const source of new Set([...avatarUrls(media.avatar2), ...avatarUrls(media.avatar)])) {
        const photo = new Image(152, 152);
        photo.alt = `Foto de perfil de ${profileName} no xat`;
        photo.referrerPolicy = 'no-referrer';
        photo.src = source;
        try {
          await photo.decode();
        } catch {
          continue;
        }
        profilePhoto.replaceChildren(photo);
        profilePhoto.hidden = false;
        return;
      }
    } catch {
      // Keep the opening and its button available if xat is unreachable.
    }
  }

  function formatTime(seconds) {
    const whole = Math.floor(seconds);
    const minutes = Math.floor(whole / 60);
    return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
  }

  function updateProgress(position = audio.currentTime) {
    const total = Number.isFinite(audio.duration) && !audio.error ? audio.duration : 0;
    const current = Math.max(0, Math.min(total, position));
    const currentTime = formatTime(current);
    const totalTime = formatTime(total);
    seek.max = total || 1;
    seek.disabled = total === 0;
    seek.value = current;
    seek.style.setProperty('--progress', `${total ? current / total * 100 : 0}%`);
    seek.setAttribute('aria-valuetext', `${currentTime} de ${totalTime}`);
    if (elapsed.textContent !== currentTime) elapsed.textContent = currentTime;
    if (duration.textContent !== totalTime) duration.textContent = totalTime;
  }

  function updatePlayback() {
    const playing = !audio.paused && !audio.ended && !audio.error;
    play.dataset.playing = String(playing);
    play.setAttribute('aria-label', playing ? 'Pausar' : 'Reproduzir');
  }

  function updateVolume() {
    const level = audio.volume;
    const silent = audio.muted || level === 0;
    if (level > 0) previousVolume = level;
    volume.value = level;
    volume.style.setProperty('--progress', `${level * 100}%`);
    mute.dataset.muted = String(silent);
    mute.setAttribute('aria-pressed', String(silent));
    mute.setAttribute('aria-label', silent ? 'Ativar som' : 'Silenciar');
  }

  function pauseTrack() {
    ++trackRequest;
    audio.pause();
    updatePlayback();
  }

  function resetTrack() {
    pauseTrack();
    scrubbing = false;
    audio.currentTime = 0;
    updateProgress(0);
    status.textContent = '';
  }

  async function startTrack() {
    const request = ++trackRequest;
    status.textContent = '';
    if (audio.error) audio.load();
    try {
      await audio.play();
      if (request === trackRequest) updatePlayback();
    } catch (error) {
      if (request !== trackRequest || error.name === 'AbortError') return;
      updatePlayback();
      status.textContent = error.name === 'NotAllowedError'
        ? 'O navegador bloqueou o áudio. Toque em Reproduzir para tentar de novo.'
        : 'Não foi possível tocar a música. Tente de novo.';
    }
  }

  function updateMotion(paused) {
    backgroundPaused = paused;
    window.finessePetals?.setPaused(paused);
    const label = paused ? 'Animar fundo' : 'Pausar fundo';
    motionLabel.textContent = label;
    motion.setAttribute('aria-label', label);
    motion.setAttribute('aria-pressed', String(paused));
  }

  function backgroundFade() {
    return nightclubBackground?.getAnimations?.().find((animation) => animation.transitionProperty === 'opacity');
  }

  function nextBackground(after) {
    const start = backgrounds.indexOf(after);
    for (let step = 1; step <= backgrounds.length; step++) {
      const video = backgrounds[(start + step) % backgrounds.length];
      if (!unavailableBackgrounds.has(video)) return video;
    }
  }

  function failBackground(video) {
    if (unavailableBackgrounds.has(video)) return;
    unavailableBackgrounds.add(video);
    if (!backgroundPaused && video === requestedBackground) {
      void startBackground(nextBackground(video));
    }
  }

  async function startBackground(video) {
    if (!video) {
      setMotion(true);
      return;
    }
    const request = ++backgroundRequest;
    requestedBackground = video;
    try {
      await video.play();
    } catch (error) {
      if (request !== backgroundRequest) return;
      if (error.name === 'NotAllowedError') setMotion(true);
      else failBackground(video);
      return;
    }
    if (request !== backgroundRequest) return;
    const fade = backgroundFade();
    if (fade?.playState === 'paused') fade.play();
    if (visibleBackground !== video) {
      visibleBackground.pause();
      delete visibleBackground.dataset.active;
      video.dataset.active = '';
      visibleBackground = video;
    }
    const next = nextBackground(video);
    if (next && next !== video) next.preload = 'auto';
  }

  function setMotion(paused) {
    updateMotion(paused);
    if (paused) {
      ++backgroundRequest;
      for (const video of backgrounds) video.pause();
      backgroundFade()?.pause();
      return;
    }
    const finished = requestedBackground === visibleBackground && requestedBackground?.ended;
    const video = finished || unavailableBackgrounds.has(requestedBackground)
      ? nextBackground(requestedBackground)
      : requestedBackground;
    void startBackground(video);
  }

  function releaseSeek() {
    scrubbing = false;
    updateProgress();
  }

  enter.addEventListener('click', () => {
    intro.hidden = true;
    player.hidden = false;
    back.hidden = false;
    void startTrack();
    title.focus({ preventScroll: true });
  });
  back.addEventListener('click', () => {
    resetTrack();
    player.hidden = true;
    back.hidden = true;
    intro.hidden = false;
    enter.focus({ preventScroll: true });
  });
  play.addEventListener('click', () => {
    if (audio.paused || audio.ended) void startTrack();
    else pauseTrack();
  });

  seek.addEventListener('input', () => {
    scrubbing = true;
    updateProgress(seek.valueAsNumber);
  });
  seek.addEventListener('change', () => {
    if (!seek.disabled) audio.currentTime = seek.valueAsNumber;
    releaseSeek();
  });
  seek.addEventListener('blur', releaseSeek);
  seek.addEventListener('pointercancel', releaseSeek);
  volume.addEventListener('input', () => {
    audio.volume = volume.valueAsNumber;
    audio.muted = false;
    updateVolume();
  });
  mute.addEventListener('click', () => {
    if (audio.volume === 0) {
      audio.volume = previousVolume;
      audio.muted = false;
    } else audio.muted = !audio.muted;
    updateVolume();
  });

  for (const event of ['loadedmetadata', 'durationchange', 'timeupdate', 'emptied']) {
    audio.addEventListener(event, () => { if (!scrubbing) updateProgress(); });
  }
  for (const event of ['play', 'pause', 'playing']) audio.addEventListener(event, updatePlayback);
  audio.addEventListener('volumechange', updateVolume);
  audio.addEventListener('ended', () => { if (audio.ended) resetTrack(); });
  audio.addEventListener('error', () => {
    if (!audio.error) return;
    pauseTrack();
    releaseSeek();
    status.textContent = 'Não foi possível carregar a música. Tente de novo.';
  });

  for (const video of backgrounds) {
    video.muted = true;
    video.addEventListener('ended', () => {
      if (!backgroundPaused && video === requestedBackground && video.ended) {
        void startBackground(nextBackground(video));
      }
    });
    video.addEventListener('error', () => failBackground(video), true);
  }
  motion.addEventListener('click', () => setMotion(!backgroundPaused));
  reducedMotion.addEventListener('change', (event) => setMotion(event.matches));
  window.addEventListener('pagehide', pauseTrack);
  audio.volume = volume.valueAsNumber;
  updateProgress();
  updateVolume();
  updatePlayback();
  setMotion(backgroundPaused);
  void loadProfilePhoto();
})();
