import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

// Each print represents a moment in a take. Keep the art vector-sharp as
// the reel turns, including when the OS requests the still composition.
const clay = "#e8a581", blue = "#526c92", ink = "#192034", paper = "#f5e6cf";
const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join("");
const prints = [
  ["Claude Code", clay, ink, repeat(16, i =>
    `<path transform="rotate(${i * 22.5} 120 158)" d="M113 151L106 52H133L126 151Z"/>`)],
  ["Review", paper, blue, repeat(17, i =>
    `<ellipse cx="120" cy="154" rx="45" ry="109" transform="rotate(${i * 10} 120 154)"/>`)],
  ["Workspace", ink, paper, "workspace.webp"],
  ["Codex", blue, paper, '<path d="M32 92L94 154 32 216 49 233 128 154 49 75ZM122 207H215V231H122Z"/>'],
  ["Patch", ink, clay, repeat(11, i =>
    `<rect x="${16+i*18}" y="${64+Math.sin(i*.53)*52+48}" width="13" height="91"/>`)],
  ["Take", paper, ink, '<text x="3" y="234" font-size="192" letter-spacing="-19">01</text>'],
  ["Run", clay, paper, repeat(10, i =>
    `<path transform="translate(${i*12} 0)" d="M15 60L115 154 15 248"/>`)],
  ["Second opinion", ink, paper, "take.webp"],
  ["Undo", ink, paper, '<path d="M117 63L12 156 117 249ZM226 63L121 156 226 249Z"/>'],
  ["Diff", paper, clay, repeat(8, i =>
    `<path transform="translate(0 ${i*26})" d="M14 51H${i%3===0?148:225}V70H14Z"/>`)],
  ["Local", blue, paper, repeat(19, i =>
    `<ellipse cx="120" cy="${69+i*9}" rx="97" ry="${12+26*Math.sin(i/18*Math.PI)}"/>`)],
  ["Commit", paper, ink, '<path d="M9 156L81 228 231 78" stroke="currentColor" stroke-width="32" fill="none"/>'],
];
function poster([title, bg, ink, art], index) {
  const shot = art.endsWith(".webp");
  const lines = title === "Review" || title === "Local" || title === "Run";
  return `<div class="print" style="background:${bg};color:${ink}">
    ${shot ? `<img src="shots/${art}?v=5" alt="">` : ""}
    <svg viewBox="0 0 240 300" fill="currentColor">
      <text x="12" y="29" font-size="21" letter-spacing="-1">${title}</text>
      <text x="228" y="28" text-anchor="end" font-size="15">K/</text>
      <g ${lines ? 'fill="none" stroke="currentColor" stroke-width="2.5"' : ""}>${shot ? "" : art}</g>
      <text x="12" y="288" font-size="12">Reverlo</text>
      <text x="228" y="288" text-anchor="end" font-size="12">${String(index+1).padStart(2,"0")}</text>
    </svg></div>`;
}

const story = document.querySelector(".story");
const stage = story.querySelector(".stage");
const terrace = stage.querySelector(".terrace");
const reel = stage.querySelector(".reel");
reel.innerHTML = prints.concat(prints).map(poster).join("");
const cards = [...reel.children];
for (const [id, index] of [["t1", 8], ["t2", 1], ["t3", 6]]) {
  const print = cards[index].cloneNode(true);
  print.setAttribute("aria-hidden", "true");
  document.getElementById(id).before(print);
}
const title = stage.querySelector("h1");
const launch = stage.querySelector(".launch");
const proof = story.querySelector(".proof");
const clamp = gsap.utils.clamp(0, 1);
const mix = (a, b, t) => a + (b-a)*t;
const smooth = t => clamp(t)**2 * (3-2*clamp(t));
let phase = 0, pointer = 0, tilt = 0;

