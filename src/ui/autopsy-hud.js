/**
 * Layer 1: Bare-Eyes Autopsy HUD (DOM + SVG Icons).
 * Auto-hides whenever the player raises the phone or camera.
 */

import { iconSvg } from "./icons.js";

export function createAutopsyHud({ mountEl, store, scene, foley, caseData, showToast }) {
  const root = document.createElement("section");
  root.className = "autopsy-hud";
  root.setAttribute("aria-label", "เครื่องมือห้องชันสูตร");

  root.innerHTML = `
    <div class="autopsy-hud-top">
      <div>
        <div class="case-badge">
          <div class="case-badge-clock" data-el="clock">02:14</div>
          <div data-el="corpse-status">ร่างนิรนาม #03 (หงาย)</div>
        </div>
        <div class="reading-pill" data-el="reading-pill" hidden></div>
      </div>
    </div>

    <div class="tray-drawer is-closed" data-el="tray-drawer">
      <p class="tray-drawer-title">ถาดทรัพย์สินผู้เสียชีวิต</p>
      <div data-el="tray-list"></div>
    </div>

    <nav class="autopsy-toolbar" aria-label="แถบเครื่องมือชันสูตร">
      <button type="button" class="tool-btn" data-action="thermometer">
        ${iconSvg("thermometer", 22)}
        <span class="tool-btn-label">วัดอุณหภูมิ</span>
      </button>
      <button type="button" class="tool-btn" data-action="tray">
        ${iconSvg("tray", 22)}
        <span class="tool-btn-label">ถาดทรัพย์สิน</span>
      </button>
      <button type="button" class="tool-btn" data-action="flip">
        ${iconSvg("flipCorpse", 22)}
        <span class="tool-btn-label">พลิกศพ</span>
      </button>
      <button type="button" class="tool-btn is-primary" data-action="phone">
        ${iconSvg("smartphone", 22)}
        <span class="tool-btn-label">หยิบมือถือ</span>
      </button>
    </nav>
  `;

  mountEl.appendChild(root);

  const clockEl = root.querySelector('[data-el="clock"]');
  const statusEl = root.querySelector('[data-el="corpse-status"]');
  const readingPill = root.querySelector('[data-el="reading-pill"]');
  const trayDrawer = root.querySelector('[data-el="tray-drawer"]');
  const trayList = root.querySelector('[data-el="tray-list"]');

  const btnTherm = root.querySelector('[data-action="thermometer"]');
  const btnTray = root.querySelector('[data-action="tray"]');
  const btnFlip = root.querySelector('[data-action="flip"]');
  const btnPhone = root.querySelector('[data-action="phone"]');

  // Populate tray items from JSON case data
  const items = caseData?.corpse?.trayItems || [];
  trayList.innerHTML = items
    .map(
      (item) => `
      <div class="tray-item">
        <div class="tray-item-label">${item.label}</div>
        <div class="tray-item-note">${item.note}</div>
      </div>`
    )
    .join("");

  btnTherm.addEventListener("click", () => {
    const temp = caseData?.corpse?.thermometerC ?? 26.4;
    store.measureThermometer(temp);
    foley.play("thermometer");
    showToast(caseData?.corpse?.thermometerNote || `วัดอุณหภูมิได้ ${temp} องศาเซลเซียส`);
  });

  btnTray.addEventListener("click", () => {
    const next = store.toggleTray();
    scene.setTrayOpen(next.trayOpen);
    foley.play("tray");
  });

  btnFlip.addEventListener("click", () => {
    if (scene.isFlipping?.()) return;
    const targetFlipped = !store.state.corpseFlipped;
    btnFlip.disabled = true;
    const flipRes = scene.setCorpseFlipped(targetFlipped, {
      animate: true,
      onComplete: () => {
        btnFlip.disabled = false;
      },
    });
    if (flipRes && flipRes.accepted === false) {
      btnFlip.disabled = Boolean(scene.isFlipping?.());
      return;
    }
    const next = store.toggleCorpseFlip();
    foley.play("flip", { velocity: 0.85 });
    showToast(next.corpseFlipped ? "พลิกศพคว่ำหน้า (เผยด้านหลังสะบัก)" : "พลิกศพหงายหน้า");
  });

  btnPhone.addEventListener("click", () => {
    foley.play("phone_raise");
    store.setState((s) => ({
      ...s,
      viewMode: "phone",
      activeApp: "home",
    }));
  });

  function render(state) {
    const isBareEyes = state.viewMode === "autopsy";
    root.classList.toggle("is-hidden", !isBareEyes);

    clockEl.textContent = state.fakeClock;
    const corpseName = caseData?.corpse?.name || "ร่างนิรนาม";
    statusEl.textContent = `${corpseName} (${state.corpseFlipped ? "คว่ำ" : "หงาย"})`;

    const temp = state.toolReadings?.thermometer;
    if (temp !== null && temp !== undefined) {
      readingPill.hidden = false;
      readingPill.textContent = `อุณหภูมิศพ: ${temp.toFixed(1)} °C`;
      btnTherm.classList.add("is-active");
    } else {
      readingPill.hidden = true;
      btnTherm.classList.remove("is-active");
    }

    trayDrawer.classList.toggle("is-closed", !state.trayOpen);
    btnTray.classList.toggle("is-active", Boolean(state.trayOpen));
    btnFlip.classList.toggle("is-active", Boolean(state.corpseFlipped));
    btnFlip.disabled = Boolean(scene.isFlipping?.());
  }

  return {
    el: root,
    render,
    destroy() {
      root.remove();
    },
  };
}
