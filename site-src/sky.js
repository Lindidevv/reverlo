import { hourOf } from "../web/src/clock.ts";

const scenes = ["morning", "afternoon", "evening", "night"];
const skies = document.querySelectorAll(".terrace, .install-sky");
const hours = document.querySelector(".hours");
const preview = document.querySelector(".workspace img");
const mobile = document.querySelector(".workspace source");
let manualPreview = false;

function showPreview(scene) {
  const choice = hours.querySelector(`[data-scene="${scene}"]`);
  if (choice.getAttribute("aria-pressed") === "true") return;
  for (const button of hours.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button === choice));
  }
  const file = scene === "evening" ? "workspace" : scene;
  mobile.srcset = `shots/${file}-mobile.webp`;
  preview.src = `shots/${file}.webp?v=5`;
  preview.alt = `Reverlo workspace at ${scene}, with Solo, Crew and Council controls above a recent chat on the terrace.`;
}

hours.hidden = false;
hours.addEventListener("click", event => {
  const choice = event.target.closest("button");
  if (!choice) return;
  manualPreview = true;
  showPreview(choice.dataset.scene);
});

// Load only paintings needed at the current time. Decode before changing
// either background, leaving the last good image visible on a slow link.
let visibleBase = -1;
const paintings = new Map();
function load(index) {
  if (!paintings.has(index)) {
    const img = new Image();
    img.alt = "";
    img.src = `scene/${scenes[index]}.jpg`;
    img.style.zIndex = index;
    paintings.set(index, img.decode().then(() => {
      for (const sky of skies) {
        const layer = img.cloneNode();
        // Dawn reveals a solid layer behind the old one. Dusk adds a
        // transparent layer in front and fades it in.
        layer.style.opacity = index < visibleBase ? "1" : "0";
        sky.append(layer);
        if (sky.classList.contains("painted")) {
          // Commit the starting style before setting the target opacity.
          void getComputedStyle(layer).opacity;
        }
      }
    }).catch(error => {
      paintings.delete(index);
      throw error;
    }));
  }
  return paintings.get(index);
}

let current;
async function syncSky() {
  const hour = hourOf();
  if (current === hour) return;
  current = hour;
  if (!manualPreview) showPreview(scenes[Math.round(hour)]);

  // Match web/src/scene.ts: blend the middle 40% of each interval,
  // keeping the lower painting opaque so the horizon never dims.
  const base = Math.min(2, Math.floor(hour));
  const t = Math.max(0, Math.min(1, (hour - base - .3) / .4));
  const mix = t * t * (3 - 2 * t);
  const opacity = [0, 0, 0, 0];
  opacity[base] = mix === 1 ? 0 : 1;
  opacity[base + 1] = mix;
  try {
    await Promise.all(opacity.map((weight, i) => weight && load(i)));
  } catch {
    if (current === hour) current = undefined;
    return;
  }
  if (current !== hour) return;
  visibleBase = mix === 1 ? base + 1 : base;
  for (const sky of skies) {
    for (const image of sky.children) {
      const index = Number(image.style.zIndex);
      image.style.opacity = index <= visibleBase ? 1 : opacity[index];
    }
    sky.classList.add("painted");
  }
}

syncSky();
setInterval(syncSky, 60_000);
window.addEventListener("pageshow", syncSky);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) syncSky();
});