function draw(progress) {
  const w = stage.clientWidth, h = stage.clientHeight;
  const landscape = h < 610 && w >= 540;
  const small = w <= 700 && !landscape;
  const fold = smooth((progress - .05) / .46);
  const grid = smooth((progress - .42) / .53);
  const exit = smooth(progress / .24);
  // Measure the actual space left by wrapped text, including browser zoom.
  const top = title.offsetTop + title.offsetHeight;
  const space = landscape ? h*.76 : Math.max(100, launch.offsetTop - top);
  const size = Math.min(w*(small ? .255 : .124), space*.35) * (1+.22*fold);
  const radius = landscape ? Math.min(w*.224,h*.52) : Math.min(w*(small ? .46 : .332), h*.63);
  const cell = small ? Math.min(w*.24,h*.116) : w*.14;
  terrace.style.opacity = 1 - smooth(progress);
  terrace.style.transform = `scale(${1 + progress*.055})`;
  title.style.opacity = 1-exit;
  title.style.transform = `translateY(${-exit*90}px)`;
  launch.style.transform = `translateY(${exit*35}px)`;
  launch.style.opacity = 1-exit;
  if (launch.inert !== (exit === 1)) launch.inert = exit === 1;
  proof.style.opacity = proof.parentElement === stage ? smooth((progress-.67)/.25) : 1;
  proof.style.transform = proof.parentElement === stage ? `translateY(${(1-grid)*65}px)` : "none";
  for (const [i, card] of cards.entries()) {
    const angle = (i-8)*Math.PI/12 + phase + fold*1.65;
    const depth = Math.cos(angle);
    const x = Math.sin(angle)*radius*(1-.26*fold);
    const y = mix(landscape ? h*.56 : top + space*.465,h*.50,fold) + depth*space*(.215+.125*fold)
      + x*(tilt*.07-.06)*(1-fold)*Math.min(1,space/radius);
    const column = i%4-1.5, row = Math.floor(i/4)-2.5;
    const targetX = w*(small ? .5 : .186) + cell*(column*1.06 + row*.29);
    const targetY = h*(small ? .15 : .52) + cell*(row*1.25 - column*.29);
    const t = smooth(grid*1.28 - (i%6)*.056);
    const scale = mix(size*(.755+depth*.245),cell*.965,t)/240;
    const turn = Math.atan2(Math.sin(angle),Math.abs(depth)+.14)*180/Math.PI;
    card.style.zIndex = Math.round(100 + depth*90);
    card.style.transform = `translate3d(${mix(w*(landscape ? .742 : .5)+x,targetX,t)}px,${mix(y,targetY,t)}px,0)
      rotateZ(${mix(-5+tilt*6, -14,t)}deg) scale(${scale})
      perspective(1050px) rotateY(${turn*(1-t)}deg) rotateX(${mix(-depth*10,22,t)}deg)`;
  }
}

gsap.registerPlugin(ScrollTrigger);
const motion = gsap.matchMedia();
motion.add({ reduce: "(prefers-reduced-motion: reduce)", normal: "(prefers-reduced-motion: no-preference)" }, ({ conditions }) => {
  const still = conditions.reduce || navigator.connection?.saveData;
  story.classList.toggle("moving", !still);
  (still ? story : stage).append(proof);
  const resize = new ResizeObserver(() => draw(still ? 0 : progress()));
  const progress = () => clamp(-story.getBoundingClientRect().top / Math.max(1,story.offsetHeight-stage.offsetHeight));
  resize.observe(stage);
  draw(still ? 0 : progress());
  if (still) return () => resize.disconnect();

  const lenis = new Lenis({ anchors: true, lerp: .125 });
  // Let the app settle into focus without rotating the controls.
  const shots = gsap.utils.toArray(".workspace picture, .shot");
  shots.forEach((shot) => {
    gsap.from(shot, {
      opacity: .68, scale: .975, yPercent: 3,
      ease: "power2.out",
      scrollTrigger: { trigger: shot.parentElement,
        start: "top 95%", end: "top 30%", scrub: true, invalidateOnRefresh: true },
    });
  });
  const move = event => { pointer = event.clientX / innerWidth - .5; };
  stage.addEventListener("pointermove", move);
  let last = -1;
  function tick(time, delta) {
    lenis.raf(time*1000);
    const p = progress();
    if (last === p && p >= .95) return;
    last = p;
    tilt += (pointer-tilt)*.055;
    phase += Math.min(delta,50)*(.000041+tilt*.000058);
    draw(p);
  }
  gsap.ticker.add(tick);
  return () => {
    gsap.ticker.remove(tick);
    stage.removeEventListener("pointermove",move);
    resize.disconnect();
    lenis.destroy();
  };
});
