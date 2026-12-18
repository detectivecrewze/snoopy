(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.GiftCustomization = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // One commissioned gift only. Never select this treatment by name, theme, or query flag.
  const PROJECT_ID = "gift-0cf3b47df8f7100d";
  const STATIC_ROUTE = "gift-ashaa-monthsary";
  const isMonthsary = projectId => projectId === PROJECT_ID;
  const copy = {
    en: {
      "gift.title": "Happy 9 Monthsary, {name}!",
      "gift.tiny": "nine months of us",
      "gift.happy": "Happy 9 Monthsary,",
      "gift.surprises": "Our monthsary surprises",
      "gift.calendarOpenAria": "Open {name}'s monthsary calendar",
      "gift.calendarCard": "Our Special Date",
      "gift.calendarCardHint": "nine months, countless memories",
      "gift.calendarNote": "Another little milestone in our story.",
      "gift.calendarGridAria": "Monthsary month calendar",
      "gift.calendarBirthdayAria": "Our monthsary date: {date}",
      "gift.birthday": "Happy 9 Monthsary!",
      "gift.chapter": "Here’s to more little moments, more memories, and more of us.",
      "ui.who.is.celebrating": "Who are we celebrating?",
      "ui.your.birthday.wishes": "Your monthsary wishes",
      "ui.birthday.date": "Monthsary date",
      "ui.birthday.wish.presets": "Monthsary wish presets",
      "ui.write.your.birthday.wishes": "Write your monthsary wishes...",
      "ui.to.you.on.your.birthday": "To my favorite person,",
      "ui.please.enter.the.birthday.date": "Please enter the monthsary date.",
      "ui.please.write.a.birthday.wish": "Please write a monthsary wish.",
      "ui.a.little.birthday.surprise": "HAPPY 9 MONTHSARY",
      "ui.birthday.gift.for": "NINE MONTHS WITH",
      "qr.preview": "Monthsary gift QR card preview",
      "ui.for.myself": "For us,",
      "theme.snoopy.welcome": "Snoopy shares a little love for our monthsary",
      "theme.snoopy.finale": "Snoopy celebrates our time together",
      "theme.dubu-duu.welcome": "Dubu and Dudu celebrate our time together",
      "theme.dubu-duu.finale": "Dubu and Dudu celebrate our time together",
      "theme.nailong.welcome": "Nailong welcomes you with love",
      "theme.nailong.finale": "Nailong celebrates our time together",
      "studio.whatsapp": "Hello For You, Always!\n\nI have finished editing my monthsary scrapbook (ID: {id}).\nGift link: {url}\n\nPlease prepare and ship my physical Gift Box. Thank you!",
      "preset.warm.simple": "Happy 9 Monthsary! Thank you for all the little moments we have shared. Here’s to many more memories together.",
      "preset.warm.heartfelt": "Nine months of choosing each other, sharing stories, and growing together. I’m grateful for every moment with you.",
      "preset.warm.cheerful": "Nine months, countless smiles, and so many more adventures ahead. Happy monthsary to us!",
      "preset.letter.warm.1": "Happy 9 Monthsary to us. Thank you for sharing these nine months with me.",
      "preset.letter.warm.2": "I’m grateful for our little moments, our conversations, and all the memories we keep making together.",
      "preset.letter.warm.3": "Here’s to growing together and choosing each other in all the chapters ahead.",
      "preset.letter.prayer.1": "On our 9 monthsary, I’m sending good wishes for us and the journey we share.",
      "preset.letter.prayer.2": "May we keep finding patience, kindness, and strength in each other through every season.",
      "preset.letter.prayer.3": "I hope we have many more moments to celebrate, stories to tell, and memories to treasure together.",
      "preset.letter.cheerful.1": "Happy 9 Monthsary! Here’s to us and all the little adventures we have shared.",
      "preset.letter.cheerful.2": "I hope the days ahead bring us more laughter, happy surprises, and memories worth keeping.",
      "preset.letter.cheerful.3": "Let’s keep making time for each other and enjoying the little things together."
    },
    id: {
      "gift.title": "Happy 9 Monthsary, {name}!",
      "gift.tiny": "sembilan bulan tentang kita",
      "gift.happy": "Happy 9 Monthsary,",
      "gift.surprises": "Kejutan hari jadi kita",
      "gift.calendarOpenAria": "Buka kalender hari jadi {name}",
      "gift.calendarCard": "Tanggal Istimewa Kita",
      "gift.calendarCardHint": "sembilan bulan, begitu banyak kenangan",
      "gift.calendarNote": "Satu lagi momen kecil dalam cerita kita.",
      "gift.calendarGridAria": "Kalender bulan hari jadi kita",
      "gift.calendarBirthdayAria": "Tanggal hari jadi kita: {date}",
      "gift.birthday": "Happy 9 Monthsary!",
      "gift.chapter": "Untuk lebih banyak momen kecil, kenangan indah, dan cerita tentang kita.",
      "ui.who.is.celebrating": "Siapa yang sedang merayakan hari jadi?",
      "ui.your.birthday.wishes": "Ucapan hari jadi kita",
      "ui.birthday.date": "Tanggal hari jadi",
      "ui.birthday.wish.presets": "Preset ucapan hari jadi",
      "ui.write.your.birthday.wishes": "Tuliskan harapan untuk hari jadi kalian...",
      "ui.to.you.on.your.birthday": "Untuk orang kesayanganku,",
      "ui.please.enter.the.birthday.date": "Tanggal hari jadi wajib diisi.",
      "ui.please.write.a.birthday.wish": "Ucapan hari jadi wajib diisi.",
      "ui.a.little.birthday.surprise": "HAPPY 9 MONTHSARY",
      "ui.birthday.gift.for": "SEMBILAN BULAN BERSAMA",
      "qr.preview": "Preview kartu QR hari jadi",
      "ui.for.myself": "Untuk kita,",
      "theme.snoopy.welcome": "Snoopy membawa cinta untuk hari jadi kita",
      "theme.snoopy.finale": "Snoopy merayakan kebersamaan kita",
      "theme.dubu-duu.welcome": "Dubu dan Dudu merayakan kebersamaan kita",
      "theme.dubu-duu.finale": "Dubu dan Dudu merayakan kebersamaan kita",
      "theme.nailong.welcome": "Nailong menyambut dengan penuh cinta",
      "theme.nailong.finale": "Nailong merayakan kebersamaan kita",
      "studio.whatsapp": "Halo admin For You, Always!\n\nSaya sudah selesai mengedit scrapbook hari jadi saya (ID: {id}).\nLink Kado: {url}\n\nMohon kado fisik / hampers Gift Box saya segera dirakit dan dikirimkan. Terima kasih!",
      "preset.warm.simple": "Happy 9 Monthsary! Terima kasih untuk semua momen kecil yang kita bagi. Semoga masih banyak kenangan indah yang kita buat bersama.",
      "preset.warm.heartfelt": "Sembilan bulan saling memilih, berbagi cerita, dan tumbuh bersama. Aku bersyukur untuk setiap waktu yang kita lewati berdua.",
      "preset.warm.cheerful": "Sembilan bulan, begitu banyak senyum, dan masih banyak cerita seru menanti. Selamat hari jadi untuk kita!",
      "preset.letter.warm.1": "Happy 9 Monthsary untuk kita. Terima kasih sudah berbagi sembilan bulan ini denganku.",
      "preset.letter.warm.2": "Aku bersyukur untuk momen kecil, obrolan, dan kenangan yang terus kita buat bersama.",
      "preset.letter.warm.3": "Semoga kita terus tumbuh bersama dan saling memilih dalam setiap bab cerita berikutnya.",
      "preset.letter.prayer.1": "Di hari jadi kita yang kesembilan bulan, aku ingin mengirimkan harapan baik untuk perjalanan kita.",
      "preset.letter.prayer.2": "Semoga kita selalu menemukan kesabaran, kebaikan, dan kekuatan dalam satu sama lain.",
      "preset.letter.prayer.3": "Semoga masih banyak waktu untuk merayakan kebersamaan, berbagi cerita, dan menyimpan kenangan indah.",
      "preset.letter.cheerful.1": "Happy 9 Monthsary! Untuk kita dan semua petualangan kecil yang sudah kita lewati bersama.",
      "preset.letter.cheerful.2": "Semoga hari-hari berikutnya penuh tawa, kejutan manis, dan kenangan yang ingin kita simpan.",
      "preset.letter.cheerful.3": "Yuk, terus luangkan waktu untuk satu sama lain dan nikmati hal-hal sederhana bersama."
    }
  };
  Object.values(copy).forEach(Object.freeze);
  Object.freeze(copy);

  function translation(projectId, language, key) {
    return isMonthsary(projectId) ? copy[language === "en" ? "en" : "id"][key] : undefined;
  }
  function asset(projectId, theme, key) {
    if (isMonthsary(projectId) && theme.id === "snoopy" && key === "welcome") return theme.gifs.hug;
    return theme.gifs[key];
  }
  function customizeShell(html, projectId) {
    if (!isMonthsary(projectId)) return html;
    return html
      .replaceAll("Birthday Gift Surprise — For You Always", "Happy 9 Monthsary, Ashaa! — For You Always")
      .replaceAll("Happy Birthday! — Special Gift For You", "Happy 9 Monthsary, Ashaa!")
      .replaceAll("Ada kejutan kado ulang tahun spesial yang dibuat khusus untukmu. Buka sekarang!", "Sembilan bulan, begitu banyak kenangan. Kejutan kecil untuk Ashaa, dari Velisha.")
      .replaceAll("a tiny birthday moment", "nine months of us")
      .replaceAll("Happy Birthday,", "Happy 9 Monthsary,")
      .replaceAll("Happy birthday!", "Happy 9 Monthsary!")
      .replaceAll("Birthday Calendar", "Our Special Date")
      .replaceAll("the day your story began", "nine months, countless memories")
      .replaceAll("The day your story began.", "Another little milestone in our story.")
      .replaceAll("Birthday month", "Monthsary month")
      .replaceAll("Birthday surprises", "Monthsary surprises")
      .replaceAll("Birthday Star!", "Ashaa!")
      .replaceAll("Birthday calendar character", "Monthsary calendar character")
      .replaceAll("Birthday hug animation", "A loving hug animation")
      .replaceAll("A warm birthday hug animation", "A warm loving hug animation")
      .replaceAll("Happy birthday finale animation", "Happy monthsary finale animation")
      .replaceAll("This birthday gift needs JavaScript", "This monthsary gift needs JavaScript");
  }
  return { PROJECT_ID, STATIC_ROUTE, isMonthsary, translation, asset, customizeShell };
});
