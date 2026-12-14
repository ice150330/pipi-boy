(() => {
  const $ = (id) => document.getElementById(id);

  const stage = $("stage");
  const mainPetWrap = $("main-pet-wrap");
  const petOverlays = $("pet-overlays");
  const mainPet = $("main-pet");
  const petClip = $("pet-clip");
  const petRig = $("pet-rig");
  const petSprite = $("pet-sprite");
  const barLedge = $("bar-ledge");
  const bubble = $("bubble");
  const bubbleText = $("bubble-text");
  const hudBacVal = $("hud-bac-val");
  const hudBacFill = $("hud-bac-fill");
  const hudCtx = $("hud-ctx");
  const hudSit = $("hud-sit");
  const hudStateBadge = $("hud-state-badge");
  const hudMagpie = $("hud-magpie");
  const hudMagpieModel = $("hud-magpie-model");
  const hudMagpieCost = $("hud-magpie-cost");
  const clonesBar = $("clones-bar");
  const ethanolCard = $("ethanol-card");
  const ethanolImg = $("ethanol-img");
  const ethanolTag = ethanolCard?.querySelector(".ethanol-tag");
  const danceTv = $("dance-tv");
  const danceTvImg = $("dance-tv-img");
  const btnDanceClose = $("btn-dance-close");
  const particlesEl = $("particles");
  const contextMenu = $("context-menu");
  const musicPill = $("music-pill");
  const musicTitle = $("music-title");
  const btnMusicPlay = $("btn-music-play");
  const btnMusicNext = $("btn-music-next");
  const timerPill = $("timer-pill");
  const timerCountdown = $("timer-countdown");
  const timerLabel = $("timer-label");
  const btnTimerCancel = $("btn-timer-cancel");
  const jumpPill = $("jump-pill");
  const jumpLabel = $("jump-label");
  const btnJumpDismiss = $("btn-jump-dismiss");
  const chatBar = $("chat-bar");
  const chatInput = $("chat-input");

  const wiggleOverlay = $("wiggle-overlay");
  const wiggleRunner = $("wiggle-runner");
  const wiggleSprite = $("wiggle-sprite");
  const wiggleText = $("wiggle-text");
  const btnWiggleDrink = $("btn-wiggle-drink");
  const btnWiggleSnooze = $("btn-wiggle-snooze");

  const STATE_LABELS = {
    peek: "偷窥中",
    idle_sober: "清醒监工",
    idle_tipsy: "微醺摸鱼",
    idle_drunk: "喝上头了",
    thinking: "托腮思考",
    thinking_deep: "托腮犯困",
    long_thinking: "贴边蠕动",
    tool_calling: "疯狂施工",
    waiting_approval: "等你审批",
    success: "全绿干杯",
    error: "爆红雷劈",
    deadpan: "死鱼眼",
    fatal: "灵魂出窍",
    dizzy: "看醉了",
    drinking: "咕嘟喝酒",
    ethanol: "生命之水!",
    petted: "诶嘿嘿",
    sleepy: "熬夜劝睡",
    wiggle_break: "防久坐蠕动",
    music_rock: "摇滚打call",
    music_chill: "微醺听歌",
    music_emo: "深夜听歌",
    music_groove: "踩点摇摆",
    scene_coding: "代码监工",
    scene_review: "审查 PR",
    scene_research: "查资料中",
    scene_chat: "吃瓜围观",
    scene_browser: "摸鱼冲浪",
    scene_media: "追剧听歌",
    scene_design_write: "静静欣赏",
    scene_game: "游戏助威",
    afk_sleep: "打盹中"
  };

  let state = {
    mood: "idle_sober",
    gif: "fan_33.gif",
    animSeq: 1,
    isOneShot: false,
    bac: 0,
    contextPct: null,
    codingMinutes: 0,
    ethanolWarning: false,
    wiggleActive: false,
    wiggleMessage: "",
    clones: [],
    music: { enabled: true, playing: false, app: "", title: "", artist: "", vibe: "groove", bpm: 114 },
    effectiveMode: "focused_bar",
    anchorMode: "focused",
    fullscreenPolicy: "bottom_peek",
    hasSupport: true,
    surface: "window_outer_top",
    settings: {
      anchorMode: "focused",
      fullscreenPolicy: "bottom_peek",
      scale: 1.0,
      wigglePatrol: false,
      crawlSpeed: 48,
      crawlIntervalSec: 45,
      wiggleGifs: ["fan_57.gif", "fan_58.gif"],
      dragEffects: true,
      musicEnabled: true,
      musicGrooveIntensity: 1.0,
      bubblesEnabled: true
    }
  };

  // Same-scale upright flustered/surprised expressions only — zero jarring shape morph while dragging!
  const DRAG_GIFS = ["fan_49.gif", "fan_40.gif"];
  const DRAG_LINES = [
    "诶诶，达令突然拎着我要去哪呀～？",
    "别晃嘛亲爱的，我手里的烈酒要洒啦♪",
    "嘿嘿，达令想把我藏到哪个窗口边上呀？"
  ];
  // GIFs that require a horizontal desk/floor edge (never on a vertical side wall!)
  const HORIZONTAL_ONLY_GIFS = new Set([
    "fan_12.gif", "fan_13.gif", "fan_20.gif", "fan_21.gif",
    "fan_25.gif", "fan_27.gif", "fan_30.gif", "fan_52.gif",
    "fan_56.gif", "fan_57.gif", "fan_58.gif", "fan_51.gif", "fan_00.gif"
  ]);
  // Real edge-wiggle GIFs — STRICTLY allowed ONLY while actively crawling along a real supported horizontal edge!
  const WIGGLE_ONLY_GIFS = new Set(["fan_57.gif", "fan_58.gif", "fan_51.gif", "fan_00.gif"]);
  // Disembodied hands / opaque-bg video — NEVER allowed on main transparent sprite!
  const NEVER_MAIN_GIFS = new Set(["fan_54.gif", "fan_55.gif", "fan_59.gif"]);
  let activeCrawlGif = null;
  let activeDragGif = null;
  let hostSettingsSynced = false;
  let lastAppliedOneShotSeq = 0;
  let danceTvTimer = null;

  let bubbleTimer = null;
  let bubbleVisible = false;
  let wiggleRaf = null;
  let wiggleX = 40;
  let wiggleDir = 1;
  let wigglePhase = 0;
  let lastHitReport = 0;
  let lastHitSignature = "";

  // ===========================
  // Grounded Half-Body Spring Physics
  // ===========================
  class Spring {
    constructor(val, stiffness = 240, damping = 18) {
      this.val = val;
      this.target = val;
      this.vel = 0;
      this.stiffness = stiffness;
      this.damping = damping;
    }
    step(dt) {
      const force = (this.target - this.val) * this.stiffness;
      const damp = -this.vel * this.damping;
      this.vel += (force + damp) * dt;
      this.val += this.vel * dt;
      return this.val;
    }
    impulse(v) {
      this.vel += v;
    }
  }

  const phys = {
    y: new Spring(0, 260, 17),       // micro-bounce (clamped inside bottom bleed!)
    duckY: new Spring(0, 170, 19),   // duck behind bottom/wall bezel (0 = full, +88 = tucked)
    sx: new Spring(1, 280, 17),
    sy: new Spring(1, 280, 17),
    rot: new Spring(0, 190, 15),
    facing: new Spring(1, 260, 21)
  };

  const life = {
    patrolX: 0,
    patrolTargetX: 0,
    patrolState: "rest",   // "rest" | "walk" | "crawl"
    patrolDir: -1,
    wigglePatrol: false,
    nextPatrolAt: performance.now() + 28000,
    stepPhase: 0,
    walkSpeed: 48,

    // Bezel tuck / peek state (shared by bottom_peek, side_peek, edge_right!)
    isHovered: false,
    popoutUntil: 0,
    curiousPeekUntil: 0,
    nextCuriousPeekAt: performance.now() + 14000,
    isTucked: false,

    // Playful duck-and-pop-up ("藏猫猫钻底冒头")
    peekabooUntil: 0,
    shyDuckUntil: 0,

    // Cursor tracking from native host
    cursorX: -9999,
    cursorY: -9999,
    cursorVx: 0,
    cursorVy: 0,
    cursorInside: false,
    cursorSeenAt: 0,

    // Dragging dangle state
    dragging: false,
    dragTiltTarget: 0,
    dragStretchY: 0,
    lastDragParticleAt: 0,
    lastDragBubbleAt: 0,

    // Periodic attention bobs, hiccups & natural autonomous glances
    nextApprovalBobAt: 0,
    nextHiccupAt: performance.now() + 7000,
    nextIdleQuirkAt: performance.now() + 14000,
    nextGlanceAt: performance.now() + 9000,
    glanceUntil: 0,
    glanceTilt: 0,

    // Hover head-pat ("摸头杀") stroke tracking
    patLastX: 0,
    patLastDir: 0,
    patStrokes: [],
    patCooldownUntil: 0,

    // Real-time CoreAudio live music energy & beat state
    musicPlayingSent: false,
    audioLive: false,
    audioSeenAt: 0,
    audioLevel: 0,
    audioBass: 0,
    audioBeat: 0,
    audioEnergySmooth: 0,
    audioSwayPhase: 0,
    audioHypeUntil: 0,
    audioHypeGif: null,
    lastBeatImpulseAt: 0,
    lastAudioParticleAt: 0,

    // Poke combo tracking
    pokeTimes: [],
    lastClickAt: 0
  };

  function postBridge(msg) {
    try {
      window.webkit?.messageHandlers?.fanBridge?.postMessage(msg);
    } catch {
      // Browser preview fallback
    }
  }

  function postEvent(type, extra = {}) {
    fetch("/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, source: "ui", ...extra })
    }).catch(() => {});
  }

  function spawnParticles(emojis = ["🍷", "✨"], count = 4) {
    const sideMode = isSideWallMode();
    for (let i = 0; i < count; i++) {
      const span = document.createElement("span");
      span.className = "particle";
      span.textContent = emojis[Math.floor(Math.random() * emojis.length)];
      if (sideMode) {
        span.style.left = `${16 + Math.random() * 68}px`;
        span.style.bottom = `${74 + Math.random() * 64}px`;
      } else {
        span.style.left = `${44 + Math.random() * 92}px`;
        span.style.bottom = `${58 + Math.random() * 52}px`;
      }
      span.style.setProperty("--drift-x", `${Math.round((Math.random() - 0.5) * 46)}px`);
      span.style.setProperty("--drift-rot", `${Math.round((Math.random() - 0.5) * 34)}deg`);
      span.style.animationDelay = `${i * 55}ms`;
      particlesEl.appendChild(span);
      setTimeout(() => span.remove(), 1100);
    }
  }

  // Grounded squash & stretch (waist always stays hidden below clip horizon!)
  function triggerSquash(sx = 1.13, sy = 0.88, liftVel = -95, rotImpulse = 0) {
    phys.sx.val = sx;
    phys.sy.val = sy;
    phys.y.impulse(liftVel);
    if (rotImpulse) phys.rot.impulse(rotImpulse);
  }

  // Cute duck-down behind desk/bezel then pop right back up!
  function triggerPeekaboo(diveMs = 240) {
    life.peekabooUntil = performance.now() + diveMs;
    setTimeout(() => {
      triggerSquash(0.92, 1.12, -120, (Math.random() - 0.5) * 90);
      spawnParticles(["🍷", "✨", "🌟", "💗"], 6);
    }, diveMs + 30);
  }

  function summonPeekPopout(durationMs = 5200) {
    const until = performance.now() + durationMs;
    if (until > life.popoutUntil) {
      life.popoutUntil = until;
    }
  }

  function syncOverlayPlacement() {
    if (!petOverlays || isSideWallMode()) {
      document.body.classList.remove("overlays-beside");
      return;
    }
    const vh = window.innerHeight || 320;
    const vw = window.innerWidth || 450;
    const petH = mainPet ? Math.max(136, mainPet.offsetHeight) : 158;
    const availAbove = vh - petH - 6;
    const overlaysH = petOverlays.offsetHeight || 0;
    const canFitBeside = vw >= 330;
    const wasBeside = document.body.classList.contains("overlays-beside");
    // Hysteresis prevents layout flip-flopping when overlaysH sits near availAbove
    const thresh = wasBeside ? Math.max(0, availAbove - 24) : availAbove;
    const needBeside = canFitBeside && (vh < 252 || (overlaysH > 0 && overlaysH > thresh));
    if (needBeside !== wasBeside) {
      document.body.classList.toggle("overlays-beside", needBeside);
    }
  }

  function showBubble(text, tone = "normal", durationMs = 5200) {
    if (!text) return;
    bubbleText.textContent = text;
    bubble.className = "";
    if (tone && tone !== "normal") {
      bubble.classList.add(`tone-${tone}`);
    }
    bubble.classList.remove("hidden");
    bubbleVisible = true;
    summonPeekPopout(Math.max(durationMs, 4200));
    triggerSquash(1.06, 0.95, -55);

    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      bubble.classList.add("hidden");
      bubbleVisible = false;
      syncOverlayPlacement();
      reportHitRects(true);
    }, durationMs);
    syncOverlayPlacement();
    requestAnimationFrame(() => {
      syncOverlayPlacement();
      reportHitRects(true);
    });
  }

  function applyState(snap) {
    const prevMood = state.mood;
    const prevGif = state.gif;
    const prevWiggle = state.wiggleActive;
    state = { ...state, ...snap };

    if (snap.settings) {
      const prevBossKey = state.settings?.bossHotkey;
      const prevChatKey = state.settings?.chatHotkey;
      state.settings = { ...state.settings, ...snap.settings };
      life.wigglePatrol = Boolean(state.settings.wigglePatrol);
      if (
        !hostSettingsSynced ||
        (typeof snap.settings.bossHotkey === "string" && snap.settings.bossHotkey !== prevBossKey) ||
        (typeof snap.settings.chatHotkey === "string" && snap.settings.chatHotkey !== prevChatKey)
      ) {
        hostSettingsSynced = true;
        postBridge({ type: "applySettings", settings: state.settings });
      }
    }

    // Only touch src when changed (or force Frame-0 restart for new one-shot sequences!)
    const musicHypeOverride = (state.mood.startsWith("music_") && life.audioHypeGif) ? life.audioHypeGif : null;
    const desiredGif = activeDragGif || activeCrawlGif || musicHypeOverride || state.gif || "fan_33.gif";
    const forceOneShotSeq = (!activeDragGif && !activeCrawlGif && state.isOneShot && state.animSeq !== lastAppliedOneShotSeq)
      ? state.animSeq
      : null;
    if (applySprite(desiredGif, forceOneShotSeq)) {
      if (forceOneShotSeq) lastAppliedOneShotSeq = forceOneShotSeq;
      if (prevGif !== state.gif && !activeCrawlGif && !activeDragGif) {
        triggerSquash(1.04, 0.96, -24);
      }
    }

    document.body.classList.remove("bac-tipsy", "bac-drunk", "bac-lifewater", "state-error", "state-fatal", "state-success");
    if (state.bac >= 90) document.body.classList.add("bac-lifewater", "bac-drunk");
    else if (state.bac >= 70) document.body.classList.add("bac-drunk");
    else if (state.bac >= 35) document.body.classList.add("bac-tipsy");

    if (state.mood === "error") document.body.classList.add("state-error");
    if (state.mood === "fatal") document.body.classList.add("state-fatal");
    if (state.mood === "success") document.body.classList.add("state-success");

    // HUD
    const bacRounded = Math.min(99.5, Math.max(0, Number(state.bac || 0)));
    hudBacVal.textContent = `${bacRounded.toFixed(bacRounded >= 99 ? 1 : 0)}%`;
    hudBacFill.style.width = `${Math.min(100, bacRounded)}%`;
    if (bacRounded >= 85) {
      hudBacFill.style.background = "linear-gradient(90deg, #ffb86c, #ff5555)";
    } else if (bacRounded >= 35) {
      hudBacFill.style.background = "linear-gradient(90deg, #ff79c6, #ffb86c)";
    } else {
      hudBacFill.style.background = "linear-gradient(90deg, #ff9ece, #bd93f9)";
    }
    hudCtx.textContent = state.contextPct != null ? `Ctx ${Math.round(state.contextPct)}%` : "Ctx --";
    hudSit.textContent = `⏱ ${Math.floor(state.codingMinutes || 0)}m`;
    hudStateBadge.textContent = STATE_LABELS[state.mood] || state.mood;

    // Magpie live gateway row in Hover HUD (hidden when Magpie isn't running)
    if (hudMagpie) {
      const mp = state.magpie;
      if (mp && mp.connected) {
        const modelShort = (mp.latestModel || "Magpie").split("/").pop().slice(0, 14);
        hudMagpieModel.textContent = `🐦 ${modelShort}`;
        const low = Array.isArray(mp.lowQuotas) && mp.lowQuotas.length > 0 ? mp.lowQuotas[0] : null;
        if (low) {
          hudMagpieCost.textContent = `⚠️${low.remainingPct}%`;
          hudMagpie.classList.add("quota-warn");
        } else {
          hudMagpieCost.textContent = `$${Number(mp.todayCostUsd || 0).toFixed(2)}`;
          hudMagpie.classList.remove("quota-warn");
        }
        hudMagpie.classList.remove("hidden");
      } else {
        hudMagpie.classList.add("hidden");
      }
    }

    // Floating Meme Card (99.5% life water / cola mix / iced tea / gallery meme preview)
    const mc = state.memeCard || (state.ethanolWarning ? { file: "fan_62.jpg", tag: "🧪 生命之水 99.5% · 该醒酒了!" } : null);
    if (mc && mc.file) {
      const targetSrc = `/assets/gifs/${mc.file}`;
      if (ethanolImg && ethanolImg.dataset.file !== mc.file) {
        ethanolImg.dataset.file = mc.file;
        ethanolImg.src = targetSrc;
      }
      if (ethanolTag) ethanolTag.textContent = mc.tag || "生命之水 99.5% · 该醒酒了!";
      ethanolCard.dataset.file = mc.file;
      ethanolCard.classList.remove("hidden");
    } else {
      ethanolCard.classList.add("hidden");
    }

    // Mood-change grounded physical reactions
    if (prevMood !== state.mood) {
      if (state.mood === "success") {
        triggerSquash(0.93, 1.11, -110, 95);
        spawnParticles(["🎉", "🍷", "✨"], 6);
        summonPeekPopout(5000);
      } else if (state.mood === "drinking") {
        triggerSquash(1.1, 0.91, -75, -55);
        spawnParticles(["🍷", "🫧", "💗"], 5);
        summonPeekPopout(4600);
      } else if (state.mood === "ethanol") {
        triggerSquash(1.18, 0.84, -120, 140);
        spawnParticles(["🔥", "🧪", "⚡"], 7);
        summonPeekPopout(6800);
      } else if (state.mood === "error" || state.mood === "fatal") {
        // Sudden startled recoil down into the edge, then shiver!
        triggerSquash(1.18, 0.84, 95, -180);
        spawnParticles(["⚡", "💥", "💦"], 5);
        summonPeekPopout(5600);
      } else if (state.mood === "waiting_approval") {
        triggerSquash(0.94, 1.09, -105);
        summonPeekPopout(7500);
      } else if (state.mood === "petted") {
        triggerSquash(1.14, 0.87, -85, 65);
        spawnParticles(["💗", "✨", "🌸"], 5);
      } else if (state.mood === "dizzy") {
        triggerSquash(1.14, 0.88, -60, 170);
        spawnParticles(["💫", "🍷"], 5);
        summonPeekPopout(5200);
      }
    }

    renderClones(state.clones || []);

    // Music sync visual state
    const m = state.music || { playing: false };
    const isNowPlaying = Boolean(m.playing && m.title);
    if (isNowPlaying !== life.musicPlayingSent) {
      life.musicPlayingSent = isNowPlaying;
      postBridge({ type: "musicPlaying", playing: isNowPlaying });
      if (!isNowPlaying) {
        life.audioLive = false;
        life.audioEnergySmooth = 0;
        life.audioHypeGif = null;
        document.body.classList.remove("audio-live");
        document.documentElement.style.setProperty("--audio-glow", "0");
      }
    }
    document.body.classList.remove("music-playing", "music-rock", "music-chill", "music-emo", "music-groove");
    if (isNowPlaying) {
      const bpm = Math.min(180, Math.max(60, Number(m.bpm || 114)));
      const beatMs = Math.round(60000 / bpm);
      document.documentElement.style.setProperty("--beat-ms", `${beatMs}ms`);
      document.body.classList.add("music-playing", `music-${m.vibe || "groove"}`);
      musicTitle.textContent = m.artist ? `${m.title} · ${m.artist}` : m.title;
      musicPill.classList.remove("hidden");
    } else {
      musicPill.classList.add("hidden");
    }

    // Lightweight bubble countdown timer pill
    const tm = state.timer || { active: false };
    if (timerPill && tm.active && tm.remainingSec > 0) {
      const s = Math.max(0, Math.floor(tm.remainingSec));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = s % 60;
      timerCountdown.textContent = h > 0
        ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
        : `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
      timerLabel.textContent = tm.label || "";
      timerPill.classList.remove("hidden");
    } else if (timerPill) {
      timerPill.classList.add("hidden");
    }

    // 1-click jump-to-finished-window pill
    const jt = state.jumpTarget || null;
    if (jumpPill) {
      jumpPill.classList.remove("reason-done", "reason-blocked", "reason-error");
      if (jt && jt.label) {
        jumpLabel.textContent = `点我切回 · ${jt.label}`;
        jumpPill.classList.add(`reason-${jt.reason || "done"}`);
        jumpPill.classList.remove("hidden");
        document.body.classList.add("has-jump-target");
        summonPeekPopout(8000);
      } else {
        jumpPill.classList.add("hidden");
        document.body.classList.remove("has-jump-target");
      }
    }

    if (state.wiggleActive !== prevWiggle) {
      setWiggleActive(Boolean(state.wiggleActive), state.wiggleMessage);
    } else if (state.wiggleActive && state.wiggleMessage) {
      wiggleText.textContent = state.wiggleMessage;
    }

    reportHitRects(true);
  }

  function renderClones() {
    // Global single-pet mode: never render duplicate mini Fan Xun'er clones
    if (clonesBar && clonesBar.children.length > 0) {
      clonesBar.innerHTML = "";
    }
  }

  // ===========================
  // Mode Helpers & Visible Rect Math
  // ===========================
  function isWidePatrolMode() {
    return state.effectiveMode === "focused_bar" || state.effectiveMode === "kitty_bar" || state.effectiveMode === "dock_bottom";
  }

  // Wiggling / crawling is STRICTLY allowed ONLY on a real horizontal window/dialog/dock support rim!
  function canCrawlOnSupport() {
    if (!state.hasSupport) return false;
    if (!isWidePatrolMode()) return false;
    if (state.effectiveMode === "free") return false;
    if (maxPatrolLeftPx() < 110) return false;
    return true;
  }

  function resolveContextSafeGif(candidate) {
    let g = candidate || "fan_33.gif";
    // Permanently block disembodied hands & opaque-bg video from main sprite
    if (NEVER_MAIN_GIFS.has(g)) {
      return "fan_33.gif";
    }
    // NEVER show wiggle GIFs when standing still or when there is no real window/dialog support!
    if (WIGGLE_ONLY_GIFS.has(g) && (life.patrolState !== "crawl" || !canCrawlOnSupport())) {
      if (state.mood === "long_thinking" || state.mood === "thinking" || state.mood === "thinking_deep") {
        return isSideWallMode() ? "fan_42.gif" : "fan_30.gif";
      }
      return state.bac >= 70 ? "fan_37.gif" : "fan_33.gif";
    }
    // On vertical side walls, never show flat-on-desk / floor-fall / pancake sprites!
    if (isSideWallMode() && HORIZONTAL_ONLY_GIFS.has(g)) {
      if (state.mood === "thinking" || state.mood === "thinking_deep" || state.mood === "long_thinking" || state.mood === "tool_calling") {
        return "fan_42.gif";
      }
      if (state.mood === "scene_design_write" || state.mood === "scene_research") {
        return "fan_38.gif";
      }
      if (state.mood === "error" || state.mood === "dizzy") {
        return "fan_46.gif";
      }
      return state.bac >= 70 ? "fan_37.gif" : "fan_33.gif";
    }
    return g;
  }

  function applySprite(gifName, oneShotSeq = null) {
    const safeGif = resolveContextSafeGif(gifName);
    const basePath = `/assets/gifs/${safeGif}`;
    const targetSrc = oneShotSeq ? `${basePath}?s=${oneShotSeq}` : basePath;
    if (oneShotSeq) {
      petSprite.src = targetSrc;
      return true;
    }
    // Compare ignoring query string so loops keep running smoothly without resetting
    const currentPath = petSprite.getAttribute("src")?.split("?")[0] || "";
    if (currentPath !== basePath) {
      petSprite.src = basePath;
      return true;
    }
    return false;
  }

  function pickWiggleGif() {
    const pool = (state.settings?.wiggleGifs && state.settings.wiggleGifs.length > 0)
      ? state.settings.wiggleGifs.filter((g) => WIGGLE_ONLY_GIFS.has(g))
      : [];
    const safePool = pool.length > 0 ? pool : ["fan_57.gif", "fan_58.gif"];
    return safePool[Math.floor(Math.random() * safePool.length)];
  }

  function openDanceTv(durationMs = 14000) {
    if (!danceTv || !danceTvImg) return;
    danceTvImg.src = `/assets/gifs/fan_59.gif?t=${Date.now()}`;
    danceTv.classList.remove("hidden");
    summonPeekPopout(durationMs);
    clearTimeout(danceTvTimer);
    danceTvTimer = setTimeout(closeDanceTv, durationMs);
    reportHitRects(true);
  }

  function closeDanceTv() {
    if (!danceTv) return;
    clearTimeout(danceTvTimer);
    danceTv.classList.add("hidden");
    if (danceTvImg) danceTvImg.src = "";
    reportHitRects(true);
  }

  const DEFAULT_MUSIC_HYPE_GIFS = ["fan_28.gif", "fan_50.gif", "fan_48.gif"];
  function getMusicHypePool() {
    const pool = state.settings?.musicHypeGifs;
    return Array.isArray(pool) && pool.length > 0 ? pool : DEFAULT_MUSIC_HYPE_GIFS;
  }
  const eqSpans = musicPill ? Array.from(musicPill.querySelectorAll(".eq-bars span")) : [];

  window.__fanAudioMeter = (level, bass, beat, b0, b1, b2) => {
    const now = performance.now();
    life.audioLive = true;
    life.audioSeenAt = now;
    life.audioLevel = Math.min(1, Math.max(0, Number(level) || 0));
    life.audioBass = Math.min(1, Math.max(0, Number(bass) || 0));
    life.audioBeat = Math.min(1, Math.max(0, Number(beat) || 0));

    if (!document.body.classList.contains("audio-live")) {
      document.body.classList.add("audio-live");
    }
    if (eqSpans.length === 3) {
      const bands = [b0, b1, b2];
      for (let i = 0; i < 3; i++) {
        const h = Math.round(3 + Math.min(1, Math.max(0, Number(bands[i]) || 0)) * 12);
        eqSpans[i].style.height = `${h}px`;
      }
    }

    const grooveScale = Number(state.settings?.musicGrooveIntensity ?? 1.0);
    if (!state.music?.playing || grooveScale <= 0.01 || life.dragging || state.wiggleActive) return;

    // Real bass kick -> physical spring bounce & squash-stretch!
    if (life.audioBeat >= 0.36 && now - life.lastBeatImpulseAt >= 200) {
      life.lastBeatImpulseAt = now;
      const punch = life.audioBeat * Math.min(1.4, grooveScale);
      const sideDamp = isSideWallMode() ? 0.55 : 1.0;
      phys.y.impulse((-38 - 64 * punch) * sideDamp);
      phys.sx.val = Math.min(1.16, phys.sx.val + 0.075 * punch * sideDamp);
      phys.sy.val = Math.max(0.86, phys.sy.val - 0.055 * punch * sideDamp);
      phys.rot.impulse((Math.sin(life.audioSwayPhase) >= 0 ? 1 : -1) * 42 * punch * sideDamp);
    }

    // Chorus / heavy beat drop -> music/fire particle burst!
    if ((life.audioBeat >= 0.68 || (life.audioLevel >= 0.72 && life.audioBass >= 0.62)) && now - life.lastAudioParticleAt >= 780) {
      life.lastAudioParticleAt = now;
      const icons = life.audioLevel >= 0.72 ? ["🔥", "🎵", "✨", "🎶"] : ["🎵", "🎶", "✨"];
      spawnParticles(icons, life.audioLevel >= 0.75 ? 3 : 2);
    }
  };

  function setMusicHypeGif(gifName) {
    if (life.audioHypeGif === gifName) return;
    life.audioHypeGif = gifName;
    if (activeDragGif || activeCrawlGif) return;
    applySprite(gifName || state.gif || "fan_33.gif");
  }

  function setCrawlGif(gifName) {
    if (activeCrawlGif === gifName) return;
    activeCrawlGif = gifName;
    if (activeDragGif) return;
    applySprite(gifName || state.gif || "fan_33.gif");
  }

  function setDragGif(gifName) {
    if (activeDragGif === gifName) return;
    activeDragGif = gifName;
    applySprite(gifName || activeCrawlGif || state.gif || "fan_33.gif");
  }

  function isBottomBezelMode() {
    return state.effectiveMode === "fullscreen_bottom_peek";
  }

  function isSideWallMode() {
    return state.effectiveMode === "fullscreen_side_peek" || state.effectiveMode === "edge_right";
  }

  function isAutoTuckMode() {
    return isBottomBezelMode() || isSideWallMode();
  }

  function getVisiblePetRect() {
    const rr = petRig.getBoundingClientRect();
    const cr = petClip.getBoundingClientRect();
    const left = Math.max(rr.left, cr.left, 0);
    const top = Math.max(rr.top, cr.top, 0);
    const right = Math.min(rr.right, cr.right, window.innerWidth);
    const bottom = Math.min(rr.bottom, cr.bottom, window.innerHeight);
    if (right <= left + 2 || bottom <= top + 2) return null;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function maxPatrolLeftPx() {
    const vw = window.innerWidth || 640;
    const petW = mainPet.offsetWidth || 190;
    const clonesW = clonesBar.children.length > 0 ? (clonesBar.offsetWidth + 24) : 16;
    return Math.max(0, vw - petW - clonesW - 24);
  }

  // ===========================
  // Main 60fps Grounded Life Loop
  // ===========================
  let lastFrameTime = performance.now();

  function updateLifeLoop(now) {
    const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (state.wiggleActive || state.effectiveMode === "fullscreen_hidden") {
      requestAnimationFrame(updateLifeLoop);
      return;
    }

    const t = now / 1000;
    const wideMode = isWidePatrolMode();
    const sideMode = isSideWallMode();
    const autoTuck = isAutoTuckMode();

    // 1. Autonomous Wiggle-Crawl Patrolling (Focused Dialog / Kitty Bar / Bottom Dock)
    const maxLeft = wideMode ? maxPatrolLeftPx() : 0;
    const isBusyMood =
      state.mood === "error" ||
      state.mood === "fatal" ||
      state.mood === "waiting_approval" ||
      state.mood === "thinking" ||
      state.mood === "tool_calling" ||
      state.mood === "ethanol" ||
      state.mood === "drinking" ||
      state.mood === "petted";

    if (canCrawlOnSupport() && !life.dragging) {
      if (state.mood === "long_thinking") {
        life.patrolState = "crawl";
        if (!activeCrawlGif) setCrawlGif(pickWiggleGif());
        const spd = Math.max(28, Number(state.settings?.crawlSpeed || 48) * 0.75);
        life.patrolX += life.patrolDir * spd * dt;
        life.stepPhase += dt * 9;
        if (life.patrolX < -maxLeft) {
          life.patrolX = -maxLeft;
          life.patrolDir = 1;
        } else if (life.patrolX > 0) {
          life.patrolX = 0;
          life.patrolDir = -1;
        }
        phys.facing.target = life.patrolDir < 0 ? 1 : -1;
      } else if (life.isHovered || !contextMenu.classList.contains("hidden") || isBusyMood || state.music?.playing) {
        life.patrolState = "rest";
        life.patrolTargetX = life.patrolX;
        if (activeCrawlGif) setCrawlGif(null);
      } else if (life.wigglePatrol) {
        const tier = state.drunkTier || (state.bac >= 90 ? "lifewater" : state.bac >= 70 ? "drunk" : state.bac >= 35 ? "tipsy" : "sober");
        if (tier === "lifewater") {
          // Too drunk on 99.5% life-water to patrol — stays slumped resting on the edge!
          life.patrolState = "rest";
          life.patrolTargetX = life.patrolX;
          if (activeCrawlGif) setCrawlGif(null);
        } else {
          const baseIntervalMs = Math.max(10000, Number(state.settings?.crawlIntervalSec || 45) * 1000) * (tier === "drunk" ? 1.45 : tier === "tipsy" ? 0.9 : 1.0);
          const baseSpeed = Math.max(24, Number(state.settings?.crawlSpeed || 48)) * (tier === "drunk" ? 0.68 : tier === "tipsy" ? 1.12 : 1.0);
          if (life.patrolState === "rest" && now >= life.nextPatrolAt) {
            // Short, calm crawl hop (drunk takes shorter tired hops!)
            const maxHop = Math.min(maxLeft, tier === "drunk" ? 145 : 240);
            const dir = life.patrolX <= -maxLeft + 60 ? 1 : (life.patrolX >= -60 ? -1 : (Math.random() < 0.5 ? -1 : 1));
            const delta = dir * Math.round(75 + Math.random() * Math.max(35, maxHop - 75));
            const target = Math.min(0, Math.max(-maxLeft, life.patrolX + delta));
            if (Math.abs(target - life.patrolX) > 50) {
              life.patrolTargetX = target;
              life.patrolState = "crawl";
              life.walkSpeed = baseSpeed;
              life.patrolDir = target < life.patrolX ? -1 : 1;
              phys.facing.target = life.patrolDir < 0 ? 1 : -1;
              setCrawlGif(pickWiggleGif());
              triggerSquash(1.06, 0.94, -25);
            } else {
              life.nextPatrolAt = now + baseIntervalMs * (0.9 + Math.random() * 0.4);
            }
          } else if (life.patrolState === "crawl" || life.patrolState === "walk") {
            const diff = life.patrolTargetX - life.patrolX;
            const drunkStagger = tier === "drunk" ? (0.72 + 0.45 * Math.sin(t * 4.2)) : 1.0;
            const step = Math.sign(diff) * life.walkSpeed * drunkStagger * dt;
            life.stepPhase += dt * (tier === "drunk" ? 7.2 : 9.5);
            if (Math.abs(diff) <= Math.abs(step) + 1) {
              life.patrolX = life.patrolTargetX;
              life.patrolState = "rest";
              setCrawlGif(null);
              life.nextPatrolAt = now + baseIntervalMs * (0.85 + Math.random() * 0.5);
              triggerSquash(1.05, 0.95, -20);
            } else {
              life.patrolX += step;
            }
          }
        }
      } else {
        life.patrolState = "rest";
        if (activeCrawlGif) setCrawlGif(null);
      }
      if (life.patrolX < -maxLeft) {
        life.patrolX = -maxLeft;
        life.patrolTargetX = Math.max(life.patrolTargetX, -maxLeft);
      }
      if (life.patrolX > 0) life.patrolX = 0;
    } else {
      life.patrolX += (0 - life.patrolX) * Math.min(1, dt * 10);
      life.patrolState = "rest";
      if (activeCrawlGif) setCrawlGif(null);
    }

    // Flip HUD / bubble side based on real left vs right available room so overlays NEVER clip off-edge!
    const vw = window.innerWidth || 640;
    const petCenterApproxX = vw - 105 + life.patrolX;
    const spaceLeft = petCenterApproxX - 80;
    const spaceRight = vw - (petCenterApproxX + 80);
    mainPetWrap.classList.toggle("hud-right", wideMode && spaceLeft < 245 && spaceRight > spaceLeft);

    // 2. Unified Bezel Duck / Pop-Out (Bottom Bezel OR Sideways Right Wall!)
    const visRect = getVisiblePetRect();
    const cursorFresh = (now - life.cursorSeenAt) < 2500;
    let cursorNearVisible = false;
    if (cursorFresh && life.cursorInside && visRect) {
      const pad = life.isTucked ? 20 : 32;
      cursorNearVisible =
        life.cursorX >= visRect.left - pad &&
        life.cursorX <= visRect.right + pad &&
        life.cursorY >= visRect.top - pad &&
        life.cursorY <= visRect.bottom + pad;
    }

    let targetDuckY = 0;
    if (now < life.peekabooUntil) {
      // Double-click peekaboo dive behind the horizon!
      targetDuckY = 86;
    } else if (autoTuck) {
      const isUrgent =
        life.isHovered ||
        cursorNearVisible ||
        life.dragging ||
        bubbleVisible ||
        !contextMenu.classList.contains("hidden") ||
        state.mood === "waiting_approval" ||
        state.mood === "error" ||
        state.mood === "fatal" ||
        state.mood === "ethanol" ||
        now < life.popoutUntil;

      // Spontaneous curious half-peek every 18-32s when calmly tucked in fullscreen!
      if (!isUrgent && now >= life.nextCuriousPeekAt) {
        life.curiousPeekUntil = now + 2600;
        life.nextCuriousPeekAt = now + 18000 + Math.random() * 15000;
        if (Math.random() < 0.45) {
          spawnParticles([state.music?.playing ? "🎵" : "✨"], 1);
        }
      }

      const isCurious = now < life.curiousPeekUntil;
      if (state.effectiveMode === "fullscreen_bottom_peek") {
        targetDuckY = isUrgent ? 0 : (isCurious ? 46 : 86);
      } else if (state.effectiveMode === "fullscreen_side_peek") {
        targetDuckY = isUrgent ? 0 : (isCurious ? 42 : 82);
      } else {
        // Desktop edge_right (non-fullscreen): cozy shallow wall-peek
        targetDuckY = isUrgent ? 0 : (isCurious ? 12 : 34);
      }

      const nextTucked = !isUrgent && (state.effectiveMode === "fullscreen_bottom_peek" || state.effectiveMode === "fullscreen_side_peek");
      if (nextTucked !== life.isTucked) {
        life.isTucked = nextTucked;
        document.body.classList.toggle("is-tucked", nextTucked);
      }
      if (sideMode) {
        phys.facing.target = 1; // Keep natural orientation when peeking horizontally from right wall
      }
    } else {
      if (life.isTucked) {
        life.isTucked = false;
        document.body.classList.remove("is-tucked");
      }
      // Subtle playful shy-duck on Kitty bar occasionally, or heavy drunk slump when lifewater!
      const slumpY = (state.bac >= 90 && !life.isHovered && !life.dragging && !bubbleVisible && state.mood !== "waiting_approval") ? 9 : 0;
      targetDuckY = now < life.shyDuckUntil ? 26 : slumpY;
    }

    phys.duckY.target = targetDuckY;
    const duckOffset = phys.duckY.step(dt);

    // 3. Global Cursor Gaze, Curious Perking & Autonomous Subtle Glances (modulated by drunkenness!)
    let gazeTilt = 0;
    let perkY = 0;
    const drunkTier = state.drunkTier || (state.bac >= 90 ? "lifewater" : state.bac >= 70 ? "drunk" : state.bac >= 35 ? "tipsy" : "sober");
    const isSleeping = state.mood === "afk_sleep" || state.mood === "sleepy";
    if (cursorFresh && !life.dragging && !isSleeping && visRect) {
      const cx = (visRect.left + visRect.right) * 0.5;
      const cy = (visRect.top + visRect.bottom) * 0.5;
      const dx = life.cursorX - cx;
      const dy = life.cursorY - cy;
      const dist = Math.hypot(dx, dy);

      // Lifewater: heavy drowsy eyelids — only reacts if mouse comes very close!
      // Drunk: sluggish narrow reaction radius; Tipsy: dreamy slightly wider tilt; Sober: crisp tracking!
      const gazeMult = drunkTier === "lifewater" ? (dist < 135 ? 0.5 : 0.12) : drunkTier === "drunk" ? 0.62 : drunkTier === "tipsy" ? 1.2 : 1.0;
      const turnRadius = drunkTier === "lifewater" ? 130 : drunkTier === "drunk" ? 240 : 480;

      if (sideMode) {
        // At -90deg on right wall, +rot tilts her head UP toward cursor above her!
        gazeTilt = Math.max(-7, Math.min(7, (-dy / 290) * 6.5 * gazeMult));
        if (dist < 170 && drunkTier !== "lifewater") perkY = -2.5;
      } else {
        gazeTilt = Math.max(-6.5, Math.min(6.5, (dx / 280) * 5.8 * gazeMult));
        if (dist < 170 && drunkTier !== "lifewater") perkY = -3;
        if (life.patrolState === "rest" && dist < turnRadius) {
          if (dx < -65) phys.facing.target = 1;
          else if (dx > 65) phys.facing.target = -1;
        }
      }
    } else if (!life.dragging && !isSleeping && !life.isTucked && life.patrolState === "rest") {
      // Natural autonomous subtle glance around when user isn't moving the mouse
      if (now >= life.nextGlanceAt) {
        life.glanceUntil = now + 2200 + Math.random() * 1400;
        life.glanceTilt = (Math.random() < 0.5 ? -1 : 1) * (3.2 + Math.random() * 2.2);
        if (!sideMode && drunkTier !== "lifewater" && Math.random() < 0.45) {
          phys.facing.target = life.glanceTilt < 0 ? 1 : -1;
        }
        life.nextGlanceAt = now + (drunkTier === "drunk" ? 19000 : 14000) + Math.random() * 14000;
      }
      if (now < life.glanceUntil) {
        gazeTilt = life.glanceTilt * (drunkTier === "lifewater" ? 0.45 : 1.0);
      }
    }

    // 4. Grounded Mood Micro-Animations (All waist-pivoted, NEVER exposing flat cut!)
    let animY = 0;
    let animRot = 0;
    let animSx = 1;
    let animSy = 1;

    // Organic dual-harmonic breathing (deeper & slower when dozing off or drunk!)
    const breathFreq = isSleeping ? 1.15 : drunkTier === "lifewater" ? 1.32 : drunkTier === "drunk" ? 1.52 : drunkTier === "tipsy" ? 1.76 : 1.85;
    const breath = Math.sin(t * breathFreq) * 0.68 + Math.sin(t * (breathFreq * 0.4) + 1.1) * 0.32;
    const breathAmp = isSleeping || drunkTier === "lifewater" ? 0.023 : drunkTier === "drunk" ? 0.02 : 0.017;
    animSy += breath * breathAmp;
    animSx -= breath * (breathAmp * 0.6);
    if (isSleeping) {
      animRot += Math.sin(t * 0.65) * 2.4;
    }

    // Behind-the-counter walking bob & shoulder rock (stays strictly inside bottom bleed!)
    if (life.patrolState === "walk") {
      animY += Math.sin(life.stepPhase * 2) * 3.5 - 2; // range [-5.5, +1.5]
      animRot += Math.sin(life.stepPhase) * 4.6 + life.patrolDir * 2.2;
      animSy += Math.cos(life.stepPhase * 2) * 0.03;
      animSx -= Math.cos(life.stepPhase * 2) * 0.02;
    } else if (life.patrolState === "crawl") {
      const w = Math.sin(life.stepPhase);
      animSx += w * 0.1;
      animSy -= w * 0.07;
      animY += Math.abs(w) * 3;
      animRot += w * (drunkTier === "drunk" ? 6.2 : 3.5);
    }

    // Waiting approval -> impatient waist-pivoted "tiptoe peek" double-bob!
    if (state.mood === "waiting_approval" && now >= life.nextApprovalBobAt) {
      triggerSquash(0.94, 1.09, -95, 55);
      setTimeout(() => {
        if (state.mood === "waiting_approval") triggerSquash(0.95, 1.07, -85, -55);
      }, 240);
      life.nextApprovalBobAt = now + 2600;
    }

    // Tool calling -> energetic typing upper-body groove
    if (state.mood === "tool_calling") {
      animY -= Math.abs(Math.sin(t * 10)) * 3;
      animRot += Math.sin(t * 8.5) * 2.2;
    }

    // Music groove: REAL CoreAudio energy/bass reactivity (auto-scales from calm verse to explosive chorus!),
    // with lively beat-wave fallback when audio meter isn't active yet.
    const grooveScale = Number(state.settings?.musicGrooveIntensity ?? 1.0);
    const hasLiveAudio = life.audioLive && (now - life.audioSeenAt) < 1200;
    if (state.music?.playing && grooveScale > 0.01 && state.mood !== "error" && state.mood !== "fatal" && !life.dragging) {
      const wallDamp = sideMode ? 0.55 : 1.0;
      const swayTierMult = drunkTier === "lifewater" ? 1.32 : drunkTier === "drunk" ? 1.24 : drunkTier === "tipsy" ? 1.15 : 1.0;
      const bounceTierMult = drunkTier === "lifewater" ? 0.65 : drunkTier === "drunk" ? 0.85 : drunkTier === "tipsy" ? 1.1 : 1.0;
      const g = grooveScale * wallDamp;

      if (hasLiveAudio) {
        const targetEnergy = Math.min(1, life.audioLevel * 0.62 + life.audioBass * 0.58);
        const riseAlpha = targetEnergy > life.audioEnergySmooth ? 0.28 : 0.09;
        life.audioEnergySmooth += (targetEnergy - life.audioEnergySmooth) * riseAlpha;
        const e = life.audioEnergySmooth;
        const bass = life.audioBass;

        // Faster & wider sway as the track builds toward the chorus!
        life.audioSwayPhase += dt * (2.5 + e * 4.8);
        const swayWave = Math.sin(life.audioSwayPhase);
        const bounceWave = Math.abs(Math.sin(life.audioSwayPhase * 2));

        // 0.15 quiet verse -> gentle ±2.4°; 0.5 mid -> ±6.8°; 0.85+ chorus drop -> ±11.5° + lively bounce!
        const rotAmp = (1.6 + e * 10.2 + bass * 2.2) * g * swayTierMult;
        const yAmp = (0.8 + e * 7.2 + bass * 3.8) * g * bounceTierMult;
        animRot += swayWave * rotAmp;
        animY -= Math.min(11.5, bounceWave * yAmp);
        animSx += (e * 0.042 + bass * 0.032) * (1 - bounceWave) * g;
        animSy += (e * 0.048 + bass * 0.035) * (bounceWave - 0.35) * g;

        // Real bass-driven glow aura on sprite
        const glowVal = Math.max(0, Math.min(1, (e - 0.25) * 1.15 + bass * 0.35));
        document.documentElement.style.setProperty("--audio-glow", glowVal.toFixed(2));

        // Dynamic Chorus Hype GIF escalation (strictly uses user-selected musicHypeGifs!)
        const canSwapMusicGif = state.mood.startsWith("music_") && !activeDragGif && !activeCrawlGif;
        if (canSwapMusicGif) {
          const hypePool = getMusicHypePool();
          if (life.audioHypeGif && !hypePool.includes(life.audioHypeGif)) {
            setMusicHypeGif(hypePool[0]);
          }
          if (e >= 0.56) {
            if (!life.audioHypeGif || now > life.audioHypeUntil + 4500) {
              const pick = hypePool[Math.floor(Math.random() * hypePool.length)];
              setMusicHypeGif(pick);
            }
            life.audioHypeUntil = now + 3400;
          } else if (life.audioHypeGif && e < 0.40 && now > life.audioHypeUntil) {
            setMusicHypeGif(null);
          }
        } else if (life.audioHypeGif) {
          setMusicHypeGif(null);
        }
      } else {
        // Fallback when audio tap is unavailable (e.g. preview mock or permission not granted yet)
        if (document.body.classList.contains("audio-live")) {
          document.body.classList.remove("audio-live");
        }
        const bpm = Math.min(176, Math.max(60, Number(state.music.bpm || 114)));
        const beatFreq = (bpm / 60) * Math.PI;
        const phaseLag = drunkTier === "drunk" ? 0.35 : drunkTier === "lifewater" ? 0.65 : 0;
        const swayWave = Math.sin(t * beatFreq * 0.5 - phaseLag);
        const bounce = Math.abs(Math.sin(t * beatFreq - phaseLag * 0.5));
        const vibeMult = state.music.vibe === "rock" ? 1.35 : state.music.vibe === "emo" ? 0.55 : state.music.vibe === "chill" ? 0.78 : 1.05;
        animY -= bounce * 5.8 * g * bounceTierMult * vibeMult;
        animRot += swayWave * 6.8 * g * swayTierMult * vibeMult;
        animSx += (1 - bounce) * 0.032 * g * vibeMult;
        animSy += (bounce - 0.45) * 0.038 * g * vibeMult;
        document.documentElement.style.setProperty("--audio-glow", (0.25 + bounce * 0.35).toFixed(2));
      }
    } else if (life.audioHypeGif) {
      setMusicHypeGif(null);
      document.documentElement.style.setProperty("--audio-glow", "0");
    }

    // Tiered Drunk Sway & Hiccup Micro-Bob
    if (drunkTier === "lifewater") {
      animRot += Math.sin(t * 1.65) * 5.6 + Math.sin(t * 0.75 + 0.8) * 2.2;
      if (now >= life.nextHiccupAt) {
        triggerSquash(1.11, 0.9, -72, (Math.random() - 0.5) * 110);
        if (Math.random() < 0.7) spawnParticles([Math.random() < 0.5 ? "💫" : "🫧"], 1);
        life.nextHiccupAt = now + 4500 + Math.random() * 5000;
      }
    } else if (drunkTier === "drunk") {
      animRot += Math.sin(t * 2.0) * 4.6;
      if (now >= life.nextHiccupAt) {
        triggerSquash(1.09, 0.92, -65, (Math.random() - 0.5) * 80);
        if (Math.random() < 0.55) spawnParticles(["🫧"], 1);
        life.nextHiccupAt = now + 6500 + Math.random() * 7500;
      }
    } else if (drunkTier === "tipsy" && !state.music?.playing) {
      // Subtle rosy warm lounge sway when tipsy
      animRot += Math.sin(t * 1.35) * 1.6;
    }

    // Subtle idle liveliness stretch (skipped while sleeping or tucked!)
    if (life.patrolState === "rest" && !life.dragging && !life.isTucked && !isSleeping && now >= life.nextIdleQuirkAt) {
      if (state.mood.startsWith("idle_") || state.mood.startsWith("scene_")) {
        triggerSquash(0.95, 1.06, -38);
      }
      life.nextIdleQuirkAt = now + 20000 + Math.random() * 18000;
    }

    // 5. Dragging Smooth Inertia Tilt (no artificial jitter, natural plushie inertia!)
    if (life.dragging && state.settings?.dragEffects !== false) {
      phys.sx.target = 0.94 - life.dragStretchY * 0.3;
      phys.sy.target = 1.07 + life.dragStretchY;
      phys.rot.target = life.dragTiltTarget;
      life.dragTiltTarget *= Math.pow(0.08, dt);
      life.dragStretchY *= Math.pow(0.06, dt);
    } else if (life.dragging) {
      phys.sx.target = 0.98;
      phys.sy.target = 1.02;
      phys.rot.target = 0;
    } else {
      phys.sx.target = 1;
      phys.sy.target = 1;
      phys.rot.target = gazeTilt;
    }

    // 6. Step Springs & Apply Strictly Grounded Transforms!
    const syVal = phys.y.step(dt);
    const sxVal = phys.sx.step(dt);
    const scYVal = phys.sy.step(dt);
    const rotVal = phys.rot.step(dt);
    const faceVal = phys.facing.step(dt);

    // Horizontal patrol only affects wrap in wide modes
    mainPetWrap.style.transform = wideMode
      ? `translate3d(${life.patrolX.toFixed(1)}px, 0, 0)`
      : "translate3d(0, 0, 0)";

    // CRITICAL HALF-BODY GUARD:
    // #pet-sprite has 22px bottom bleed tucked under #pet-clip's overflow:hidden horizon.
    // Clamping totalY >= -15 guarantees the flat-cut bottom edge NEVER lifts above the horizon!
    const rawY = duckOffset + syVal + animY + perkY;
    const clampedY = Math.max(-15, rawY);

    const totalRot = rotVal + animRot;
    const totalSx = sxVal * animSx * (faceVal >= 0 ? Math.max(0.15, faceVal) : Math.min(-0.15, faceVal));
    const totalSy = scYVal * animSy;

    petRig.style.transform = `translate3d(0, ${clampedY.toFixed(1)}px, 0) rotate(${totalRot.toFixed(2)}deg) scale(${totalSx.toFixed(3)}, ${totalSy.toFixed(3)})`;

    // Sync exact hit rects whenever pet moves or ducks/pops
    const sig = `${Math.round(life.patrolX / 4)}:${Math.round(duckOffset / 4)}`;
    if (sig !== lastHitSignature) {
      lastHitSignature = sig;
      reportHitRects(false);
    }

    requestAnimationFrame(updateLifeLoop);
  }

  // ===========================
  // Anti-Sedentary Full-Body Chibi Wiggle Mode
  // ===========================
  function setWiggleActive(active, message) {
    if (active) {
      wiggleText.textContent = message || "坐太久啦！醺儿沿着底边蠕动提醒——快起身喝水拉伸！";
      wiggleSprite.src = `/assets/gifs/${pickWiggleGif()}`;
      stage.classList.add("hidden");
      wiggleOverlay.classList.remove("hidden");
      postBridge({ type: "setWiggle", active: true });
      wiggleX = 40;
      wiggleDir = 1;
      wigglePhase = 0;
      startWiggleLoop();
    } else {
      cancelAnimationFrame(wiggleRaf);
      wiggleRaf = null;
      wiggleOverlay.classList.add("hidden");
      stage.classList.remove("hidden");
      postBridge({ type: "setWiggle", active: false });
      reportHitRects(true);
    }
  }

  function startWiggleLoop() {
    cancelAnimationFrame(wiggleRaf);
    const step = () => {
      const vw = window.innerWidth || 1200;
      const rw = wiggleRunner.offsetWidth || 260;
      wigglePhase += 0.08;
      wiggleX += wiggleDir * 3.4;
      if (wiggleX > vw - rw - 24) {
        wiggleX = vw - rw - 24;
        wiggleDir = -1;
      } else if (wiggleX < 24) {
        wiggleX = 24;
        wiggleDir = 1;
      }
      // Strictly grounded crawl along the window/screen bottom rim — NEVER floating in mid-air!
      const squishX = 1 + Math.sin(wigglePhase * 2.2) * 0.11;
      const squishY = 1 - Math.sin(wigglePhase * 2.2) * 0.07;
      wiggleRunner.style.transform = `translate3d(${wiggleX.toFixed(1)}px, 0, 0)`;
      wiggleSprite.style.transform = `scaleX(${(wiggleDir * squishX).toFixed(3)}) scaleY(${squishY.toFixed(3)})`;
      reportHitRects(false);
      wiggleRaf = requestAnimationFrame(step);
    };
    wiggleRaf = requestAnimationFrame(step);
  }

  // ===========================
  // Pixel-Accurate Hit Rects (Strictly Visible Clipped Area!)
  // ===========================
  function reportHitRects(force) {
    const now = performance.now();
    if (!force && now - lastHitReport < 85) return;
    lastHitReport = now;

    const rects = [];

    // 1. Visible clipped slice of the pet (when tucked behind bottom/right bezel, empty space stays 100% click-through!)
    if (!state.wiggleActive) {
      const vis = getVisiblePetRect();
      if (vis) {
        rects.push({
          x: Math.round(Math.max(0, vis.left - 6)),
          y: Math.round(Math.max(0, vis.top - 6)),
          w: Math.round(vis.width + 12),
          h: Math.round(vis.height + 12)
        });
      }
    }

    // 2. Other interactive UI elements
    const selectors = [
      "#bar-ledge",
      "#bubble:not(.hidden)",
      "#music-pill:not(.hidden)",
      "#timer-pill:not(.hidden)",
      "#jump-pill:not(.hidden)",
      "#chat-bar:not(.hidden)",
      "#ethanol-card:not(.hidden)",
      "#dance-tv:not(.hidden)",
      "#clones-bar .clone-item",
      "#context-menu:not(.hidden)",
      "#wiggle-overlay:not(.hidden) #wiggle-runner"
    ];
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect();
        if (r.width > 2 && r.height > 2 && r.right > 0 && r.left < window.innerWidth) {
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.pointerEvents === "none" || Number(cs.opacity) < 0.05) continue;
          rects.push({
            x: Math.round(Math.max(0, r.left - 4)),
            y: Math.round(Math.max(0, r.top - 4)),
            w: Math.round(r.width + 8),
            h: Math.round(r.height + 8)
          });
        }
      }
    }
    postBridge({ type: "hitRects", rects });
  }

  // ===========================
  // Native Swift Host Callbacks
  // ===========================
  window.__fanHostUpdate = (info) => {
    if (!info) return;
    const prevMode = state.effectiveMode;
    state.effectiveMode = info.effectiveMode || state.effectiveMode;
    state.anchorMode = info.anchorMode || state.anchorMode;
    state.fullscreenPolicy = info.fullscreenPolicy || state.fullscreenPolicy;
    if (typeof info.hasSupport === "boolean") state.hasSupport = info.hasSupport;
    if (info.surface) state.surface = info.surface;

    document.body.classList.remove(
      "mode-focused_bar",
      "mode-kitty_bar",
      "mode-edge_right",
      "mode-fullscreen_bottom_peek",
      "mode-fullscreen_side_peek",
      "mode-fullscreen_hidden",
      "mode-dock_bottom",
      "mode-free",
      "mode-wiggle_break"
    );
    document.body.classList.add(`mode-${state.effectiveMode}`);

    for (const btn of contextMenu.querySelectorAll("button[data-mode]")) {
      btn.classList.toggle("active", btn.dataset.mode === state.anchorMode);
    }
    for (const btn of contextMenu.querySelectorAll("button[data-fs]")) {
      btn.classList.toggle("active", btn.dataset.fs === state.fullscreenPolicy);
    }

    if (prevMode !== state.effectiveMode) {
      if (!canCrawlOnSupport() && life.patrolState === "crawl") {
        life.patrolState = "rest";
        setCrawlGif(null);
      }
      applySprite(activeDragGif || activeCrawlGif || state.gif || "fan_33.gif");
      triggerSquash(1.06, 0.95, -40);
      if (state.effectiveMode === "fullscreen_bottom_peek" || state.effectiveMode === "fullscreen_side_peek") {
        // Brief friendly peek when entering fullscreen, then smoothly tuck into bezel!
        summonPeekPopout(1300);
      }
    }

    setTimeout(() => reportHitRects(true), 70);
  };

  let hudHoverTimer = null;

  function hideHudNow() {
    clearTimeout(hudHoverTimer);
    hudHoverTimer = null;
    document.body.classList.remove("show-hud");
  }

  window.__fanCursor = (x, y, vx, vy, inside) => {
    life.cursorX = x;
    life.cursorY = y;
    life.cursorVx = vx;
    life.cursorVy = vy;
    life.cursorInside = Boolean(inside);
    life.cursorSeenAt = performance.now();

    // Derive true hover state from native macOS cursor (never gets stuck when ignoresMouseEvents flips!)
    let overPet = false;
    if (life.cursorInside && !state.wiggleActive) {
      const vis = getVisiblePetRect();
      if (vis && x >= vis.left && x <= vis.right && y >= vis.top && y <= vis.bottom) {
        overPet = true;
      }
    }
    life.isHovered = overPet;

    if (overPet && !life.dragging && contextMenu.classList.contains("hidden")) {
      if (!document.body.classList.contains("show-hud") && !hudHoverTimer) {
        hudHoverTimer = setTimeout(() => {
          hudHoverTimer = null;
          if (life.isHovered && !life.dragging && contextMenu.classList.contains("hidden")) {
            document.body.classList.add("show-hud");
          }
        }, 650);
      }
    } else {
      hideHudNow();
    }
  };

  window.__fanFocusChanged = () => {
    // Settle quietly onto the newly focused dialog without distracting movement
    if (life.patrolState === "crawl") {
      life.patrolState = "rest";
      setCrawlGif(null);
    }
    life.nextPatrolAt = Math.max(life.nextPatrolAt, performance.now() + 20000);
  };

  window.__fanDragStart = () => {
    hideHudNow();
    life.dragging = true;
    life.dragStartPatrolX = life.patrolX;
    document.body.classList.add("is-dragging");
    if (state.settings?.dragEffects !== false) {
      const tier = state.drunkTier || (state.bac >= 90 ? "lifewater" : state.bac >= 70 ? "drunk" : state.bac >= 35 ? "tipsy" : "sober");
      let dragPool = DRAG_GIFS;
      let dragLines = DRAG_LINES;
      if (tier === "lifewater" || tier === "drunk") {
        dragPool = ["fan_46.gif", "fan_37.gif"];
        dragLines = [
          "呜哇——达令别晃了，万魔殿都在转圈圈了…嗝…",
          "放我下来啦亲爱的…再晃我真要吐出灵魂了…",
          "唔…达令拎着喝醉的恶魔甩来甩去，太过分咯…"
        ];
      } else if (tier === "tipsy") {
        dragPool = ["fan_49.gif", "fan_35.gif"];
        dragLines = [
          "嘿嘿～被达令拎起来飘呀飘的，好晕好开心♪",
          "慢点嘛亲爱的，我可是喝醉也能走直线的…大概～",
          "带微醺的我私奔去哪个窗口呀，达令？🍷"
        ];
      }
      setDragGif(dragPool[Math.floor(Math.random() * dragPool.length)]);
      triggerSquash(0.94, 1.07, -45);
      const now = performance.now();
      if (now - life.lastDragBubbleAt > 10000 && state.settings?.bubblesEnabled !== false) {
        life.lastDragBubbleAt = now;
        showBubble(dragLines[Math.floor(Math.random() * dragLines.length)], tier === "drunk" || tier === "lifewater" ? "drunk" : "normal", 2200);
      }
    }
  };

  window.__fanSlideOnBar = (dx) => {
    const maxLeft = maxPatrolLeftPx();
    const base = typeof life.dragStartPatrolX === "number" ? life.dragStartPatrolX : life.patrolX;
    const next = Math.min(0, Math.max(-maxLeft, base + dx));
    life.patrolX = next;
    life.patrolTargetX = next;
    life.patrolState = "rest";
    if (Math.abs(dx) > 4) {
      phys.facing.target = dx < 0 ? 1 : -1;
    }
  };

  window.__fanSnapRatio = (ratio) => {
    const r = Math.min(1, Math.max(0, Number(ratio)));
    const apply = () => {
      const maxLeft = maxPatrolLeftPx();
      const target = -Math.round((1 - r) * maxLeft);
      life.patrolX = target;
      life.patrolTargetX = target;
      life.patrolState = "rest";
    };
    apply();
    // Re-apply once layout width finishes resizing after mode switch
    setTimeout(apply, 90);
  };

  window.__fanSnapToast = (msg) => {
    if (!msg || state.settings?.bubblesEnabled === false) return;
    showBubble(String(msg), "normal", 2800);
  };

  window.__fanDragVel = (vx, vy) => {
    life.dragging = true;
    if (state.settings?.dragEffects === false) return;
    const v = isSideWallMode() ? -vy : vx;
    const targetTilt = Math.max(-18, Math.min(18, -v * 0.02));
    life.dragTiltTarget = life.dragTiltTarget * 0.55 + targetTilt * 0.45;
    life.dragStretchY = Math.max(-0.04, Math.min(0.06, vy * 0.0001));

    const speed = Math.hypot(vx, vy);
    const now = performance.now();
    if (speed > 420 && now - life.lastDragParticleAt > 240) {
      life.lastDragParticleAt = now;
      spawnParticles(["✨"], 1);
    }
  };

  window.__fanDragEnd = () => {
    life.dragging = false;
    life.dragTiltTarget = 0;
    life.dragStretchY = 0;
    document.body.classList.remove("is-dragging");
    setDragGif(null);
    if (state.settings?.dragEffects !== false) {
      triggerSquash(1.14, 0.88, -55);
      spawnParticles(["✨"], 2);
    }
  };

  // ===========================
  // Hover, Drag, Poke Combo & Menu
  // ===========================
  mainPetWrap.addEventListener("pointerenter", () => {
    life.isHovered = true;
    if (isAutoTuckMode()) {
      triggerSquash(1.05, 0.96, -40);
    }
    reportHitRects(true);
  });

  mainPetWrap.addEventListener("pointerleave", () => {
    life.isHovered = false;
    hideHudNow();
    reportHitRects(true);
  });

  let pointerDown = false;
  let moved = false;
  let downX = 0;
  let downY = 0;

  function attachPetInteraction(el) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      hideMenu();
      hideHudNow();
      pointerDown = true;
      moved = false;
      downX = e.screenX;
      downY = e.screenY;
      phys.sx.val = 1.08;
      phys.sy.val = 0.92;
      el.setPointerCapture(e.pointerId);
    });

    el.addEventListener("pointermove", (e) => {
      if (!pointerDown) return;
      const dist = Math.hypot(e.screenX - downX, e.screenY - downY);
      if (!moved && dist > 6) {
        moved = true;
        life.dragging = true;
        postBridge({ type: "dragStart" });
      }
      if (moved) {
        postBridge({ type: "dragMove" });
      }
    });

    el.addEventListener("pointerup", () => {
      if (!pointerDown) return;
      pointerDown = false;
      if (moved) {
        postBridge({ type: "dragEnd" });
      } else {
        handlePetClick();
      }
    });

    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      hideHudNow();
      hideMenu();
      summonPeekPopout(4000);
      if (window.webkit?.messageHandlers?.fanBridge) {
        postBridge({ type: "showContextMenu" });
        return;
      }
      // Browser preview fallback
      const menuW = 204;
      const menuH = Math.min(340, window.innerHeight - 16);
      const x = Math.min(Math.max(8, e.clientX - menuW + 20), Math.max(8, window.innerWidth - menuW - 8));
      const y = Math.min(Math.max(8, e.clientY - menuH + 20), Math.max(8, window.innerHeight - menuH - 8));
      contextMenu.style.left = `${x}px`;
      contextMenu.style.top = `${y}px`;
      contextMenu.classList.remove("hidden");
      reportHitRects(true);
    });
  }

  attachPetInteraction(petRig);
  attachPetInteraction(barLedge);

  // Hover Head-Pat Gesture ("摸头杀"): gently rubbing mouse across her head without clicking!
  petRig.addEventListener("pointermove", (e) => {
    if (pointerDown || life.dragging || state.wiggleActive) return;
    const now = performance.now();
    if (now < life.patCooldownUntil) return;
    const r = petRig.getBoundingClientRect();
    // Top 48% of her body = head & horns zone (for side wall, left 48% is head!)
    const inHeadZone = isSideWallMode()
      ? (e.clientX <= r.left + r.width * 0.52)
      : (e.clientY <= r.top + r.height * 0.48);
    if (!inHeadZone) return;

    const axisPos = isSideWallMode() ? e.clientY : e.clientX;
    const delta = axisPos - life.patLastX;
    if (Math.abs(delta) >= 12) {
      const dir = delta > 0 ? 1 : -1;
      life.patLastX = axisPos;
      if (life.patLastDir !== 0 && dir !== life.patLastDir) {
        life.patStrokes = life.patStrokes.filter((ts) => now - ts < 1600);
        life.patStrokes.push(now);
        // Subtle happy micro-squish on each gentle stroke!
        phys.sx.val = 1.05;
        phys.sy.val = 0.96;
        if (life.patStrokes.length >= 3) {
          life.patStrokes = [];
          life.patCooldownUntil = now + 4500;
          triggerSquash(1.11, 0.9, -65, 50);
          spawnParticles(["💗", "✨", "🌸"], 5);
          postEvent("headpat");
        }
      }
      life.patLastDir = dir;
    }
  });

  function triggerJumpFocus() {
    const target = state.jumpTarget;
    if (!target) return false;
    state.jumpTarget = null;
    if (jumpPill) jumpPill.classList.add("hidden");
    document.body.classList.remove("has-jump-target");
    triggerSquash(0.92, 1.12, -90, 45);
    spawnParticles(["⚡", "✨", "🍷"], 5);
    // Tell Swift to focus & raise the exact window immediately, and tell daemon to focus Herdr pane if any
    postBridge({ type: "focusWindow", target });
    fetch("/jump/focus", { method: "POST" }).catch(() => {});
    reportHitRects(true);
    return true;
  }

  if (jumpPill) {
    jumpPill.addEventListener("click", (e) => {
      if (e.target === btnJumpDismiss) return;
      e.stopPropagation();
      triggerJumpFocus();
    });
  }
  if (btnJumpDismiss) {
    btnJumpDismiss.addEventListener("click", (e) => {
      e.stopPropagation();
      state.jumpTarget = null;
      if (jumpPill) jumpPill.classList.add("hidden");
      document.body.classList.remove("has-jump-target");
      fetch("/jump/clear", { method: "POST" }).catch(() => {});
      reportHitRects(true);
    });
  }

  function handlePetClick() {
    const now = performance.now();

    // If a task/agent just finished or requested approval in another window, 1-click jumps straight there!
    if (state.jumpTarget && (now - life.lastClickAt >= 380)) {
      life.lastClickAt = now;
      triggerJumpFocus();
      return;
    }

    life.pokeTimes = life.pokeTimes.filter((ts) => now - ts < 2200);
    life.pokeTimes.push(now);

    summonPeekPopout(4600);

    // Rapid 4+ pokes -> dizzy flustered combo!
    if (life.pokeTimes.length >= 4) {
      life.pokeTimes = [];
      triggerSquash(1.2, 0.82, -100, 190);
      spawnParticles(["💫", "💢", "🍷", "✨"], 7);
      postEvent("poke_combo");
      return;
    }

    // Fast double-click -> cute Peekaboo dive-down & pop-up cheers! (NO severed 360° spin!)
    if (now - life.lastClickAt < 380) {
      life.lastClickAt = 0;
      triggerPeekaboo(240);
      postEvent("pet", { doubleClick: true });
      return;
    }

    life.lastClickAt = now;
    triggerSquash(1.15, 0.87, -95, (Math.random() - 0.5) * 90);
    spawnParticles(["💗", "✨"], 4);
    postEvent("pet");
  }

  function hideMenu() {
    if (!contextMenu.classList.contains("hidden")) {
      contextMenu.classList.add("hidden");
      reportHitRects(true);
    }
  }

  document.addEventListener("pointerdown", (e) => {
    if (!contextMenu.contains(e.target)) hideMenu();
  });

  contextMenu.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const action = btn.dataset.action;
    const mode = btn.dataset.mode;
    const fs = btn.dataset.fs;
    hideMenu();
    if (action === "drink") postEvent("drink");
    else if (action === "ethanol") postEvent("ethanol_shot");
    else if (action === "sober") postEvent("sober_up");
    else if (action === "chat_random") {
      summonPeekPopout(5600);
      fetch("/llm/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      }).catch(() => {});
    }
    else if (action === "wiggle") postEvent("wiggle_break");
    else if (action === "dance_tv") postEvent("dance_tv");
    else if (action === "crawl_toggle") {
      life.wigglePatrol = !life.wigglePatrol;
      fetch("/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wigglePatrol: life.wigglePatrol })
      }).catch(() => {});
      if (!life.wigglePatrol) {
        life.patrolState = "rest";
        setCrawlGif(null);
        showBubble("💤 已暂停自动蠕动爬行～", "normal", 3000);
      } else {
        life.nextPatrolAt = performance.now() + 300;
        showBubble("🐛 醺儿开始在你的对话框上蠕动巡逻！", "success", 3400);
      }
    }
    else if (action === "open_settings") postBridge({ type: "openSettings" });
    else if (action === "music_toggle") postEvent("music_toggle");
    else if (action === "music_next") controlMusic("next");
    else if (mode) postBridge({ type: "setMode", mode });
    else if (fs) postBridge({ type: "setFullscreenPolicy", policy: fs });
  });

  function controlMusic(action) {
    fetch("/music/control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action })
    }).catch(() => {});
  }

  btnMusicPlay.addEventListener("click", (e) => {
    e.stopPropagation();
    controlMusic("playpause");
  });

  btnMusicNext.addEventListener("click", (e) => {
    e.stopPropagation();
    controlMusic("next");
  });

  if (btnTimerCancel) {
    btnTimerCancel.addEventListener("click", (e) => {
      e.stopPropagation();
      fetch("/timer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" })
      }).catch(() => {});
    });
  }

  setInterval(() => {
    if (state.wiggleActive || life.isTucked) return;
    if (state.mood === "afk_sleep") {
      spawnParticles(["💤"], 1);
      return;
    }
    if (state.music?.playing) {
      const notes = state.music.vibe === "chill" ? ["🎵", "🍷"] : ["🎵", "🎶"];
      spawnParticles([notes[Math.floor(Math.random() * notes.length)]], 1);
    }
  }, 4200);

  bubble.addEventListener("click", () => {
    bubble.classList.add("hidden");
    bubbleVisible = false;
    reportHitRects(true);
  });

  ethanolCard.addEventListener("click", () => {
    const file = ethanolCard.dataset.file || "fan_62.jpg";
    ethanolCard.classList.add("hidden");
    reportHitRects(true);
    if (file === "fan_62.jpg" && state.bac >= 85) {
      postEvent("sober_up");
      spawnParticles(["💧", "✨"], 5);
    } else {
      postEvent("ethanol_dismiss");
      spawnParticles(["✨", "🍷"], 4);
    }
  });

  if (danceTv) {
    danceTv.addEventListener("click", () => closeDanceTv());
  }
  if (btnDanceClose) {
    btnDanceClose.addEventListener("click", (e) => {
      e.stopPropagation();
      closeDanceTv();
    });
  }

  btnWiggleDrink.addEventListener("click", () => {
    postEvent("wiggle_dismiss", { action: "drink" });
  });

  btnWiggleSnooze.addEventListener("click", () => {
    postEvent("wiggle_dismiss", { action: "snooze" });
  });

  wiggleSprite.addEventListener("click", () => {
    postEvent("wiggle_dismiss", { action: "drink" });
  });

  let chatOpen = false;

  function openChatBar() {
    if (!chatBar || !chatInput) return;
    hideMenu();
    hideHudNow();
    chatOpen = true;
    chatBar.classList.remove("hidden");
    summonPeekPopout(30000);
    syncOverlayPlacement();
    requestAnimationFrame(() => {
      syncOverlayPlacement();
      reportHitRects(true);
    });
    setTimeout(() => {
      chatInput.focus();
      chatInput.select();
    }, 30);
  }

  function closeChatBar(restoreFocus = true) {
    if (!chatBar || !chatOpen) return;
    chatOpen = false;
    chatBar.classList.add("hidden");
    if (chatInput) chatInput.blur();
    syncOverlayPlacement();
    reportHitRects(true);
    postBridge({ type: "chatClose", restoreFocus });
  }

  window.__fanOpenChat = () => openChatBar();
  window.__fanCloseChat = () => closeChatBar(false);

  if (chatBar && chatInput) {
    chatBar.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      chatInput.value = "";
      if (!text) {
        closeChatBar(true);
        return;
      }
      // Close input bar immediately and return focus smoothly (unless tool focuses another window)
      closeChatBar(true);
      showBubble("🍷 达令稍等一下哦，醺儿这就回你♪", "normal", 6000);
      try {
        const res = await fetch("/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text })
        });
        const data = await res.json();
        if (!data?.ok) {
          showBubble(data?.error ? `⚠️ ${data.error}` : "唔，脑子喝迷糊了一下，达令再说一遍嘛～", "normal", 3800);
        }
      } catch {
        showBubble("唔，刚刚走神没听清，亲爱的再说一句嘛～", "normal", 3600);
      }
    });

    chatInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        chatInput.value = "";
        closeChatBar(true);
      }
    });
  }

  // WebSocket live connection to local daemon
  function connectWS() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "snapshot" && msg.state) {
          applyState(msg.state);
        } else if (msg.type === "bubble") {
          showBubble(msg.text, msg.tone || "normal", msg.durationMs || 5200);
        } else if (msg.type === "timer_done") {
          summonPeekPopout(7500);
          triggerSquash(1.16, 0.86, -90);
          spawnParticles(["🔔", "✨", "🍷"], 6);
          postBridge({ type: "playSound", name: "Glass" });
        } else if (msg.type === "dance_tv") {
          openDanceTv(msg.durationMs || 14000);
        } else if (msg.type === "open_window") {
          if (msg.window === "roulette") postBridge({ type: "openRoulette" });
          else if (msg.window === "gallery") postBridge({ type: "openGallery" });
        } else if (msg.type === "focus_window" && msg.target) {
          postBridge({ type: "focusWindow", target: msg.target });
        }
      } catch {
        // ignore malformed frames
      }
    };
    ws.onclose = () => {
      setTimeout(connectWS, 1200);
    };
    ws.onerror = () => {
      ws.close();
    };
  }

  window.addEventListener("resize", () => {
    syncOverlayPlacement();
    reportHitRects(true);
  });
  setInterval(() => {
    syncOverlayPlacement();
    reportHitRects(true);
  }, 600);

  connectWS();
  requestAnimationFrame(updateLifeLoop);
})();
