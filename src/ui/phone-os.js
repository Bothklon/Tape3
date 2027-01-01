/**
 * Layer 3: Phone OS 85% Bottom Sheet (Home 5 SVG Apps, Gallery, Chat, Phone stub, E-Report stub).
 * Top 15% remains translucent so the morgue scene stays visible and tappable to lower the phone.
 */

import { iconSvg } from "./icons.js";

export function createPhoneOs({ mountEl, store, scene, foley, caseData, showToast }) {
  const root = document.createElement("section");
  root.className = "phone-os-layer";
  root.setAttribute("aria-label", "หน้าจอมือถือ");

  root.innerHTML = `
    <button type="button" class="phone-peek-area" data-action="lower-phone" aria-label="วางมือถือลง">
      แตะขอบบนเพื่อวางมือถือ
    </button>

    <div class="phone-sheet" data-el="sheet">
      <header class="phone-status-bar">
        <span data-el="clock">02:14</span>
        <span class="phone-status-right">
          <span>5G</span>
          <span>84%</span>
          ${iconSvg("battery", 20)}
        </span>
      </header>

      <main class="phone-app-viewport" data-el="viewport"></main>

      <footer class="phone-home-bar-wrap">
        <button type="button" class="phone-home-bar-btn" data-action="home-bar" aria-label="ปัดลงหรือแตะเพื่อวางมือถือ">
          <span class="phone-home-bar-pill"></span>
        </button>
      </footer>
    </div>

    <!-- Fullscreen Photo Viewer Modal (On-Demand Render + destroy(true) on close) -->
    <div class="modal-overlay is-hidden" data-el="photo-viewer">
      <div class="app-nav-bar">
        <button type="button" class="app-back-btn" data-action="close-viewer">
          ${iconSvg("back", 18)} ปิดรูป
        </button>
        <span data-el="viewer-title">รายละเอียดภาพ</span>
      </div>
      <div class="viewer-stage">
        <img class="viewer-img" data-el="viewer-img" alt="ภาพหลักฐาน" />
      </div>
      <div class="viewer-footer">
        <div data-el="viewer-meta"></div>
        <button type="button" class="viewer-live-btn" data-action="play-live" hidden>
          ${iconSvg("livePhoto", 18)} กดค้างเล่น Live Photo (1.5 วิ)
        </button>
      </div>
    </div>

    <!-- Chat Photo Picker Modal -->
    <div class="modal-overlay is-hidden" data-el="photo-picker">
      <div class="app-nav-bar">
        <button type="button" class="app-back-btn" data-action="close-picker">
          ${iconSvg("back", 18)} ยกเลิก
        </button>
        <span>เลือกรูปส่งเข้าแชท</span>
      </div>
      <div class="phone-app-viewport" data-el="picker-grid"></div>
    </div>
  `;

  mountEl.appendChild(root);

  const clockEl = root.querySelector('[data-el="clock"]');
  const viewport = root.querySelector('[data-el="viewport"]');
  const sheet = root.querySelector('[data-el="sheet"]');

  const viewerModal = root.querySelector('[data-el="photo-viewer"]');
  const viewerImg = root.querySelector('[data-el="viewer-img"]');
  const viewerTitle = root.querySelector('[data-el="viewer-title"]');
  const viewerMeta = root.querySelector('[data-el="viewer-meta"]');
  const btnPlayLive = root.querySelector('[data-action="play-live"]');

  const pickerModal = root.querySelector('[data-el="photo-picker"]');
  const pickerGrid = root.querySelector('[data-el="picker-grid"]');

  let activePreviewHandle = null;
  let liveTimer = null;
  let pendingJuiceAnim = null;

  function lowerPhone() {
    foley.play("phone_lower");
    closeViewer();
    closePicker();
    store.setState((s) => ({
      ...s,
      viewMode: "autopsy",
    }));
  }

  root.querySelector('[data-action="lower-phone"]').addEventListener("click", lowerPhone);
  root.querySelector('[data-action="home-bar"]').addEventListener("click", lowerPhone);

  // Swipe down on sheet home bar to lower phone
  let swipeStartY = null;
  sheet.querySelector(".phone-home-bar-wrap").addEventListener("pointerdown", (e) => {
    swipeStartY = e.clientY;
  });
  sheet.querySelector(".phone-home-bar-wrap").addEventListener("pointerup", (e) => {
    if (swipeStartY !== null && e.clientY - swipeStartY > 24) {
      lowerPhone();
    }
    swipeStartY = null;
  });

  function openApp(appId) {
    foley.play("tap");
    if (appId === "camera") {
      store.setState((s) => ({
        ...s,
        viewMode: "camera",
        activeApp: "camera",
      }));
      return;
    }
    store.setState((s) => ({
      ...s,
      viewMode: "phone",
      activeApp: appId,
    }));
  }

  function closeViewer() {
    if (liveTimer) {
      clearTimeout(liveTimer);
      liveTimer = null;
    }
    viewerImg.classList.remove("is-live-playing");
    viewerImg.removeAttribute("src");
    if (activePreviewHandle) {
      activePreviewHandle.destroy();
      activePreviewHandle = null;
    }
    viewerModal.classList.add("is-hidden");
  }

  function openViewer(photo) {
    closeViewer();
    activePreviewHandle = scene.captureFullPreview(photo);
    viewerImg.src = activePreviewHandle.dataUrl;
    viewerTitle.textContent = `${photo.mode} • ${photo.zoom}${photo.facing === "front" ? " • กล้องหน้า" : ""}`;
    const hsMeta = caseData?.hotspots?.find((h) => h.id === photo.hotspotId);
    viewerMeta.textContent = photo.hotspotId
      ? `จุดตรวจ: ${hsMeta?.label || photo.hotspotId} (${photo.hotspotId}) • เวลา ${photo.capturedAtClock}`
      : `ไม่พบจุดตรวจ (hotspotId: null) • เวลา ${photo.capturedAtClock}`;
    btnPlayLive.hidden = !photo.isLive;
    viewerModal.classList.remove("is-hidden");
  }

  function stopLivePlayback() {
    if (liveTimer) {
      clearTimeout(liveTimer);
      liveTimer = null;
    }
    viewerImg.classList.remove("is-live-playing");
  }

  function startLivePlayback(e) {
    if (btnPlayLive.hidden) return;
    e.preventDefault();
    stopLivePlayback();
    // Press-and-hold Live Photo: runs 1.5s while held, stops immediately on release
    requestAnimationFrame(() => {
      viewerImg.classList.add("is-live-playing");
    });
    foley.play("tap");
    liveTimer = setTimeout(() => {
      viewerImg.classList.remove("is-live-playing");
      liveTimer = null;
    }, 1500);
  }

  btnPlayLive.addEventListener("pointerdown", startLivePlayback);
  btnPlayLive.addEventListener("pointerup", stopLivePlayback);
  btnPlayLive.addEventListener("pointercancel", stopLivePlayback);
  btnPlayLive.addEventListener("pointerleave", stopLivePlayback);
  root.querySelector('[data-action="close-viewer"]').addEventListener("click", () => {
    foley.play("tap");
    closeViewer();
  });

  function closePicker() {
    pickerModal.classList.add("is-hidden");
    pickerGrid.innerHTML = "";
  }

  root.querySelector('[data-action="close-picker"]').addEventListener("click", () => {
    foley.play("tap");
    closePicker();
  });

  function openPhotoPicker(chatId) {
    const photos = store.state.photos || [];
    pickerGrid.innerHTML = "";
    if (!photos.length) {
      pickerGrid.innerHTML = `<div class="stub-card"><p>ยังไม่มีภาพในคลัง กรุณาเปิดกล้องถ่ายรูปก่อน</p></div>`;
      pickerModal.classList.remove("is-hidden");
      return;
    }

    const grid = document.createElement("div");
    grid.className = "gallery-grid";

    for (const photo of [...photos].reverse()) {
      const card = buildPhotoCard(photo, () => {
        const res = store.sendPhotoToChat(chatId, photo.id, caseData);
        closePicker();
        if (res.ok) {
          foley.play("chat_send");
          const replySfx = res.juice?.sfx || "chat_receive";
          setTimeout(() => foley.play(replySfx), 150);
          if (res.juice?.anim) {
            pendingJuiceAnim = res.juice.anim;
          }
          showToast("ส่งภาพเข้าแชทแล้ว");
        }
      });
      grid.appendChild(card);
    }

    pickerGrid.appendChild(grid);
    pickerModal.classList.remove("is-hidden");
  }

  function buildPhotoCard(photo, onSelect) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "gallery-card";

    const thumb = scene.renderThumbnailCanvas(photo, 160, 214);
    thumb.className = "gallery-thumb-canvas";
    card.appendChild(thumb);

    const tags = document.createElement("div");
    tags.className = "gallery-tags";
    tags.innerHTML = `
      <span class="photo-tag ${photo.mode === "UV" ? "is-uv" : ""}">${photo.mode}</span>
      <span class="photo-tag">${photo.zoom}</span>
      ${photo.isLive ? `<span class="photo-tag is-live">LIVE</span>` : ""}
    `;
    card.appendChild(tags);

    const meta = document.createElement("div");
    meta.className = "gallery-card-meta";
    const hsMeta = caseData?.hotspots?.find((h) => h.id === photo.hotspotId);
    meta.textContent = photo.hotspotId ? hsMeta?.label || photo.hotspotId : photo.facing === "front" ? "กล้องหน้า" : "ภาพทั่วไป";
    card.appendChild(meta);

    card.addEventListener("click", onSelect);
    return card;
  }

  function renderHome(state) {
    const photoCount = state.photos?.length || 0;
    const apps = [
      { id: "camera", label: "กล้อง", icon: "camera", badge: 0 },
      { id: "gallery", label: "คลังรูป", icon: "gallery", badge: photoCount },
      { id: "chat", label: "แชท", icon: "chat", badge: 0 },
      { id: "phone", label: "โทรศัพท์", icon: "phone", badge: 0 },
      { id: "ereport", label: "E-Report", icon: "ereport", badge: 0 },
    ];

    viewport.innerHTML = `
      <div class="phone-home-header">
        <h2 class="phone-home-title">TAPE 3 OS</h2>
        <p class="phone-home-sub">เวรดึก ห้องชันสูตร • เคสทดสอบ Phase 1</p>
      </div>
      <div class="phone-app-grid" data-el="app-grid"></div>
    `;

    const grid = viewport.querySelector('[data-el="app-grid"]');
    for (const app of apps) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "phone-app-tile";
      btn.innerHTML = `
        <span class="phone-app-icon-box">
          ${iconSvg(app.icon, 24)}
          ${app.badge > 0 ? `<span class="app-badge-count">${app.badge}</span>` : ""}
        </span>
        <span>${app.label}</span>
      `;
      btn.addEventListener("click", () => openApp(app.id));
      grid.appendChild(btn);
    }
  }

  function renderGallery(state) {
    viewport.innerHTML = `
      <div class="app-nav-bar">
        <button type="button" class="app-back-btn" data-action="go-home">${iconSvg("back", 18)} โฮม</button>
        <h2 class="app-nav-title">คลังรูป (${state.photos.length}/60)</h2>
      </div>
    `;
    viewport.querySelector('[data-action="go-home"]').addEventListener("click", () => openApp("home"));

    if (!state.photos.length) {
      const empty = document.createElement("div");
      empty.className = "stub-card";
      empty.innerHTML = `<p>ยังไม่มีภาพในคลัง เปิดแอพกล้องเพื่อถ่ายหลักฐาน</p>`;
      viewport.appendChild(empty);
      return;
    }

    const grid = document.createElement("div");
    grid.className = "gallery-grid";
    for (const photo of [...state.photos].reverse()) {
      grid.appendChild(buildPhotoCard(photo, () => openViewer(photo)));
    }
    viewport.appendChild(grid);
  }

  function renderChat(state) {
    const thread = caseData?.chats?.[0] || { id: "chat_test", name: "เวรนิติเวช", initialMessages: [] };
    const chatId = thread.id;
    const savedMsgs = state.chatMessages?.[chatId] || [];
    const allMsgs = [...(thread.initialMessages || []), ...savedMsgs];

    viewport.innerHTML = `
      <div class="chat-wrap">
        <div class="app-nav-bar">
          <button type="button" class="app-back-btn" data-action="go-home">${iconSvg("back", 18)} โฮม</button>
          <h2 class="app-nav-title">${thread.name}</h2>
        </div>
        <div class="chat-messages" data-el="msg-list"></div>
        <div class="chat-composer">
          <button type="button" class="chat-attach-btn" data-action="attach-photo">
            ${iconSvg("attach", 18)} แนบรูปจากคลังส่งตรวจ
          </button>
        </div>
      </div>
    `;

    viewport.querySelector('[data-action="go-home"]').addEventListener("click", () => openApp("home"));
    viewport.querySelector('[data-action="attach-photo"]').addEventListener("click", () => {
      foley.play("tap");
      openPhotoPicker(chatId);
    });

    const msgList = viewport.querySelector('[data-el="msg-list"]');
    for (const m of allMsgs) {
      const bubble = document.createElement("div");
      bubble.className = `chat-bubble ${m.sender === "player" ? "is-player" : "is-bot"}`;
      bubble.textContent = m.text;

      if (m.photoId) {
        const photo = state.photos.find((p) => p.id === m.photoId);
        if (photo) {
          const thumbWrap = document.createElement("div");
          thumbWrap.className = "chat-thumb-inline";
          const c = scene.renderThumbnailCanvas(photo, 120, 160);
          c.style.width = "100%";
          c.style.display = "block";
          thumbWrap.appendChild(c);
          bubble.appendChild(thumbWrap);
        }
      }

      const clk = document.createElement("span");
      clk.className = "chat-bubble-clock";
      clk.textContent = m.clock || state.fakeClock;
      bubble.appendChild(clk);
      msgList.appendChild(bubble);
    }
    if (pendingJuiceAnim && msgList.lastElementChild) {
      const animName = pendingJuiceAnim;
      pendingJuiceAnim = null;
      const cls =
        animName === "shake"
          ? "is-juice-shake"
          : animName === "popup_open"
            ? "is-juice-pop"
            : "is-juice-bounce";
      const targetEl = msgList.lastElementChild;
      targetEl.classList.add(cls);
      setTimeout(() => targetEl.classList.remove(cls), 380);
    }
    msgList.scrollTop = msgList.scrollHeight;
  }

  function renderPhoneStub() {
    viewport.innerHTML = `
      <div class="app-nav-bar">
        <button type="button" class="app-back-btn" data-action="go-home">${iconSvg("back", 18)} โฮม</button>
        <h2 class="app-nav-title">โทรศัพท์</h2>
      </div>
      <div class="stub-card">
        <h3>สายเรียกเข้าและประวัติการโทร (Phase 2)</h3>
        <p>ไม่มีสายเรียกเข้าในเคสทดสอบ Phase 1</p>
        <p>สายด่วนห้องชันสูตร: 02-140-0402</p>
      </div>
    `;
    viewport.querySelector('[data-action="go-home"]').addEventListener("click", () => openApp("home"));
  }

  function renderEReportStub(state) {
    const temp = state.toolReadings?.thermometer;
    viewport.innerHTML = `
      <div class="app-nav-bar">
        <button type="button" class="app-back-btn" data-action="go-home">${iconSvg("back", 18)} โฮม</button>
        <h2 class="app-nav-title">E-Report (สรุปเคส)</h2>
      </div>
      <div class="stub-card">
        <h3>บันทึกชันสูตรเบื้องต้น</h3>
        <p>เคส: ${state.currentCaseId}</p>
        <p>อุณหภูมิศพ: ${temp !== null && temp !== undefined ? `${temp.toFixed(1)} °C` : "ยังไม่วัด"}</p>
        <p>จุดตรวจที่ถ่ายติดแล้ว: ${state.inspectedHotspots.length ? state.inspectedHotspots.join(", ") : "ยังไม่มี"}</p>
        <p>จำนวนภาพในคลัง: ${state.photos.length} ภาพ</p>
        <button type="button" class="danger-reset-btn" data-action="reset-save">ล้างเซฟและเริ่มทดสอบใหม่</button>
      </div>
    `;
    viewport.querySelector('[data-action="go-home"]').addEventListener("click", () => openApp("home"));
    viewport.querySelector('[data-action="reset-save"]').addEventListener("click", () => {
      store.reset();
      scene.setCorpseFlipped(false, { animate: false });
      scene.setTrayOpen(false);
      foley.play("tap");
      showToast("ล้างเซฟกลับค่าเริ่มต้นแล้ว");
    });
  }

  function render(state) {
    const isOpen = state.viewMode === "phone";
    root.classList.toggle("is-open", isOpen);
    clockEl.textContent = state.fakeClock;
    if (!isOpen) return;

    switch (state.activeApp) {
      case "gallery":
        renderGallery(state);
        break;
      case "chat":
        renderChat(state);
        break;
      case "phone":
        renderPhoneStub();
        break;
      case "ereport":
        renderEReportStub(state);
        break;
      case "home":
      default:
        renderHome(state);
        break;
    }
  }

  return {
    el: root,
    render,
    destroy() {
      closeViewer();
      closePicker();
      root.remove();
    },
  };
}
