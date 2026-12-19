(() => {
  "use strict";

  const Project = window.GiftProject;
  const I18n = window.GiftI18n;
  const t = (key, params) => I18n.t(key, params);
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isLocal = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(location.hostname);
  const previewMode = new URLSearchParams(location.search).get("preview") === "1" && window.self !== window.top;

  let projectId = Project.projectIdFromPath(location.pathname, location.search);
  I18n.setProject(projectId);
  if (!projectId && isLocal && location.pathname === "/") {
    history.replaceState({}, "", "/gift/sample-demo?mock=1");
    projectId = "sample-demo";
  }

  let config = null;
  let api = null;
  let memoryIndex = 0;
  let musicIndex = 0;
  let memories = [];
  let typingTimer = null;
  let fullLetterMarkup = "";
  let fullLetterText = "";
  let lastDetailTrigger = null;

  const screens = $$(".screen");
  const gate = $("#gate");
  const wishScreen = $("#wish-screen");
  const home = $("#home");
  const detailScreen = $("#detail-screen");
  const finale = $("#finale");
  const audio = $("#audio");

  function showScreen(target) {
    screens.forEach(screen => screen.classList.toggle("is-active", screen === target));
    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
  }

  function showState(type, title, message) {
    document.body.classList.remove("app-ready");
    document.body.classList.add("app-loading");
    $("#app-state").dataset.state = type;
    $("#state-loader").hidden = type !== "loading";
    I18n.bind($("#state-eyebrow"), () => type === "loading" ? t("ui.just.a.moment") : type === "not-found" ? t("ui.gift.not.found") : t("ui.something.went.wrong"));
    $("#state-title").textContent = config ? title : type === "loading" ? "Membuka kejutan / Opening your surprise" : "Kado belum dapat dibuka / Gift unavailable";
    $("#state-message").textContent = config ? message : type === "loading" ? "Mohon tunggu / Please wait." : "Periksa link atau coba lagi sebentar. / Check the link or try again shortly.";
    if (!config) { $("#state-eyebrow").textContent = window.GiftCustomization.isMonthsary(projectId) ? "Monthsary Gift" : "Birthday Gift"; $("#state-retry").textContent = "Coba lagi / Try again"; }
    $("#state-retry").hidden = type === "not-found";
  }

  function revealGift() {
    document.body.classList.remove("app-loading");
    document.body.classList.add("app-ready");
    showScreen(gate);
  }

  function renderBirthdayCalendar(model) {
    const weekdays = $("#calendar-weekdays");
    const days = $("#calendar-days");
    weekdays.replaceChildren();
    days.replaceChildren();
    if (!model) return;

    $("#calendar-title").textContent = model.monthLabel;
    model.weekdays.forEach(label => {
      const heading = document.createElement("span");
      heading.setAttribute("role", "columnheader");
      heading.textContent = label;
      weekdays.appendChild(heading);
    });
    model.cells.forEach(cell => {
      const day = document.createElement("span");
      day.className = "calendar-day";
      day.setAttribute("role", "gridcell");
      if (!cell) {
        day.classList.add("is-empty");
        day.setAttribute("aria-hidden", "true");
      } else {
        day.textContent = String(cell.day);
        if (cell.isBirthday) {
          day.classList.add("is-birthday");
          day.setAttribute("aria-current", "date");
          day.setAttribute("aria-label", t("gift.calendarBirthdayAria", { date: model.formattedDate }));
        }
      }
      days.appendChild(day);
    });
  }

  function fillContent() {
    const identity = config.identity;
    $("#recipient-name").textContent = `${identity.recipient || "Birthday Star"}!`;
    I18n.bind($("#gate-recipient"), () => identity.recipient || t("fallback.you"));
    I18n.bind($("#gate-sender"), () => identity.sender || t("fallback.love"));
    const birthdayCalendar = Project.birthdayCalendar(identity.birthdayDate, I18n.locale);
    const calendarTrigger = $("#birthday-calendar-trigger");
    $("#birthday-date").textContent = Project.formatBirthdayDate(identity.birthdayDate, I18n.locale);
    calendarTrigger.hidden = !birthdayCalendar;
    calendarTrigger.disabled = !birthdayCalendar;
    if (birthdayCalendar) calendarTrigger.setAttribute("aria-label", t("gift.calendarOpenAria", { name: identity.recipient || t("fallback.you") }));
    else calendarTrigger.removeAttribute("aria-label");
    renderBirthdayCalendar(birthdayCalendar);
    $("#home-subtitle").textContent = identity.subtitle;
    I18n.bind($("#wish-message"), () => config.warmWish.message || t("ui.may.your.special.day.be.filled"));
    $("#wish-signature").textContent = config.warmWish.signature || identity.sender;
    I18n.bind($("#letter-heading"), () => config.letter.greeting || t("letter.greeting", {name: identity.recipient}));
    const galleryRoom = config.galleryRoom || {};
    const galleryTitle = galleryRoom.title || "Gallery Room";
    const gallerySubtitle = galleryRoom.subtitle || t("ui.a.collection.of.moments.chosen.just");
    $("#memory-card-title").textContent = galleryTitle;
    $("#memory-card-description").textContent = gallerySubtitle;
    $("#memories-title").textContent = galleryTitle;
    $("#memories-subtitle").textContent = gallerySubtitle;
    document.title = t("gift.title", {name: identity.recipient || t("fallback.you")});
  }

  function applyTheme() {
    const theme = Project.getTheme(config.themeId);
    const root = document.documentElement;
    Object.entries(theme.palette).forEach(([name, value]) => {
      const cssName = name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
      root.style.setProperty(`--${cssName}`, value);
    });
    document.body.dataset.theme = theme.id;
    const themeColor = $("meta[name='theme-color']");
    if (themeColor) themeColor.content = theme.palette.yellow;
    const favicon = $("link[rel='icon']");
    if (favicon && theme.gifs.dance) favicon.href = theme.gifs.dance;
  }

  function loadGifSlots() {
    const theme = Project.getTheme(config.themeId);
    $$("[data-gif]").forEach(slot => {
      const key = slot.dataset.gif;
      const source = window.GiftCustomization.asset(projectId, theme, key);
      const themeAlt = t(`theme.${theme.id}.${key}`);
      const image = $("img", slot);
      if (!image) return;
      image.alt = themeAlt;
      if (image.getAttribute("src") === source && !image.hidden && slot.dataset.assetState === "ready") {
        return;
      }
      image.onload = null;
      image.onerror = null;
      image.hidden = true;
      image.removeAttribute("src");
      image.alt = t(`theme.${theme.id}.${key}`);
      slot.dataset.assetState = source ? "loading" : "placeholder";
      if (!source) return;
      image.onerror = () => { image.hidden = true; slot.dataset.assetState = "placeholder"; };
      image.onload = () => { image.hidden = false; slot.dataset.assetState = "ready"; };
      image.src = source;
    });
  }

  function burstConfetti(count = 70) {
    const layer = $("#confetti-layer");
    const palette = Project.getTheme(config?.themeId).palette;
    const colors = [palette.red, palette.yellow, palette.blue, palette.paper, palette.ink];
    for (let index = 0; index < count; index += 1) {
      const piece = document.createElement("i");
      piece.className = "confetti";
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[index % colors.length];
      piece.style.setProperty("--duration", `${2.2 + Math.random() * 2.1}s`);
      piece.style.setProperty("--drift", `${-100 + Math.random() * 200}px`);
      piece.style.setProperty("--rotation", `${Math.random() * 180}deg`);
      piece.style.animationDelay = `${Math.random() * .35}s`;
      layer.appendChild(piece);
      window.setTimeout(() => piece.remove(), 4700);
    }
  }

  function renderMemory(index) {
    if (!memories.length) return;
    memoryIndex = (index + memories.length) % memories.length;
    const memory = memories[memoryIndex];
    const image = $("#memory-image");
    const video = $("#memory-video");
    const placeholder = $("#photo-placeholder");
    $("#memory-title").textContent = memory.title || `Media ${memoryIndex + 1}`;
    I18n.bind($("#memory-caption"), () => memory.story || t("ui.a.little.moment.worth.keeping"));
    placeholder.innerHTML = `${t("media.placeholder")}<br><small>${String(memoryIndex + 1).padStart(2, "0")}</small>`;
    image.hidden = true;
    video.hidden = true;
    image.removeAttribute("src");
    video.pause();
    video.removeAttribute("src");
    placeholder.hidden = false;
    const mediaUrl = memory.mediaUrl || memory.imageUrl || "";
    if (memory.mediaType === "video") {
      video.onloadeddata = () => {
        video.hidden = false;
        placeholder.hidden = true;
        video.play().catch(() => {});
      };
      video.onerror = () => { video.hidden = true; placeholder.hidden = false; };
      video.src = mediaUrl;
      video.load();
    } else {
      image.onload = () => { image.hidden = false; placeholder.hidden = true; };
      image.onerror = () => { image.hidden = true; placeholder.hidden = false; };
      image.src = mediaUrl;
    }
    $$("button", $("#memory-dots")).forEach((dot, dotIndex) => dot.classList.toggle("is-active", dotIndex === memoryIndex));
    $("#memory-card").animate?.(
      [{ opacity: .2, transform: "translateX(12px) rotate(1deg)" }, { opacity: 1, transform: "rotate(-.7deg)" }],
      { duration: reducedMotion ? 1 : 320, easing: "ease-out" }
    );
  }

  function setupMemories() {
    memories = config.gallery.length ? config.gallery : [{ mediaType: "image", mediaUrl: "", title: t("media.special"), story: "" }];
    const memoryDots = $("#memory-dots");
    memoryDots.replaceChildren();
    $(".memory-stage").classList.toggle("is-single", memories.length <= 1);
    $("#memory-prev").hidden = memories.length <= 1;
    $("#memory-next").hidden = memories.length <= 1;
    memoryDots.hidden = memories.length <= 1;
    memories.forEach((_, index) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.setAttribute("aria-label", t("media.show", {count: index + 1}));
      dot.addEventListener("click", () => renderMemory(index));
      memoryDots.appendChild(dot);
    });
    renderMemory(0);
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds)) return "0:00";
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  }

  function updatePlayerState() {
    const playing = !audio.paused && !audio.ended;
    $("#play-button").classList.toggle("is-playing", playing);
    $("#play-button").setAttribute("aria-label", playing ? t("gift.pause") : t("gift.play"));
    $("#record").classList.toggle("is-playing", playing);
  }

  function setupMusicSource() {
    audio.pause();
    audio.preload = "auto";
    musicIndex = Math.min(musicIndex, Math.max(0, config.music.tracks.length - 1));
    loadMusicTrack(musicIndex);
  }

  function loadMusicTrack(index, autoplay = false) {
    const tracks = config.music.tracks || [];
    const track = tracks[index];
    if (!track) {
      audio.removeAttribute("src");
      I18n.bind($("#track-name"), () => t("ui.no.song.yet"));
      I18n.bind($("#artist-name"), () => t("ui.the.playlist.is.empty"));
      I18n.bind($("#music-help"), () => t("ui.no.song.selected.yet"));
      return;
    }
    musicIndex = index;
    audio.src = track.audioUrl;
    audio.load();
    I18n.bind($("#track-name"), () => track.title || t("music.track", {count: index + 1}));
    I18n.bind($("#artist-name"), () => track.artist || t("ui.for.you"));
    I18n.bind($("#music-help"), () => t("music.position", {count: index + 1, total: tracks.length}));
    $("#previous-track").disabled = tracks.length < 2;
    $("#next-track").disabled = tracks.length < 2;
    if (autoplay) audio.play().catch(() => {});
  }

  function moveMusicTrack(direction) {
    const tracks = config.music.tracks || [];
    if (tracks.length < 2) return;
    const nextIndex = (musicIndex + direction + tracks.length) % tracks.length;
    loadMusicTrack(nextIndex, true);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
  }

  function buildLetter() {
    const greeting = config.letter.greeting || t("letter.greeting", {name: config.identity.recipient});
    const paragraphs = config.letter.paragraphs || [];
    const signoff = config.letter.signoff || config.identity.sender;
    fullLetterText = [greeting, ...paragraphs, signoff].join("\n\n");
    fullLetterMarkup = `<strong>${escapeHtml(greeting)}</strong>${paragraphs.map(value => `\n\n${escapeHtml(value)}`).join("")}\n\n<em>${escapeHtml(signoff)}</em>`;
  }

  function typeLetter() {
    const output = $("#letter-copy");
    const plainText = window.GiftCustomization.isMonthsary(projectId)
      ? fullLetterText
      : fullLetterMarkup.replace(/<[^>]*>/g, "");
    let index = 0;
    window.clearInterval(typingTimer);
    output.textContent = "";
    $("#skip-typing").hidden = false;
    $("#finish-button").hidden = true;
    const finish = () => {
      window.clearInterval(typingTimer);
      typingTimer = null;
      output.innerHTML = fullLetterMarkup;
      $("#skip-typing").hidden = true;
      $("#finish-button").hidden = false;
    };
    if (reducedMotion) return finish();
    typingTimer = window.setInterval(() => {
      output.textContent = plainText.slice(0, ++index);
      if (index >= plainText.length) finish();
    }, 25);
    $("#skip-typing").onclick = finish;
  }

  function applyProject(input) {
    config = Project.normalizeProject(input, projectId);
    if (window.GiftCustomization.isMonthsary(projectId)) {
      const cake = $(".cake-illustration");
      cake.style.display = "none";
      if (!$(".monthsary-wish-illustration")) {
        const illustration = document.createElement("img");
        illustration.className = "monthsary-wish-illustration";
        illustration.src = "/assets/gifs/letter.webp";
        illustration.alt = "";
        illustration.width = 110;
        illustration.height = 110;
        illustration.style.objectFit = "contain";
        cake.before(illustration);
      }
    }
    I18n.setLanguage(config.settings.language);
    if (!api && previewMode) api = { submitWish: async wish => ({ wish }) };
    applyTheme();
    fillContent();
    loadGifSlots();
    setupMemories();
    setupMusicSource();
    buildLetter();
    revealGift();
  }

  async function loadProject() {
    if (!projectId || !Project.PROJECT_ID_PATTERN.test(projectId)) {
      showState("not-found", "Kado ini tidak ada", "Periksa kembali link yang kamu terima. Mungkin ada satu bagian yang terlewat.");
      return;
    }
    if (previewMode) {
      showState("loading", "Menunggu preview studio", "Perubahanmu akan muncul di sini secara langsung.");
      window.addEventListener("message", event => {
        if (event.origin !== location.origin || event.data?.type !== "SNOOPY_PREVIEW_PROJECT") return;
        applyProject(event.data.project);
      });
      window.parent.postMessage({ type: "SNOOPY_PREVIEW_READY", projectId }, location.origin);
      return;
    }

    api = new window.GiftApi(projectId);
    showState("loading", "Menyiapkan kejutan kecilmu", "Kami sedang membuka pita dan merapikan semua kejutan di dalamnya.");
    try {
      const payload = await api.getPublicGift();
      applyProject(payload.project || payload);
    } catch (error) {
      if (error.status === 404) {
        showState("not-found", "Kado ini belum bisa dibuka", "Kadonya mungkin masih disiapkan atau link yang kamu buka kurang tepat.");
      } else {
        showState("error", "Kadonya belum berhasil dibuka", "Koneksi sedang kurang bersahabat. Coba buka kembali dalam beberapa saat.");
      }
    }
  }

  $("#state-retry").addEventListener("click", () => location.reload());
  $("#start-btn").addEventListener("click", async () => {
    showScreen(config.settings.wishEnabled ? wishScreen : home);
    if (!config.music.tracks.length) return;
    audio.volume = .78;
    try { await audio.play(); } catch (_) { /* Browser may require a second interaction. */ }
  });

  const wishInput = $("#wish-input");
  const cakeButton = $("#cake-button");
  wishInput.addEventListener("input", () => {
    $("#wish-count").textContent = String([...wishInput.value].length);
    $("#wish-status").textContent = "";
  });
  cakeButton.addEventListener("click", async () => {
    const wish = wishInput.value.trim();
    const status = $("#wish-status");
    if (wish.length < 3) {
      I18n.bind(status, () => t("ui.write.a.few.characters.so.we"));
      wishInput.focus();
      return;
    }
    cakeButton.disabled = true;
    wishInput.disabled = true;
    status.classList.add("is-loading");
    I18n.bind(status, () => t("ui.sending.your.wish"));
    try {
      const result = await api.submitWish(wish, config.identity.recipient);
      $("#submitted-wish-text").textContent = result.wish || wish;
      status.textContent = "";
      $("#flame").classList.add("is-out");
      burstConfetti(55);
      window.setTimeout(() => {
        $("#wish-composer").classList.add("is-complete");
        $("#wish-reveal").classList.add("is-visible");
      }, reducedMotion ? 20 : 500);
    } catch (error) {
      status.classList.remove("is-loading");
      I18n.bind(status, () => I18n.error(error) || t("ui.your.wish.was.not.sent.please"));
      cakeButton.disabled = false;
      wishInput.disabled = false;
      wishInput.focus();
    }
  });

  $("#open-gift-btn").addEventListener("click", () => { burstConfetti(80); showScreen(home); });
  $$('[data-open-view]').forEach(button => {
    button.addEventListener("click", () => {
      const viewName = button.dataset.openView;
      lastDetailTrigger = button;
      $$(".detail-view").forEach(view => view.classList.toggle("is-visible", view.dataset.view === viewName));
      showScreen(detailScreen);
      if (viewName === "memories") renderMemory(memoryIndex);
      if (viewName === "letter") typeLetter();
      if (viewName === "calendar") window.requestAnimationFrame(() => $("#calendar-title").focus({ preventScroll: true }));
    });
  });
  function returnToHome() {
    const focusTarget = lastDetailTrigger;
    showScreen(home);
    window.requestAnimationFrame(() => focusTarget?.focus({ preventScroll: true }));
  }
  $("#back-button").addEventListener("click", returnToHome);
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !detailScreen.classList.contains("is-active")) return;
    event.preventDefault();
    returnToHome();
  });
  $("#memory-prev").addEventListener("click", () => renderMemory(memoryIndex - 1));
  $("#memory-next").addEventListener("click", () => renderMemory(memoryIndex + 1));

  audio.addEventListener("loadedmetadata", () => { $("#duration").textContent = formatTime(audio.duration); });
  audio.addEventListener("error", () => { I18n.bind($("#music-help"), () => t("ui.the.song.could.not.load.please")); });
  audio.addEventListener("timeupdate", () => {
    $("#current-time").textContent = formatTime(audio.currentTime);
    $("#seek").value = audio.duration ? String((audio.currentTime / audio.duration) * 100) : "0";
  });
  audio.addEventListener("play", updatePlayerState);
  audio.addEventListener("pause", updatePlayerState);
  audio.addEventListener("ended", () => {
    if (config.music.tracks.length > 1) moveMusicTrack(1);
    else updatePlayerState();
  });
  $("#play-button").addEventListener("click", async () => {
    try { audio.paused ? await audio.play() : audio.pause(); }
    catch (_) { I18n.bind($("#music-help"), () => t("ui.the.song.could.not.play.please")); }
  });
  $("#previous-track").addEventListener("click", () => moveMusicTrack(-1));
  $("#next-track").addEventListener("click", () => moveMusicTrack(1));
  $("#seek").addEventListener("input", event => {
    if (audio.duration) audio.currentTime = (Number(event.target.value) / 100) * audio.duration;
  });

  $("#finish-button").addEventListener("click", () => { finale.hidden = false; burstConfetti(100); });
  $("#finale-close").addEventListener("click", () => { finale.hidden = true; });
  $("#replay-button").addEventListener("click", () => {
    finale.hidden = true;
    window.clearInterval(typingTimer);
    $("#letter-copy").textContent = "";
    showScreen(gate);
  });

  loadProject();
})();
