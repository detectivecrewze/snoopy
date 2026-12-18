(() => {
  "use strict";

  const Project = window.GiftProject;
  const I18n = window.GiftI18n;
  const t = (key, params) => I18n.t(key, params);
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const isLocalHost = ["localhost", "127.0.0.1", "::1"].includes(location.hostname);
  const DEFAULT_MUSIC_COVER = "/assets/gifs/dance.webp";
  const WARM_PRESETS = Object.freeze({simple: () => t("preset.warm.simple"), heartfelt: () => t("preset.warm.heartfelt"), cheerful: () => t("preset.warm.cheerful")});
  const LETTER_PRESETS = Object.freeze(Object.fromEntries(["warm", "prayer", "cheerful"].map(key => [key, ({ recipient, sender }) => {
    const names = {recipient: recipient || t("fallback.recipient"), sender: sender || t("fallback.sender")};
    return {greeting: t(`preset.letter.${key}.0`, names), paragraphs: [1,2,3].map(i => t(`preset.letter.${key}.${i}`, names)), signoff: t(`preset.letter.${key}.4`, names)};
  }])));

  const QR_PALETTES = Object.freeze({
    berry: { ink: "#ef7297", accent: "#f5adc1", paper: "#fffaf1" },
    comic: { ink: "#e94238", accent: "#f8d44c", paper: "#fffdf4" },
    midnight: { ink: "#173560", accent: "#7db7df", paper: "#fff8d8" },
    lavender: { ink: "#7251a3", accent: "#d9b8ee", paper: "#fff9fc" },
    yellow: { ink: "#b46d00", accent: "#fad84a", paper: "#fffef2" }
  });
  const projectId = Project.projectIdFromPath(location.pathname, location.search);
  I18n.setProject(projectId);
  const isMonthsary = window.GiftCustomization.isMonthsary(projectId);
  if (isMonthsary) {
    document.title = "Monthsary Gift Studio — Ashaa";
    document.body.dataset.giftCustomization = "ashaa-monthsary";
  }
  const tokenStorageKey = `snoopy-studio:token:${projectId}`;
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  const incomingToken = hash.get("token") || "";
  if (incomingToken) {
    sessionStorage.setItem(tokenStorageKey, incomingToken);
    history.replaceState({}, "", `${location.pathname}${location.search}`);
  }
  const token = incomingToken || sessionStorage.getItem(tokenStorageKey) || "";

  let api = null;
  let draft = Project.emptyProject(projectId || "new-gift");
  let currentStep = 1;
  let saveTimer = null;
  let saveQueue = Promise.resolve();
  let isPublishing = false;
  let previewTimer = null;
  let catalogTracks = [];
  let previewTrackId = "";
  let activeMusicIndex = 0;
  let qrInstance = null;
  let qrPaletteKey = "berry";
  let qrRenderVersion = 0;
  let qrRenderPromise = Promise.resolve(null);
  const qrIllustrationCache = new Map();
  let studioReady = false;
  let pendingDeleteMediaId = "";
  let pendingDeleteWishId = "";
  let pendingDeleteWishNode = null;
  let photoCropper = null;
  let pendingPhotoCrop = null;
  let cropZoomValue = 0;
  let cropRotation = 0;
  let hasUnpublishedChanges = false;
  let workerSupportsThemes = true;
  let workerSupportsLanguage = true;
  let draftRevision = 0;

  function showState(title, message, options = {}) {
    $("#studio-state").hidden = false;
    $("#studio-shell").hidden = true;
    $("#studio-state-title").textContent = studioReady ? title : isMonthsary ? "Studio / Monthsary Gift" : "Studio / Birthday Gift";
    $("#studio-state-message").textContent = studioReady ? message : options.retry || options.sticker ? "Studio belum dapat dibuka. Periksa magic link atau coba lagi. / Unable to open Studio. Check your magic link or try again." : "Membuka studio / Opening studio...";
    if (!studioReady) $("#studio-retry").textContent = "Coba lagi / Try again";
    $("#state-sticker").textContent = options.sticker || "STUDIO";
    $("#studio-retry").hidden = !options.retry;
  }

  function showStudio() {
    $("#studio-state").hidden = true;
    $("#studio-shell").hidden = false;
    studioReady = true;
    setSaveState("saved", hasUnpublishedChanges ? t("ui.draft.changes.saved.not.live.yet") : draft.status === "published" ? t("ui.gift.published") : t("ui.draft.saved"));
  }

  function setSaveState(state, message) {
    const element = $("#save-state");
    element.dataset.state = state;
    $("span", element).textContent = message;
  }

  function setError(name, message = "") {
    const target = $(`[data-error-for="${name}"]`);
    if (target) target.textContent = message;
  }

  function clearErrors() {
    $$('[data-error-for]').forEach(element => { element.textContent = ""; });
    $("#publish-errors").hidden = true;
    $("#publish-errors").replaceChildren();
  }

  function fillForm(project) {
    I18n.setLanguage(project.settings.language);
    $("#studio-language").value = project.settings.language;
    const themeInput = $(`input[name="themeId"][value="${project.themeId}"]`) || $('input[name="themeId"][value="snoopy"]');
    if (themeInput) themeInput.checked = true;
    $("#recipient").value = project.identity.recipient;
    $("#sender").value = project.identity.sender;
    $("#birthday-date-input").value = /^\d{4}-\d{2}-\d{2}$/.test(project.identity.birthdayDate) ? project.identity.birthdayDate : "";
    $("#subtitle").value = project.identity.subtitle;
    $("#warm-message").value = project.warmWish.message;
    $("#warm-signature").value = project.warmWish.signature;
    $("#warm-count").textContent = String(project.warmWish.message.length);
    $("#gallery-room-title").value = project.galleryRoom.title;
    $("#gallery-room-subtitle").value = project.galleryRoom.subtitle;
    $("#letter-greeting").value = project.letter.greeting;
    $("#letter-body").value = project.letter.paragraphs.join("\n\n");
    $("#letter-signoff").value = project.letter.signoff;
    $("#letter-count").textContent = String($("#letter-body").value.length);
    $("#wish-enabled").checked = project.settings.wishEnabled;
    $("#project-label").textContent = project.projectId;
    renderGallery();
    activeMusicIndex = Math.min(activeMusicIndex, Math.max(0, project.music.tracks.length - 1));
    renderPlaylist();
    updateActiveMusicEditor();
    updatePublishedResult();
  }

  function readForm() {
    const musicTracks = (draft.music.tracks || []).map(track => ({ ...track }));
    if (musicTracks[activeMusicIndex]) {
      musicTracks[activeMusicIndex].title = $("#music-title").value.trim();
      musicTracks[activeMusicIndex].artist = $("#music-artist").value.trim();
    }
    draft = Project.normalizeProject({
      ...draft,
      themeId: $('input[name="themeId"]:checked')?.value || Project.DEFAULT_THEME_ID,
      identity: {
        recipient: $("#recipient").value,
        sender: $("#sender").value,
        birthdayDate: $("#birthday-date-input").value,
        subtitle: $("#subtitle").value
      },
      warmWish: {
        message: $("#warm-message").value,
        signature: $("#warm-signature").value
      },
      galleryRoom: {
        title: $("#gallery-room-title").value,
        subtitle: $("#gallery-room-subtitle").value
      },
      gallery: draft.gallery,
      music: { tracks: musicTracks },
      letter: {
        greeting: $("#letter-greeting").value,
        paragraphs: $("#letter-body").value.split(/\n\s*\n/).map(value => value.trim()).filter(Boolean),
        signoff: $("#letter-signoff").value
      },
      settings: { wishEnabled: $("#wish-enabled").checked, language: $("#studio-language").value }
    }, projectId);
    return draft;
  }

  function scheduleSave(immediate = false) {
    if (!studioReady) return;
    draftRevision += 1;
    if (draft.status === "published") hasUnpublishedChanges = true;
    setSaveState("saving", t("ui.saving.changes"));
    window.clearTimeout(saveTimer);
    if (immediate) {
      readForm();
      saveDraft("draft").catch(() => {});
      if (currentStep === 7) schedulePreview();
      updatePublishedResult();
      return;
    }
    // Autosave must never run the full publish validation. A published gift can
    // temporarily be incomplete while its owner replaces media or edits a field.
    saveTimer = window.setTimeout(() => {
      readForm();
      saveDraft("draft").catch(() => {});
      if (currentStep === 7) schedulePreview();
      updatePublishedResult();
    }, 700);
  }

  async function performSaveDraft(status = "draft") {
    window.clearTimeout(saveTimer);
    readForm();
    const intendedThemeId = draft.themeId;
    const intendedLanguage = draft.settings.language;
    const revision = draftRevision;
    const snapshot = JSON.parse(JSON.stringify(draft));
    try {
      const payload = await api.saveStudio(snapshot, status);
      workerSupportsLanguage = payload.project?.settings?.language === intendedLanguage;
      $("#backend-language-warning").hidden = workerSupportsLanguage;
      if (!workerSupportsLanguage) throw I18n.failure("language.unsupported");
      const saved = Project.normalizeProject(payload.project, projectId);
      if (revision === draftRevision) draft = saved;
      else {
        readForm();
        Object.assign(draft, {status: saved.status, createdAt: saved.createdAt, updatedAt: saved.updatedAt, publishedAt: saved.publishedAt});
      }
      const themeWasDropped = intendedThemeId !== Project.DEFAULT_THEME_ID && saved.themeId !== intendedThemeId;
      if (themeWasDropped) {
        workerSupportsThemes = false;
        if (revision === draftRevision) draft.themeId = intendedThemeId;
        updateBackendThemeWarning();
        if (status === "published") throw I18n.failure("ui.this.theme.cannot.be.published.with");
      }
      if (status === "published") hasUnpublishedChanges = revision !== draftRevision;
      if (revision !== draftRevision) { updatePublishedResult(payload.giftUrl); return payload; }
      setSaveState("saved", status === "published"
        ? t("ui.gift.published")
        : draft.status === "published" ? t("ui.draft.changes.saved.not.live.yet") : t("ui.draft.saved"));
      updatePublishedResult(payload.giftUrl);
      return payload;
    } catch (error) {
      setSaveState("error", I18n.error(error) || t("ui.draft.not.saved"));
      throw error;
    }
  }

  function saveDraft(status = "draft") {
    // Keep autosave and Publish ordered. A slower autosave must never finish
    // after Publish and leave the Studio looking out of sync with the live gift.
    window.clearTimeout(saveTimer);
    const operation = saveQueue.catch(() => {}).then(() => performSaveDraft(status));
    saveQueue = operation;
    return operation;
  }

  function stepErrors(step) {
    readForm();
    const errors = {};
    if (step === 1) {
      if (draft.identity.recipient.length < 2) errors.recipient = t("ui.please.enter.the.recipient.s.name");
      if (draft.identity.sender.length < 2) errors.sender = t("ui.please.enter.the.sender.s.name");
      if (!draft.identity.birthdayDate) errors.birthdayDate = t("ui.please.enter.the.birthday.date");
    }
    if (step === 2 && draft.warmWish.message.length < 3) errors.warmWish = t("ui.please.write.a.birthday.wish");
    if (step === 3) {
      if (draft.galleryRoom.title.length < 2) errors.galleryRoomTitle = t("ui.please.name.your.gallery.room");
      if (!draft.gallery.length || !draft.gallery[0].mediaUrl) errors.gallery = t("ui.please.add.at.least.one.photo");
    }
    if (step === 4) {
      if (!draft.music.tracks.length) errors.music = t("ui.please.choose.or.upload.at.least");
      if (draft.music.tracks.some(track => !track.audioUrl || !track.title)) errors.musicTitle = t("ui.every.song.needs.an.audio.file");
    }
    if (step === 5) {
      if (!draft.letter.greeting) errors.greeting = t("ui.please.add.a.letter.greeting");
      if (!draft.letter.paragraphs.length) errors.letter = t("ui.please.write.your.letter");
      if (!draft.letter.signoff) errors.signoff = t("ui.please.add.a.signoff");
    }
    return errors;
  }

  function validateStep(step) {
    clearErrors();
    const errors = stepErrors(step);
    Object.entries(errors).forEach(([name, message]) => setError(name, message));
    if (Object.keys(errors).length) {
      $(`[data-error-for="${Object.keys(errors)[0]}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    }
    return true;
  }

  function goToStep(nextStep, options = {}) {
    const target = Math.max(1, Math.min(7, nextStep));
    if (target > currentStep && !options.skipValidation && !validateStep(currentStep)) return;
    currentStep = target;
    $("#language-info").open = false;
    $$(".wizard-step").forEach(step => step.classList.toggle("is-active", Number(step.dataset.step) === currentStep));
    $$("#step-list li").forEach(item => {
      const step = Number(item.dataset.stepTarget);
      item.classList.toggle("is-active", step === currentStep);
      item.classList.toggle("is-complete", step < currentStep);
    });
    $("#previous-step").hidden = currentStep === 1;
    $("#next-step").hidden = currentStep === 7;
    I18n.bind($("#mobile-step-label"), () => t("studio.step", {count: currentStep}));
    $("#mobile-progress-bar").style.width = `${(currentStep / 7) * 100}%`;
    $("#add-photo-floating").hidden = currentStep !== 3;
    if (currentStep === 6) loadWishes();
    if (currentStep === 7) {
      sendPreview();
      updatePublishedResult();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function currentGalleryItem(itemId, node) {
    if (itemId) {
      const found = draft.gallery.find(item => item.id === itemId);
      if (found) return found;
    }
    if (node) {
      const nodeId = node.dataset?.galleryId;
      if (nodeId) {
        const found = draft.gallery.find(item => item.id === nodeId);
        if (found) return found;
      }
      const editor = $("#gallery-editor");
      if (editor) {
        const index = Array.from(editor.children).indexOf(node);
        if (index >= 0 && draft.gallery[index]) return draft.gallery[index];
      }
    }
    return null;
  }

  function requestDeleteGalleryItem(itemId, displayIndex) {
    const item = currentGalleryItem(itemId);
    if (!item) return;
    pendingDeleteMediaId = itemId;
    const label = item.title ? `Media ${String(displayIndex + 1).padStart(2, "0")}: ${item.title}` : `Media ${String(displayIndex + 1).padStart(2, "0")}`;
    $("#delete-media-name").textContent = label;
    const dialog = $("#delete-media-dialog");
    if (typeof dialog.showModal === "function") dialog.showModal();
  }

  function closeDeleteMediaDialog() {
    pendingDeleteMediaId = "";
    const dialog = $("#delete-media-dialog");
    if (dialog.open) dialog.close();
  }

  function confirmDeleteGalleryItem() {
    const currentIndex = draft.gallery.findIndex(entry => entry.id === pendingDeleteMediaId);
    if (currentIndex < 0) return closeDeleteMediaDialog();
    if (draft.gallery.length === 1) {
      draft.gallery = [{ id: Project.makeId("media"), mediaType: "image", mediaUrl: "", imageUrl: "", title: "", story: "" }];
    } else {
      draft.gallery.splice(currentIndex, 1);
    }
    closeDeleteMediaDialog();
    renderGallery();
    scheduleSave();
  }

  function syncGalleryInputsFromDom() {
    const editor = $("#gallery-editor");
    if (!editor) return;
    $$(".gallery-item", editor).forEach((node, idx) => {
      const id = node.dataset.galleryId;
      const item = draft.gallery.find(entry => entry.id === id) || draft.gallery[idx];
      if (item) {
        const titleInput = $(".gallery-title", node);
        const storyInput = $(".gallery-story", node);
        if (titleInput) item.title = titleInput.value;
        if (storyInput) item.story = storyInput.value;
      }
    });
  }

  function moveGalleryItem(fromIndex, toIndex) {
    syncGalleryInputsFromDom();
    if (fromIndex < 0 || fromIndex >= draft.gallery.length) return;
    if (toIndex < 0 || toIndex >= draft.gallery.length) return;
    if (fromIndex === toIndex) return;
    const [moved] = draft.gallery.splice(fromIndex, 1);
    draft.gallery.splice(toIndex, 0, moved);
    renderGallery();
    scheduleSave();
    const movedId = moved?.id;
    if (movedId) {
      requestAnimationFrame(() => $(`#gallery-editor [data-gallery-id="${movedId}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    }
  }

  function makeFirstGalleryItem(fromIndex) {
    syncGalleryInputsFromDom();
    if (fromIndex <= 0 || fromIndex >= draft.gallery.length) return;
    const [moved] = draft.gallery.splice(fromIndex, 1);
    draft.gallery.unshift(moved);
    renderGallery();
    scheduleSave();
    const movedId = moved?.id;
    if (movedId) {
      requestAnimationFrame(() => $(`#gallery-editor [data-gallery-id="${movedId}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    }
  }

  function renderGallery() {
    const editor = $("#gallery-editor");
    const template = $("#gallery-item-template");
    editor.replaceChildren();
    draft.gallery.forEach((item, index) => {
      const node = template.content.firstElementChild.cloneNode(true);
      const itemId = item.id;
      node.dataset.galleryId = itemId;
      $(".gallery-number", node).textContent = String(index + 1).padStart(2, "0");

      // Setup Photo Navigator Controls
      const firstBadge = $(".first-photo-badge", node);
      const makeFirstBtn = $(".make-first-btn", node);
      const moveUpBtn = $(".move-up-btn", node);
      const moveDownBtn = $(".move-down-btn", node);
      const navControls = $(".gallery-nav-controls", node);

      if (firstBadge) firstBadge.hidden = index !== 0;
      if (makeFirstBtn) {
        makeFirstBtn.hidden = index === 0 || draft.gallery.length <= 1;
        makeFirstBtn.addEventListener("click", () => makeFirstGalleryItem(index));
      }
      if (moveUpBtn) {
        moveUpBtn.disabled = index === 0;
        moveUpBtn.addEventListener("click", () => moveGalleryItem(index, index - 1));
      }
      if (moveDownBtn) {
        moveDownBtn.disabled = index === draft.gallery.length - 1;
        moveDownBtn.addEventListener("click", () => moveGalleryItem(index, index + 1));
      }
      if (navControls && draft.gallery.length <= 1) {
        navControls.hidden = true;
      }

      const image = $("img", node);
      const video = $("video", node);
      const upload = $(".polaroid-upload", node);
      const mediaUrl = item.mediaUrl || item.imageUrl || "";
      if (mediaUrl) {
        const media = item.mediaType === "video" ? video : image;
        media.src = mediaUrl;
        media.hidden = false;
        upload.classList.add("has-image");
        I18n.bind($(".polaroid-upload label span", node), () => t("ui.replace.media"));
        media.addEventListener("error", () => {
          const errorBox = $(".photo-upload-error", node);
          I18n.bind(errorBox, () => t("ui.media.saved.but.unavailable.from.the"));
          errorBox.hidden = false;
        });
        if (item.mediaType === "video") video.play().catch(() => {});
      }
      $(".gallery-title", node).value = item.title;
      $(".gallery-story", node).value = item.story;
      $(".gallery-title", node).addEventListener("input", event => {
        const current = currentGalleryItem(itemId);
        if (current) current.title = event.target.value;
      });
      $(".gallery-story", node).addEventListener("input", event => {
        const current = currentGalleryItem(itemId);
        if (current) current.story = event.target.value;
      });
      $(".remove-photo", node).addEventListener("click", () => {
        requestDeleteGalleryItem(itemId, index);
      });
      $(".gallery-file", node).addEventListener("change", event => {
        const file = event.target.files[0];
        event.target.value = "";
        uploadGalleryMedia(file, itemId, node);
      });
      editor.appendChild(node);
    });
    const galleryFull = draft.gallery.length >= Project.MAX_GALLERY_ITEMS;
    $("#add-photo").disabled = galleryFull;
    $("#add-photo-floating").disabled = galleryFull;
  }

  function galleryUploadError(node, messageKey) {
    const errorBox = $(".photo-upload-error", node);
    I18n.bind(errorBox, () => t("studio.uploadError", {message: t(messageKey)}));
    errorBox.hidden = false;
    setError("gallery", t(messageKey));
  }

  function closePhotoCropper() {
    if (photoCropper) photoCropper.destroy();
    photoCropper = null;
    if (pendingPhotoCrop?.objectUrl) URL.revokeObjectURL(pendingPhotoCrop.objectUrl);
    pendingPhotoCrop = null;
    cropZoomValue = 0;
    cropRotation = 0;
    $("#cropper-source").removeAttribute("src");
    $("#cropper-error").hidden = true;
    $("#cropper-zoom").value = "0";
    const dialog = $("#photo-crop-dialog");
    if (dialog.open) dialog.close();
  }

  async function openPhotoCropper(file, itemId, node) {
    const CropperConstructor = window.Cropper?.default;
    if (typeof CropperConstructor !== "function") return galleryUploadError(node, "ui.the.photo.editor.has.not.loaded");
    if (file.size > 8 * 1024 * 1024) return galleryUploadError(node, "ui.photos.must.be.8.mb.or");
    closePhotoCropper();
    const source = $("#cropper-source");
    const objectUrl = URL.createObjectURL(file);
    pendingPhotoCrop = { file, itemId, node, objectUrl };
    source.src = objectUrl;
    $("#photo-crop-dialog").showModal();
    try {
      await source.decode();
      if (!pendingPhotoCrop || pendingPhotoCrop.objectUrl !== objectUrl) return;
      photoCropper = new CropperConstructor(source, { container: $("#cropper-stage") });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const selection = photoCropper.getCropperSelection();
      if (!selection) throw I18n.failure("ui.the.crop.area.is.not.ready");
      selection.aspectRatio = 4 / 3;
      selection.initialAspectRatio = 4 / 3;
      selection.initialCoverage = .82;
      selection.$reset();
      await applyDefaultCropZoom();
    } catch (error) {
      I18n.bind($("#cropper-error"), () => I18n.error(error) || t("ui.the.photo.could.not.be.opened"));
      $("#cropper-error").hidden = false;
    }
  }

  async function applyDefaultCropZoom() {
    if (!photoCropper) return;
    await new Promise(resolve => requestAnimationFrame(resolve));
    const image = photoCropper.getCropperImage();
    const selection = photoCropper.getCropperSelection();
    if (!image || !selection) return;
    const imageRect = image.getBoundingClientRect();
    const selectionRect = selection.getBoundingClientRect();
    const coverScale = Math.max(
      selectionRect.width / Math.max(1, imageRect.width),
      selectionRect.height / Math.max(1, imageRect.height)
    );
    const zoomAmount = Math.min(1, Math.max(.25, coverScale - 1 + .04));
    image.$zoom(zoomAmount);
    cropZoomValue = Math.round(zoomAmount * 100);
    $("#cropper-zoom").value = String(cropZoomValue);
  }

  async function resetPhotoCropper() {
    if (!photoCropper) return;
    photoCropper.getCropperImage()?.$resetTransform();
    const selection = photoCropper.getCropperSelection();
    if (selection) {
      selection.aspectRatio = 4 / 3;
      selection.initialAspectRatio = 4 / 3;
      selection.initialCoverage = .82;
      selection.$reset();
    }
    cropZoomValue = 0;
    cropRotation = 0;
    $("#cropper-zoom").value = "0";
    await applyDefaultCropZoom();
  }

  async function confirmPhotoCrop() {
    if (!photoCropper || !pendingPhotoCrop) return;
    const confirmButton = $("#confirm-photo-crop");
    const errorBox = $("#cropper-error");
    confirmButton.disabled = true;
    I18n.bind(confirmButton, () => t("ui.preparing.photo"));
    errorBox.hidden = true;
    try {
      const selection = photoCropper.getCropperSelection();
      if (!selection) throw I18n.failure("ui.the.crop.area.is.not.ready");
      const source = $("#cropper-source");
      const cropperImage = photoCropper.getCropperImage();
      const swapDimensions = Math.abs(cropRotation / 90) % 2 === 1;
      const naturalWidth = swapDimensions ? source.naturalHeight : source.naturalWidth;
      const naturalHeight = swapDimensions ? source.naturalWidth : source.naturalHeight;
      const baseWidth = Math.max(1, swapDimensions ? cropperImage?.clientHeight || 1 : cropperImage?.clientWidth || 1);
      const [matrixA = 1, matrixB = 0] = cropperImage?.$getTransform?.() || [];
      const transformScale = Math.max(.0001, Math.hypot(matrixA, matrixB));
      const selectedSourceWidth = selection.width * (naturalWidth / baseWidth) / transformScale;
      const largestCropWidth = Math.max(1, Math.min(naturalWidth, naturalHeight * (4 / 3), selectedSourceWidth));
      const outputWidth = Math.max(1, Math.min(1600, Math.round(largestCropWidth)));
      const outputHeight = Math.max(1, Math.min(1200, Math.round(outputWidth * (3 / 4))));
      const canvas = await selection.$toCanvas({
        width: outputWidth,
        height: outputHeight,
        beforeDraw(context, outputCanvas) {
          context.fillStyle = "#fffdf8";
          context.fillRect(0, 0, outputCanvas.width, outputCanvas.height);
        }
      });
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", .86));
      if (!blob) throw I18n.failure("ui.the.cropped.photo.could.not.be");
      const { file, itemId, node } = pendingPhotoCrop;
      const croppedFile = new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}-cropped.webp`, { type: "image/webp" });
      closePhotoCropper();
      await uploadFinalGalleryMedia(croppedFile, false, itemId, node);
    } catch (error) {
      I18n.bind(errorBox, () => I18n.error(error) || t("ui.the.photo.could.not.be.cropped"));
      errorBox.hidden = false;
    } finally {
      confirmButton.disabled = false;
      I18n.bind(confirmButton, () => t("ui.use.photo"));
    }
  }

  async function uploadFinalGalleryMedia(file, isVideo, itemId, node) {
    const badge = $(".uploading-badge", node);
    const errorBox = $(".photo-upload-error", node);
    if (badge) {
      badge.hidden = false;
      I18n.bind(badge, () => t("ui.uploading"));
    }
    if (errorBox) {
      errorBox.hidden = true;
      errorBox.textContent = "";
    }
    setError("gallery", "");
    setSaveState("saving", t("ui.uploading.media"));
    try {
      const result = await api.upload(file, isVideo ? "video" : "photo");
      let current = currentGalleryItem(itemId, node);
      if (!current) {
        const editor = $("#gallery-editor");
        const nodeIndex = node && editor ? Array.from(editor.children).indexOf(node) : -1;
        if (nodeIndex >= 0 && draft.gallery[nodeIndex]) {
          current = draft.gallery[nodeIndex];
        } else if (draft.gallery.length > 0) {
          current = draft.gallery[draft.gallery.length - 1];
        }
      }
      if (!current) throw I18n.failure("ui.media.slot.not.found.please.add");
      current.mediaType = isVideo ? "video" : "image";
      current.mediaUrl = result.url;
      current.imageUrl = isVideo ? "" : result.url;
      renderGallery();
      scheduleSave();
    } catch (error) {
      const message = I18n.error(error) || t("media.uploadFailed");
      console.error("Gallery media upload failed", { message, status: error.status, response: error.payload });
      if (errorBox) {
        I18n.bind(errorBox, () => t("studio.uploadError", {message: I18n.error(error)}));
        errorBox.hidden = false;
      }
      setError("gallery", message);
      setSaveState("error", t("ui.media.not.uploaded"));
    } finally {
      if (badge) badge.hidden = true;
    }
  }

  async function uploadGalleryMedia(file, itemId, node) {
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase() || "";
    const imageExtensions = ["jpg", "jpeg", "png", "webp"];
    const videoExtensions = ["mp4", "webm", "mov"];
    const fileType = (file.type || "").toLowerCase();
    const isVideo = ["video/mp4", "video/webm", "video/quicktime"].includes(fileType) || videoExtensions.includes(extension);
    const isImage = ["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(fileType) || imageExtensions.includes(extension);
    if (!isVideo && !isImage) return galleryUploadError(node, "ui.use.jpg.png.webp.photos.or");
    if (isVideo && file.size > 20 * 1024 * 1024) return galleryUploadError(node, "ui.videos.must.be.20.mb.or");
    if (isImage) return openPhotoCropper(file, itemId, node);
    const expectedVideoType = extension === "webm" ? "video/webm" : extension === "mov" ? "video/quicktime" : "video/mp4";
    const normalizedVideo = file.type === expectedVideoType ? file : new File([file], file.name, { type: expectedVideoType });
    await uploadFinalGalleryMedia(normalizedVideo, true, itemId, node);
  }

  function addGalleryItem() {
    if (draft.gallery.length >= Project.MAX_GALLERY_ITEMS) return;
    draft.gallery.push({ id: Project.makeId("media"), mediaType: "image", mediaUrl: "", imageUrl: "", title: "", story: "" });
    renderGallery();
    scheduleSave();
    requestAnimationFrame(() => $("#gallery-editor .gallery-item:last-child")?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  function normalizeCatalog(payload) {
    const source = Array.isArray(payload) ? payload : Array.isArray(payload?.tracks) ? payload.tracks : [];
    return source.map((track, index) => ({
      id: String(track.id || `track-${index + 1}`),
      title: String(track.title || track.name || "Untitled"),
      artist: String(track.artist || track.singer || ""),
      genre: String(track.genre || ""),
      coverUrl: String(track.coverUrl || track.cover || track.imageUrl || DEFAULT_MUSIC_COVER),
      url: String(track.audioUrl || track.url || track.src || track.audio || track.file || "")
    })).filter(track => track.url);
  }

  function renderCatalog(query = "") {
    const grid = $("#music-catalog-grid");
    const needle = query.trim().toLocaleLowerCase("id-ID");
    const tracks = catalogTracks.filter(track => `${track.title} ${track.artist} ${track.genre}`.toLocaleLowerCase("id-ID").includes(needle));
    grid.replaceChildren();
    if (!tracks.length) {
      const empty = document.createElement("p");
      empty.className = "catalog-empty";
      I18n.bind(empty, () => needle ? t("ui.no.matching.songs.in.the.catalog") : t("ui.the.catalog.is.empty.you.can"));
      grid.appendChild(empty);
      return;
    }
    tracks.forEach(track => {
      const selectedIndex = draft.music.tracks.findIndex(item => item.catalogId === track.id);
      const isSelected = selectedIndex >= 0;
      const card = document.createElement("article");
      card.className = `catalog-track${isSelected ? " is-selected" : ""}`;
      card.dataset.trackId = track.id;
      card.setAttribute("role", "option");
      card.setAttribute("aria-selected", String(isSelected));

      const cover = document.createElement("img");
      cover.className = "catalog-cover";
      cover.src = track.coverUrl;
      cover.alt = `Cover ${track.title}`;
      cover.loading = "lazy";
      cover.addEventListener("error", () => {
        if (!cover.src.endsWith(DEFAULT_MUSIC_COVER)) cover.src = DEFAULT_MUSIC_COVER;
      }, { once: true });

      const copy = document.createElement("div");
      copy.className = "catalog-track-copy";
      const title = document.createElement("strong");
      title.textContent = track.title;
      const artist = document.createElement("span");
      I18n.bind(artist, () => track.artist || t("common.unknownArtist"));
      copy.append(title, artist);

      const actions = document.createElement("div");
      actions.className = "catalog-track-actions";
      const preview = document.createElement("button");
      preview.type = "button";
      preview.className = "catalog-preview";
      preview.dataset.previewTrack = track.id;
      preview.append(
        Object.assign(document.createElement("span"), { className: "media-icon", ariaHidden: "true" }),
        Object.assign(document.createElement("span"), { className: "media-control-label" })
      );
      setPlaybackButton(preview, previewTrackId === track.id && !$("#studio-audio").paused, true);
      preview.addEventListener("click", () => previewCatalogTrack(track));
      const select = document.createElement("button");
      select.type = "button";
      select.className = "catalog-select";
      I18n.bind(select, () => isSelected ? t("ui.added") : t("ui.add.song"));
      select.disabled = !isSelected && draft.music.tracks.length >= Project.MAX_MUSIC_TRACKS;
      select.addEventListener("click", () => selectCatalogTrack(track));
      actions.append(preview, select);
      card.append(cover, copy, actions);
      grid.appendChild(card);
    });
  }

  async function loadCatalog() {
    try {
      const response = await fetch("/assets/data/music.json", { cache: "no-store" });
      if (!response.ok) throw I18n.failure("ui.the.catalog.is.unavailable");
      catalogTracks = normalizeCatalog(await response.json());
      I18n.bind($("#catalog-note"), () => catalogTracks.length ? t("studio.catalogCount", {count: catalogTracks.length}) : t("ui.the.catalog.is.empty.you.can"));
      renderCatalog();
    } catch (error) {
      I18n.bind($("#catalog-note"), () => I18n.error(error));
      renderCatalog();
    }
  }

  function selectMusicSource(source) {
    const nextSource = source === "upload" ? "upload" : "catalog";
    $$('[data-music-source]').forEach(button => button.classList.toggle("is-active", button.dataset.musicSource === nextSource));
    $$('[data-source-panel]').forEach(panel => { panel.hidden = panel.dataset.sourcePanel !== nextSource; });
  }

  function replaceMusicTracks(tracks) {
    draft = Project.normalizeProject({ ...draft, music: { tracks } }, projectId);
    activeMusicIndex = Math.min(activeMusicIndex, Math.max(0, draft.music.tracks.length - 1));
  }

  function renderPlaylist() {
    const playlist = $("#studio-playlist");
    const tracks = draft.music.tracks || [];
    $("#playlist-count").textContent = `${tracks.length}/${Project.MAX_MUSIC_TRACKS}`;
    playlist.replaceChildren();
    if (!tracks.length) {
      const empty = document.createElement("p");
      empty.className = "playlist-empty";
      I18n.bind(empty, () => t("ui.no.songs.yet.preview.the.catalog"));
      playlist.appendChild(empty);
      return;
    }
    tracks.forEach((track, index) => {
      const card = document.createElement("article");
      card.className = `playlist-track${index === activeMusicIndex ? " is-active" : ""}`;
      const cover = document.createElement("img");
      cover.src = track.coverUrl || DEFAULT_MUSIC_COVER;
      cover.alt = `Cover ${track.title || t("music.track", {count: index + 1})}`;
      cover.addEventListener("error", () => { cover.src = DEFAULT_MUSIC_COVER; }, { once: true });
      const copy = document.createElement("div");
      copy.className = "playlist-track-copy";
      const title = document.createElement("strong");
      I18n.bind(title, () => track.title || t("music.track", {count: index + 1}));
      const artist = document.createElement("span");
      I18n.bind(artist, () => track.artist || t("ui.artist.not.specified"));
      copy.append(title, artist);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "playlist-remove";
      I18n.bind(remove, () => t("ui.remove.from.playlist"));
      remove.addEventListener("click", event => {
        event.stopPropagation();
        const nextTracks = tracks.filter((_, trackIndex) => trackIndex !== index);
        if (index < activeMusicIndex) activeMusicIndex -= 1;
        replaceMusicTracks(nextTracks);
        renderPlaylist();
        renderCatalog($("#music-search").value);
        updateActiveMusicEditor();
        scheduleSave();
      });
      card.addEventListener("click", () => {
        readForm();
        activeMusicIndex = index;
        renderPlaylist();
        updateActiveMusicEditor();
      });
      card.append(cover, copy, remove);
      playlist.appendChild(card);
    });
  }

  function updateActiveMusicEditor() {
    const track = draft.music.tracks[activeMusicIndex] || null;
    $("#music-title").value = track?.title || "";
    $("#music-artist").value = track?.artist || "";
    $("#music-title").disabled = !track;
    $("#music-artist").disabled = !track;
    selectMusicSource(track?.sourceType || "catalog");
    previewTrackId = track?.catalogId || track?.id || "";
    showPlayerTrack(track || {});
  }

  function formatAudioTime(seconds) {
    if (!Number.isFinite(seconds)) return "0:00";
    const minutes = Math.floor(seconds / 60);
    return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  }

  function setPlaybackButton(button, playing, showLabel = false) {
    button.classList.toggle("is-playing", playing);
    button.setAttribute("aria-label", playing ? t("ui.pause.song.preview") : t("ui.play.song.preview"));
    if (showLabel) {
      const label = $(".media-control-label", button);
      if (label) I18n.bind(label, () => playing ? t("common.pause") : t("common.preview"));
    }
  }

  function showPlayerTrack(track) {
    const audio = $("#studio-audio");
    audio.pause();
    const audioUrl = track.audioUrl || track.url || "";
    if (audioUrl && audio.src !== new URL(audioUrl, location.href).href) {
      audio.src = audioUrl;
      audio.load();
    }
    if (!audioUrl) audio.removeAttribute("src");
    I18n.bind($("#studio-track-title"), () => track.title || t("ui.no.song.yet"));
    I18n.bind($("#studio-track-artist"), () => track.artist || t("ui.choose.a.song.to.preview"));
    const cover = $("#studio-track-cover");
    const placeholder = $("#studio-cover-placeholder");
    cover.onerror = () => {
      cover.onerror = () => {
        cover.hidden = true;
        placeholder.hidden = false;
      };
      cover.src = DEFAULT_MUSIC_COVER;
    };
    cover.src = track.coverUrl || DEFAULT_MUSIC_COVER;
    cover.hidden = false;
    placeholder.hidden = true;
    $("#studio-current-time").textContent = "0:00";
    $("#studio-duration").textContent = "0:00";
    $("#studio-seek").value = "0";
    setPlaybackButton($("#studio-audio-toggle"), false);
  }

  function updateMusicPreview() {
    const track = draft.music.tracks[activeMusicIndex] || {};
    previewTrackId = track.catalogId || track.id || "";
    showPlayerTrack(track);
  }

  async function previewCatalogTrack(track) {
    const audio = $("#studio-audio");
    const targetUrl = new URL(track.url, location.href).href;
    if (previewTrackId === track.id && audio.src === targetUrl && !audio.paused) {
      audio.pause();
      return;
    }
    previewTrackId = track.id;
    showPlayerTrack(track);
    try {
      await audio.play();
      setError("music", "");
    } catch (error) {
      setError("music", t("ui.preview.could.not.play.check.access"));
      console.error("Music preview failed", { trackId: track.id, message: I18n.error(error) });
    }
  }

  function syncCatalogPlaybackButtons() {
    const audio = $("#studio-audio");
    $$('[data-preview-track]').forEach(button => {
      setPlaybackButton(button, button.dataset.previewTrack === previewTrackId && !audio.paused, true);
    });
  }

  function selectCatalogTrack(track) {
    const audio = $("#studio-audio");
    const keepPlaying = previewTrackId === track.id && !audio.paused;
    const existingIndex = draft.music.tracks.findIndex(item => item.catalogId === track.id);
    if (existingIndex >= 0) {
      activeMusicIndex = existingIndex;
      renderPlaylist();
      updateActiveMusicEditor();
      return;
    }
    if (draft.music.tracks.length >= Project.MAX_MUSIC_TRACKS) {
      setError("music", t("ui.the.playlist.is.full.remove.a"));
      return;
    }
    const nextTrack = {
      id: Project.makeId("track"),
      sourceType: "catalog",
      catalogId: track.id,
      audioUrl: track.url,
      coverUrl: track.coverUrl,
      title: track.title,
      artist: track.artist
    };
    replaceMusicTracks([...draft.music.tracks, nextTrack]);
    activeMusicIndex = draft.music.tracks.length - 1;
    renderPlaylist();
    updateActiveMusicEditor();
    if (keepPlaying) {
      previewTrackId = track.id;
      $("#studio-audio").play().catch(() => {});
    }
    renderCatalog($("#music-search").value);
    setError("music", "");
    scheduleSave();
  }

  async function uploadMusic(file) {
    if (!file) return;
    if (draft.music.tracks.length >= Project.MAX_MUSIC_TRACKS) return setError("music", t("ui.the.playlist.can.contain.up.to"));
    if (file.type !== "audio/mpeg" && !file.name.toLowerCase().endsWith(".mp3")) return setError("music", t("ui.please.use.an.mp3.file"));
    if (file.size > 25 * 1024 * 1024) return setError("music", t("ui.mp3.files.must.be.25.mb"));
    I18n.bind($("#music-upload-status"), () => t("ui.uploading.mp3"));
    setSaveState("saving", t("ui.uploading.song"));
    try {
      const result = await api.upload(file, "audio");
      const uploadedTrack = {
        id: Project.makeId("track"),
        sourceType: "upload",
        catalogId: "",
        audioUrl: result.url,
        coverUrl: DEFAULT_MUSIC_COVER,
        title: file.name.replace(/\.mp3$/i, ""),
        artist: ""
      };
      replaceMusicTracks([...draft.music.tracks, uploadedTrack]);
      activeMusicIndex = draft.music.tracks.length - 1;
      I18n.bind($("#music-upload-status"), () => t("studio.fileReady", {name: file.name}));
      renderPlaylist();
      renderCatalog($("#music-search").value);
      updateActiveMusicEditor();
      scheduleSave();
    } catch (error) {
      I18n.bind($("#music-upload-status"), () => I18n.error(error));
      setSaveState("error", t("ui.song.not.uploaded"));
    }
  }

  async function loadWishes() {
    const inbox = $("#wish-inbox");
    const clearBtn = $("#clear-all-wishes");
    inbox.setAttribute("aria-busy", "true");
    try {
      const payload = await api.getWishes();
      const wishes = Array.isArray(payload.wishes) ? payload.wishes : [];
      if (clearBtn) clearBtn.disabled = !wishes.length;
      inbox.replaceChildren();
      if (!wishes.length) {
        inbox.innerHTML = `<div class="empty-inbox"><strong data-i18n="ui.no.wishes.yet">${t("ui.no.wishes.yet")}</strong><p data-i18n="ui.the.first.wish.will.appear.here">${t("ui.the.first.wish.will.appear.here")}</p></div>`;
        return;
      }
      wishes.forEach(entry => {
        const note = document.createElement("article");
        note.className = "wish-note";
        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "wish-delete-button";
        deleteBtn.setAttribute("aria-label", t("ui.delete.wish.note"));
        deleteBtn.setAttribute("title", t("ui.delete.wish.note"));
        deleteBtn.setAttribute("data-i18n-title", "ui.delete.wish.note");
        deleteBtn.setAttribute("data-i18n-aria-label", "ui.delete.wish.note");
        deleteBtn.textContent = "×";
        deleteBtn.addEventListener("click", event => {
          event.stopPropagation();
          requestDeleteWish(entry.id, entry.wish, note);
        });
        const quote = document.createElement("blockquote");
        quote.textContent = entry.wish;
        const footer = document.createElement("footer");
        const name = document.createElement("span");
        name.textContent = entry.recipient || draft.identity.recipient;
        const time = document.createElement("time");
        time.dateTime = entry.createdAt || "";
        I18n.bind(time, () => entry.createdAt ? new Intl.DateTimeFormat(I18n.locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(entry.createdAt)) : t("ui.just.now"));
        footer.append(name, time);
        note.append(deleteBtn, quote, footer);
        inbox.appendChild(note);
      });
    } catch (error) {
      if (clearBtn) clearBtn.disabled = true;
      inbox.innerHTML = `<div class="empty-inbox"><strong>${t("ui.the.inbox.could.not.be.loaded")}</strong><p>${escapeHtml(I18n.error(error))}</p></div>`;
    } finally {
      inbox.removeAttribute("aria-busy");
    }
  }

  function requestDeleteWish(wishId, wishText, noteElement) {
    if (!wishId) return;
    pendingDeleteWishId = wishId;
    pendingDeleteWishNode = noteElement || null;
    const previewText = String(wishText || "").trim();
    I18n.bind($("#delete-wish-preview"), () => previewText ? `"${previewText.slice(0, 60)}${previewText.length > 60 ? "..." : ""}"` : t("ui.wish.message"));
    const dialog = $("#delete-wish-dialog");
    if (typeof dialog.showModal === "function") dialog.showModal();
  }

  function closeDeleteWishDialog() {
    pendingDeleteWishId = "";
    pendingDeleteWishNode = null;
    const dialog = $("#delete-wish-dialog");
    if (dialog.open) dialog.close();
  }

  async function confirmDeleteWish() {
    const wishId = pendingDeleteWishId;
    const node = pendingDeleteWishNode;
    if (!wishId) return closeDeleteWishDialog();
    const confirmButton = $("#confirm-delete-wish");
    confirmButton.disabled = true;
    I18n.bind(confirmButton, () => t("ui.deleting"));
    try {
      await api.deleteWish(wishId);
      closeDeleteWishDialog();
      if (node) {
        node.classList.add("is-removing");
        window.setTimeout(() => {
          node.remove();
          const inbox = $("#wish-inbox");
          if (inbox && !inbox.querySelector(".wish-note")) {
            inbox.innerHTML = `<div class="empty-inbox"><strong data-i18n="ui.no.wishes.yet">${t("ui.no.wishes.yet")}</strong><p data-i18n="ui.the.first.wish.will.appear.here">${t("ui.the.first.wish.will.appear.here")}</p></div>`;
            const clearBtn = $("#clear-all-wishes");
            if (clearBtn) clearBtn.disabled = true;
          }
        }, 250);
      } else {
        loadWishes();
      }
    } catch (error) {
      alert(t("studio.deleteError", {message: I18n.error(error)}));
      closeDeleteWishDialog();
    } finally {
      confirmButton.disabled = false;
      I18n.bind(confirmButton, () => t("ui.yes.delete.wish"));
    }
  }

  function openClearWishesDialog() {
    const dialog = $("#clear-wishes-dialog");
    if (typeof dialog.showModal === "function") dialog.showModal();
  }

  function closeClearWishesDialog() {
    const dialog = $("#clear-wishes-dialog");
    if (dialog.open) dialog.close();
  }

  async function confirmClearAllWishes() {
    const confirmButton = $("#confirm-clear-wishes");
    confirmButton.disabled = true;
    I18n.bind(confirmButton, () => t("ui.clearing"));
    try {
      await api.clearAllWishes();
      closeClearWishesDialog();
      await loadWishes();
    } catch (error) {
      alert(t("studio.clearError", {message: I18n.error(error)}));
      closeClearWishesDialog();
    } finally {
      confirmButton.disabled = false;
      I18n.bind(confirmButton, () => t("ui.yes.delete.all"));
    }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
  }

  function schedulePreview() {
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(sendPreview, 180);
  }

  function sendPreview() {
    readForm();
    const frame = $("#gift-preview");
    if (!frame.src) frame.src = previewGiftUrl();
    frame.contentWindow?.postMessage({ type: "SNOOPY_PREVIEW_PROJECT", project: draft }, location.origin);
  }

  function previewGiftUrl(cacheBust = "") {
    if (isLocalHost) {
      const params = new URLSearchParams({ project: projectId, preview: "1" });
      if (cacheBust) params.set("t", cacheBust);
      return `/gift/index.html?${params}`;
    }
    const suffix = cacheBust ? `&t=${encodeURIComponent(cacheBust)}` : "";
    return `/gift/${encodeURIComponent(projectId)}?preview=1${suffix}`;
  }

  function giftUrl() {
    return isLocalHost
      ? `${location.origin}/gift/index.html?project=${encodeURIComponent(projectId)}`
      : `${location.origin}/gift/${encodeURIComponent(projectId)}`;
  }

  function roundedRectPath(context, x, y, width, height, radius) {
    const safeRadius = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + safeRadius, y);
    context.arcTo(x + width, y, x + width, y + height, safeRadius);
    context.arcTo(x + width, y + height, x, y + height, safeRadius);
    context.arcTo(x, y + height, x, y, safeRadius);
    context.arcTo(x, y, x + width, y, safeRadius);
    context.closePath();
  }

  function drawStandardQr(model, palette) {
    const moduleCount = model.getModuleCount();
    const quietModules = 4;
    const moduleSize = Math.max(8, Math.floor(560 / (moduleCount + quietModules * 2)));
    const size = (moduleCount + quietModules * 2) * moduleSize;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    context.imageSmoothingEnabled = false;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    context.fillStyle = palette.ink;
    for (let row = 0; row < moduleCount; row += 1) {
      for (let column = 0; column < moduleCount; column += 1) {
        if (!model.isDark(row, column)) continue;
        const x = (column + quietModules) * moduleSize;
        const y = (row + quietModules) * moduleSize;
        context.fillRect(x, y, moduleSize, moduleSize);
      }
    }
    return canvas;
  }

  function fitCanvasText(context, text, maxWidth) {
    const value = String(text || "").trim();
    if (context.measureText(value).width <= maxWidth) return value;
    let shortened = value;
    while (shortened.length > 1 && context.measureText(`${shortened}…`).width > maxWidth) shortened = shortened.slice(0, -1);
    return `${shortened.trim()}…`;
  }

  function loadQrImage(source) {
    if (qrIllustrationCache.has(source)) return qrIllustrationCache.get(source);
    const promise = new Promise(resolve => {
      const image = new Image();
      image.decoding = "async";
      image.onload = async () => {
        try { if (image.decode) await image.decode(); } catch (_) { /* Image is already usable after onload. */ }
        resolve(image);
      };
      image.onerror = () => resolve(null);
      image.src = source;
    });
    qrIllustrationCache.set(source, promise);
    return promise;
  }

  function loadQrIllustration(themeId) {
    if (isMonthsary && themeId === "snoopy") return loadQrImage("/assets/photos/snoopy-barcode-1.png");
    if (themeId === "dubu-duu") return loadQrImage("/assets/photos/dubu-1.jpg");
    if (themeId === "nailong") {
      return loadQrImage("/assets/photos/nailong.jpg")
        .then(img => img || loadQrImage("/assets/photos/nailong-qr.jpg"))
        .then(img => img || loadQrImage("/assets/themes/nailong/nailong3.gif"));
    }
    return loadQrImage("/assets/photos/snoopy-birthday-qr.jpg");
  }

  function loadQrDecorations(themeId) {
    if (themeId === "dubu-duu") {
      return Promise.all(["/assets/photos/dubu-2.png", "/assets/photos/dubu-3.png"].map(loadQrImage));
    }
    if (themeId === "nailong") {
      return Promise.all([
        loadQrImage("/assets/photos/nailong-sticker-1.png").then(img => img || loadQrImage("/assets/themes/nailong/nailong.gif")),
        loadQrImage("/assets/photos/nailong-sticker-2.png").then(img => img || loadQrImage("/assets/themes/nailong/nailong2.gif"))
      ]);
    }
    return Promise.all(["/assets/photos/snoopy-barcode-1.png", "/assets/photos/snoopy-barcode-2.png"].map(loadQrImage));
  }

  function drawCoverImage(context, image, x, y, width, height) {
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const drawWidth = image.naturalWidth * scale;
    const drawHeight = image.naturalHeight * scale;
    const offsetY = image.naturalHeight > image.naturalWidth * 1.5 ? -14 : 0;
    context.save();
    roundedRectPath(context, x, y, width, height, 30);
    context.clip();
    context.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2 + offsetY, drawWidth, drawHeight);
    context.restore();
  }

  function drawStickerImage(context, image, x, y, width, height, rotation = 0, crop = null) {
    if (!image) return;
    const source = crop || { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight };
    const scale = Math.min(width / source.width, height / source.height);
    const drawWidth = source.width * scale;
    const drawHeight = source.height * scale;
    context.save();
    context.translate(x + width / 2, y + height / 2);
    context.rotate(rotation);
    context.shadowColor = "rgba(51, 43, 39, .18)";
    context.shadowBlur = 12;
    context.shadowOffsetY = 8;
    context.drawImage(image, source.x, source.y, source.width, source.height, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
    context.restore();
  }

  function drawIllustrationPlaceholder(context, x, y, size, palette) {
    context.fillStyle = palette.paper;
    roundedRectPath(context, x, y, size, size, 30);
    context.fill();
    context.strokeStyle = palette.ink;
    context.lineWidth = 8;
    roundedRectPath(context, x + 75, y + 105, size - 150, size - 170, 14);
    context.stroke();
    context.fillStyle = palette.accent;
    context.fillRect(x + 75, y + 145, size - 150, 18);
    context.beginPath();
    context.arc(x + size / 2, y + 105, 34, Math.PI, 0);
    context.stroke();
  }

  function drawQrGiftCard(qrCanvas, palette, project, illustration, decorations = []) {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    canvas.className = "qr-gift-card-canvas";
    const context = canvas.getContext("2d");
    const theme = Project.getTheme(project.themeId);
    const recipient = project.identity?.recipient || t("ui.you");
    const sender = project.identity?.sender || t("ui.someone.special");
    const cocoa = theme.palette?.ink || "#332b27";

    context.fillStyle = palette.paper;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.globalAlpha = .13;
    context.strokeStyle = palette.accent;
    context.lineWidth = 2;
    for (let y = 34; y < 1350; y += 42) {
      for (let x = 30; x < 1080; x += 42) {
        context.beginPath();
        context.arc(x + ((y / 42) % 2) * 10, y, 4, 0, Math.PI * 2);
        context.stroke();
      }
    }
    context.globalAlpha = 1;

    context.fillStyle = palette.accent;
    roundedRectPath(context, 54, 64, 972, 1220, 46);
    context.fill();
    context.fillStyle = "#fffdf8";
    roundedRectPath(context, 38, 48, 972, 1220, 46);
    context.fill();
    context.strokeStyle = cocoa;
    context.lineWidth = 7;
    context.stroke();

    context.save();
    context.translate(540, 65);
    context.rotate(-.035);
    context.fillStyle = `${palette.accent}cc`;
    context.fillRect(-108, -26, 216, 60);
    context.restore();

    context.fillStyle = palette.ink;
    roundedRectPath(context, 328, 108, 424, 58, 29);
    context.fill();
    context.fillStyle = "#ffffff";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = '700 22px "Fredoka", sans-serif';
    context.letterSpacing = "2px";
    context.fillText(t("ui.a.little.birthday.surprise"), 540, 138);

    context.fillStyle = "#ffffff";
    context.strokeStyle = cocoa;
    context.lineWidth = 6;
    roundedRectPath(context, 92, 210, 280, 280, 34);
    context.fill();
    context.stroke();
    if (illustration) drawCoverImage(context, illustration, 104, 222, 256, 256);
    else drawIllustrationPlaceholder(context, 104, 222, 256, palette);

    context.textAlign = "left";
    context.fillStyle = cocoa;
    context.font = '700 31px "Fredoka", sans-serif';
    context.fillText(t("ui.birthday.gift.for"), 418, 270);
    context.fillStyle = palette.ink;
    context.font = '700 64px "Fredoka", sans-serif';
    context.fillText(fitCanvasText(context, recipient, 535), 418, 340);
    context.fillStyle = cocoa;
    context.font = '600 31px "Caveat", cursive';
    context.fillText(t("ui.scan.to.open.a.little.surprise"), 418, 405);
    context.fillText(t("ui.made.especially.for.you"), 418, 447);

    context.fillStyle = "#ffffff";
    context.strokeStyle = cocoa;
    context.lineWidth = 6;
    roundedRectPath(context, 240, 548, 600, 600, 36);
    context.fill();
    context.stroke();
    const qrSize = 540;
    context.imageSmoothingEnabled = false;
    context.drawImage(qrCanvas, 270, 578, qrSize, qrSize);
    context.imageSmoothingEnabled = true;

    const confetti = [
      [102, 570, 16, 42, -.3], [920, 520, 18, 48, .28], [112, 1110, 18, 44, .2],
      [932, 1060, 18, 46, -.22], [126, 690, 12, 30, .4], [914, 745, 14, 34, -.35]
    ];
    confetti.forEach(([x, y, width, height, angle], index) => {
      context.save();
      context.translate(x, y);
      context.rotate(angle);
      context.fillStyle = index % 2 ? palette.accent : palette.ink;
      context.fillRect(-width / 2, -height / 2, width, height);
      context.restore();
    });

    if (project.themeId === "snoopy") {
      drawStickerImage(context, decorations[0], 4, 872, 224, 300, -.055);
      drawStickerImage(context, decorations[1], 804, 372, 245, 280, .055, { x: 90, y: 45, width: 360, height: 390 });
    } else if (project.themeId === "dubu-duu") {
      drawStickerImage(context, decorations[0], 840, 392, 205, 235, .045, { x: 205, y: 130, width: 290, height: 355 });
      drawStickerImage(context, decorations[1], 10, 920, 220, 145, -.04, { x: 12, y: 270, width: 445, height: 230 });
    } else if (project.themeId === "nailong") {
      drawStickerImage(context, decorations[0], 820, 400, 220, 250, .06);
      drawStickerImage(context, decorations[1], 8, 900, 215, 200, -.05);
    }

    context.textAlign = "center";
    context.fillStyle = cocoa;
    context.font = '600 31px "Caveat", cursive';
    context.fillText(fitCanvasText(context, t("qr.sender", {sender}), 780), 540, 1224);
    context.strokeStyle = palette.ink;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(210, 1223);
    context.lineTo(330, 1223);
    context.moveTo(750, 1223);
    context.lineTo(870, 1223);
    context.stroke();
    return canvas;
  }

  async function buildQrGiftCard(url, version) {
    const target = $("#qr-code");
    qrInstance = null;
    if (!window.QRCode) {
      throw I18n.failure("ui.the.qr.generator.has.not.loaded");
    }
    const probe = document.createElement("div");
    probe.hidden = true;
    qrInstance = new window.QRCode(probe, {
      text: url,
      width: 360,
      height: 360,
      colorDark: QR_PALETTES[qrPaletteKey].ink,
      colorLight: QR_PALETTES[qrPaletteKey].paper,
      correctLevel: window.QRCode.CorrectLevel.H
    });
    const model = qrInstance._oQRCode;
    if (!model?.getModuleCount || !model?.isDark) throw I18n.failure("ui.the.qr.code.could.not.be");
    if (document.fonts?.ready) await document.fonts.ready;
    const palette = QR_PALETTES[qrPaletteKey];
    const [illustration, decorations] = await Promise.all([
      loadQrIllustration(draft.themeId),
      loadQrDecorations(draft.themeId)
    ]);
    const qrCanvas = drawStandardQr(model, palette);
    const canvas = drawQrGiftCard(qrCanvas, palette, draft, illustration, decorations);
    if (version === qrRenderVersion) target.replaceChildren(canvas);
    return canvas;
  }

  function renderQr(url) {
    const target = $("#qr-code");
    const version = ++qrRenderVersion;
    const message = document.createElement("p");
    message.className = "qr-render-message";
    I18n.bind(message, () => t("ui.preparing.qr.card.preview"));
    target.replaceChildren(message);
    qrRenderPromise = buildQrGiftCard(url, version).catch(error => {
      if (version === qrRenderVersion) {
        I18n.bind(message, () => I18n.error(error) || t("ui.the.qr.card.could.not.be"));
        target.replaceChildren(message);
      }
      return null;
    });
    return qrRenderPromise;
  }

  function updatePublishedResult(explicitUrl) {
    const published = draft.status === "published";
    const pending = published && hasUnpublishedChanges;
    const button = $("#publish-button");
    I18n.bind($("#publish-status"), () => pending ? t("status.pending") : published ? t("status.published") : t("status.draft"));
    $("#published-result").hidden = !published;
    button.classList.toggle("is-publishing", isPublishing);
    button.classList.toggle("is-live", published && !pending && !isPublishing);
    I18n.bind(button, () => isPublishing
      ? t("ui.publishing")
      : pending ? t("ui.publish.changes") : published ? t("ui.gift.is.live") : t("ui.publish.gift"));
    button.disabled = isPublishing || (published && !pending);
    if (!published) return;
    updateQrPalettePicker();
    const url = explicitUrl || giftUrl();
    $("#gift-url").value = url;
    $("#open-public-gift").href = url;
    const syncNote = $("#publish-sync-note");
    syncNote.dataset.state = pending ? "pending" : "live";
    I18n.bind(syncNote, () => pending
      ? t("ui.your.latest.preview.is.not.live")
      : t("ui.the.gift.link.shows.the.latest"));
    $("#copy-gift-url").disabled = pending;
    $("#download-qr").disabled = pending;
    $("#open-public-gift").classList.toggle("is-disabled", pending);
    $("#open-public-gift").setAttribute("aria-disabled", String(pending));

    const unboxWaBtn = $("#btn-unbox-whatsapp");
    if (unboxWaBtn) {
      const waMsg = encodeURIComponent(t("studio.whatsapp", {id: projectId, url}));
      unboxWaBtn.href = `https://wa.me/6281936109076?text=${waMsg}`;
      unboxWaBtn.classList.toggle("is-disabled", pending);
      unboxWaBtn.setAttribute("aria-disabled", String(pending));
    }

    if (!pending) renderQr(url);
  }

  function updateQrPalettePicker() {
    const isNailong = draft.themeId === "nailong";
    const yellowButton = $("#qr-palette-yellow");
    if (yellowButton) {
      yellowButton.hidden = !isNailong;
      if (isNailong && (qrPaletteKey === "berry" || !QR_PALETTES[qrPaletteKey])) {
        qrPaletteKey = "yellow";
      } else if (!isNailong && qrPaletteKey === "yellow") {
        qrPaletteKey = "berry";
      }
      $$('[data-qr-palette]').forEach(option => option.classList.toggle("is-active", option.dataset.qrPalette === qrPaletteKey));
    }
  }

  function updateBackendThemeWarning() {
    const selectedTheme = $('input[name="themeId"]:checked')?.value || draft.themeId;
    $("#backend-theme-warning").hidden = workerSupportsThemes || selectedTheme === Project.DEFAULT_THEME_ID;
  }

  async function publishProject() {
    clearErrors();
    readForm();
    if (!workerSupportsThemes && draft.themeId !== Project.DEFAULT_THEME_ID) {
      updateBackendThemeWarning();
      const box = $("#publish-errors");
      I18n.bind(box, () => t("ui.this.theme.cannot.be.published.until"));
      box.hidden = false;
      return;
    }
    const validation = Project.validateProject(draft, { forPublish: true });
    if (!validation.valid) {
      const box = $("#publish-errors");
      const list = document.createElement("ul");
      Object.values(validation.errors).forEach(message => {
        const item = document.createElement("li");
        item.textContent = message;
        list.appendChild(item);
      });
      box.appendChild(list);
      box.hidden = false;
      return;
    }
    isPublishing = true;
    updatePublishedResult();
    try {
      await saveDraft("draft");
      const payload = await saveDraft("published");
      draft.status = "published";
      updatePublishedResult(payload.giftUrl);
    } catch (error) {
      const box = $("#publish-errors");
      I18n.bind(box, () => I18n.error(error));
      box.hidden = false;
    } finally {
      isPublishing = false;
      updatePublishedResult();
    }
  }

  async function downloadQr() {
    const status = $("#download-status");
    I18n.bind(status, () => t("ui.preparing.qr.card"));
    let canvas = await qrRenderPromise;
    if (!canvas) canvas = $("#qr-code canvas");
    if (!canvas) {
      I18n.bind(status, () => t("ui.the.qr.card.is.not.ready"));
      return;
    }

    const sourceBlob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    const blob = sourceBlob ? await addPngDpiMetadata(sourceBlob, 300) : null;
    if (!blob) {
      I18n.bind(status, () => t("ui.the.qr.card.could.not.be.2"));
      return;
    }

    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = isMonthsary ? `monthsary-card-${projectId}.png` : `birthday-card-${projectId}.png`;
    link.href = downloadUrl;
    link.rel = "noopener";
    document.body.append(link);
    link.click();
    link.remove();
    I18n.bind(status, () => t("qr.ready", {id: projectId}));
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1_000);
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  async function addPngDpiMetadata(blob, dpi) {
    const source = new Uint8Array(await blob.arrayBuffer());
    const pixelsPerMeter = Math.round(dpi / .0254);
    const chunk = new Uint8Array(21);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, 9);
    chunk.set([112, 72, 89, 115], 4);
    view.setUint32(8, pixelsPerMeter);
    view.setUint32(12, pixelsPerMeter);
    chunk[16] = 1;
    view.setUint32(17, crc32(chunk.subarray(4, 17)));
    const ihdrEnd = 33;
    const output = new Uint8Array(source.length + chunk.length);
    output.set(source.subarray(0, ihdrEnd), 0);
    output.set(chunk, ihdrEnd);
    output.set(source.subarray(ihdrEnd), ihdrEnd + chunk.length);
    return new Blob([output], { type: "image/png" });
  }

  function bindEvents() {
    const languageInfo = $("#language-info");
    document.addEventListener("pointerdown", event => {
      if (!languageInfo.contains(event.target)) languageInfo.open = false;
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && languageInfo.open) {
        languageInfo.open = false;
        $("summary", languageInfo).focus();
      }
    });
    $("#studio-language").addEventListener("change", () => {
      // No form rebuild: retain focus, step, cropper, uploads, and typed messages.
      readForm();
      draft.identity.subtitle = $("#subtitle").value;
      draft.galleryRoom.subtitle = $("#gallery-room-subtitle").value;
      Project.changeLanguage(draft, $("#studio-language").value);
      $("#subtitle").value = draft.identity.subtitle;
      $("#gallery-room-subtitle").value = draft.galleryRoom.subtitle;
      I18n.setLanguage(draft.settings.language);
      clearErrors();
      syncCatalogPlaybackButtons();
      if (currentStep === 6) loadWishes();
      scheduleSave(true);
      schedulePreview();
    });
    $("#studio-form").addEventListener("input", event => {
      if (event.target.type === "file") return;
      if (event.target === $("#music-search")) return;
      if (event.target === $("#warm-message")) $("#warm-count").textContent = String(event.target.value.length);
      if (event.target === $("#letter-body")) $("#letter-count").textContent = String(event.target.value.length);
      if (event.target === $("#music-title") || event.target === $("#music-artist")) {
        readForm();
        renderPlaylist();
      }
      scheduleSave();
    });
    $("#studio-form").addEventListener("change", event => {
      if (event.target.type !== "file") scheduleSave(true);
      if (event.target.name === "themeId") {
        updateBackendThemeWarning();
        readForm();
        updateQrPalettePicker();
        if (draft.status === "published") renderQr($("#gift-url").value || giftUrl());
      }
    });
    $("#next-step").addEventListener("click", () => goToStep(currentStep + 1));
    $("#previous-step").addEventListener("click", () => goToStep(currentStep - 1, { skipValidation: true }));
    $$("#step-list button").forEach(button => button.addEventListener("click", () => goToStep(Number(button.closest("li").dataset.stepTarget), { skipValidation: true })));
    $("#add-photo").addEventListener("click", addGalleryItem);
    $("#add-photo-floating").addEventListener("click", addGalleryItem);
    $("#close-delete-media").addEventListener("click", closeDeleteMediaDialog);
    $("#cancel-delete-media").addEventListener("click", closeDeleteMediaDialog);
    $("#confirm-delete-media").addEventListener("click", confirmDeleteGalleryItem);
    $("#delete-media-dialog").addEventListener("click", event => {
      if (event.target === event.currentTarget) closeDeleteMediaDialog();
    });
    $("#delete-media-dialog").addEventListener("close", () => { pendingDeleteMediaId = ""; });
    $("#close-delete-wish").addEventListener("click", closeDeleteWishDialog);
    $("#cancel-delete-wish").addEventListener("click", closeDeleteWishDialog);
    $("#confirm-delete-wish").addEventListener("click", confirmDeleteWish);
    $("#delete-wish-dialog").addEventListener("click", event => {
      if (event.target === event.currentTarget) closeDeleteWishDialog();
    });
    $("#delete-wish-dialog").addEventListener("close", () => { pendingDeleteWishId = ""; pendingDeleteWishNode = null; });
    $("#clear-all-wishes").addEventListener("click", openClearWishesDialog);
    $("#close-clear-wishes").addEventListener("click", closeClearWishesDialog);
    $("#cancel-clear-wishes").addEventListener("click", closeClearWishesDialog);
    $("#confirm-clear-wishes").addEventListener("click", confirmClearAllWishes);
    $("#clear-wishes-dialog").addEventListener("click", event => {
      if (event.target === event.currentTarget) closeClearWishesDialog();
    });
    $("#close-photo-crop").addEventListener("click", closePhotoCropper);
    $("#cancel-photo-crop").addEventListener("click", closePhotoCropper);
    $("#confirm-photo-crop").addEventListener("click", confirmPhotoCrop);
    $("#photo-crop-dialog").addEventListener("cancel", event => {
      event.preventDefault();
      closePhotoCropper();
    });
    $("#photo-crop-dialog").addEventListener("click", event => {
      if (event.target === event.currentTarget) closePhotoCropper();
    });
    $$('[data-crop-action]').forEach(button => button.addEventListener("click", () => {
      if (!photoCropper) return;
      if (button.dataset.cropAction === "reset") return resetPhotoCropper();
      const degrees = button.dataset.cropAction === "rotate-left" ? -90 : 90;
      photoCropper.getCropperImage()?.$rotate(`${degrees}deg`);
      cropRotation = (cropRotation + degrees) % 360;
    }));
    $("#cropper-zoom").addEventListener("input", event => {
      if (!photoCropper) return;
      const nextZoomValue = Number(event.target.value);
      photoCropper.getCropperImage()?.$zoom((nextZoomValue - cropZoomValue) / 100);
      cropZoomValue = nextZoomValue;
    });
    $$('[data-warm-preset]').forEach(button => button.addEventListener("click", () => {
      $("#warm-message").value = WARM_PRESETS[button.dataset.warmPreset]?.() || "";
      $("#warm-count").textContent = String($("#warm-message").value.length);
      setError("warmWish", "");
      scheduleSave(true);
    }));
    $$('[data-letter-preset]').forEach(button => button.addEventListener("click", () => {
      const createPreset = LETTER_PRESETS[button.dataset.letterPreset];
      if (!createPreset) return;
      const preset = createPreset({
        recipient: $("#recipient").value.trim(),
        sender: $("#sender").value.trim()
      });
      $("#letter-greeting").value = preset.greeting;
      $("#letter-body").value = preset.paragraphs.join("\n\n");
      $("#letter-signoff").value = preset.signoff;
      $("#letter-count").textContent = String($("#letter-body").value.length);
      setError("greeting", "");
      setError("letter", "");
      setError("signoff", "");
      scheduleSave(true);
    }));
    $$('[data-music-source]').forEach(button => button.addEventListener("click", () => selectMusicSource(button.dataset.musicSource)));
    $("#music-search").addEventListener("input", event => renderCatalog(event.target.value));
    $("#music-file").addEventListener("change", event => uploadMusic(event.target.files[0]));
    $("#studio-audio-toggle").addEventListener("click", async () => {
      const audio = $("#studio-audio");
      if (!audio.src) return setError("music", t("ui.choose.or.preview.a.song.first"));
      try { audio.paused ? await audio.play() : audio.pause(); } catch (_) { setError("music", t("ui.the.song.preview.could.not.play")); }
    });
    $("#studio-audio").addEventListener("play", () => {
      setPlaybackButton($("#studio-audio-toggle"), true);
      syncCatalogPlaybackButtons();
    });
    $("#studio-audio").addEventListener("pause", () => {
      setPlaybackButton($("#studio-audio-toggle"), false);
      syncCatalogPlaybackButtons();
    });
    $("#studio-audio").addEventListener("loadedmetadata", event => {
      $("#studio-duration").textContent = formatAudioTime(event.target.duration);
    });
    $("#studio-audio").addEventListener("timeupdate", event => {
      const audio = event.target;
      $("#studio-current-time").textContent = formatAudioTime(audio.currentTime);
      $("#studio-seek").value = audio.duration ? String((audio.currentTime / audio.duration) * 100) : "0";
    });
    $("#studio-audio").addEventListener("error", () => {
      setError("music", t("ui.the.audio.file.is.unavailable.from"));
    });
    $("#studio-seek").addEventListener("input", event => {
      const audio = $("#studio-audio");
      if (audio.duration) audio.currentTime = (Number(event.target.value) / 100) * audio.duration;
    });
    $("#refresh-wishes").addEventListener("click", loadWishes);
    $("#refresh-preview").addEventListener("click", () => { $("#gift-preview").src = previewGiftUrl(String(Date.now())); });
    $("#gift-preview").addEventListener("load", () => window.setTimeout(sendPreview, 60));
    window.addEventListener("message", event => {
      if (event.origin === location.origin && event.data?.type === "SNOOPY_PREVIEW_READY") sendPreview();
    });
    $("#publish-button").addEventListener("click", publishProject);
    $("#copy-gift-url").addEventListener("click", async () => {
      if (hasUnpublishedChanges) return;
      await navigator.clipboard.writeText($("#gift-url").value);
      I18n.bind($("#copy-gift-url"), () => t("common.copied"));
      window.setTimeout(() => { I18n.bind($("#copy-gift-url"), () => t("common.copy")); }, 1200);
    });
    $$('[data-qr-palette]').forEach(button => button.addEventListener("click", () => {
      qrPaletteKey = button.dataset.qrPalette;
      $$('[data-qr-palette]').forEach(option => option.classList.toggle("is-active", option === button));
      if (draft.status === "published") renderQr($("#gift-url").value || giftUrl());
    }));
    $("#download-qr").addEventListener("click", downloadQr);
    $("#studio-retry").addEventListener("click", () => location.reload());
  }

  async function initialize() {
    if (!projectId || !Project.PROJECT_ID_PATTERN.test(projectId)) {
      showState("Magic link tidak valid", "Project ID tidak ditemukan pada alamat studio ini.", { sticker: "LINK ERROR" });
      return;
    }
    if (!token) {
      showState("Magic link tidak lengkap", "Buka kembali link studio asli yang memiliki token setelah tanda pagar.", { sticker: "TOKEN MISSING" });
      return;
    }
    api = new window.GiftApi(projectId, token);
    showState("Membuka meja kerja...", "Sebentar, kami sedang menyiapkan draft kadomu.");
    try {
      const [payload, health] = await Promise.all([api.getStudio(), api.getHealth().catch(() => null)]);
      workerSupportsThemes = Number(health?.schemaVersion || 0) >= Project.SCHEMA_VERSION
        && Array.isArray(health?.themeIds)
        && health.themeIds.includes("dubu-duu")
        && health.themeIds.includes("nailong");
      draft = Project.normalizeProject(payload.project || payload, projectId);
      hasUnpublishedChanges = Boolean(payload.hasUnpublishedChanges);
      fillForm(draft);
      await loadCatalog();
      bindEvents();
      showStudio();
      updateBackendThemeWarning();
      goToStep(1, { skipValidation: true });
    } catch (error) {
      const unauthorized = error.status === 401 || error.status === 403;
      showState(
        unauthorized ? "Magic link sudah tidak valid" : "Studio belum dapat dibuka",
        unauthorized ? "Pastikan kamu membuka magic link yang diberikan setelah pembelian." : I18n.error(error),
        { sticker: unauthorized ? "ACCESS DENIED" : "LOAD ERROR", retry: !unauthorized }
      );
    }
  }

  initialize();
})();
