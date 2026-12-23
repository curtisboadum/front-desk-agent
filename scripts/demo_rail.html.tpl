<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<style>
@font-face{font-family:'Fraunces';src:url('__FONT_FRAUNCES__') format('woff2');font-style:normal;font-weight:400 900}
@font-face{font-family:'Public Sans';src:url('__FONT_SANS__') format('woff2');font-style:normal;font-weight:300 900}
*{box-sizing:border-box;margin:0;padding:0}html,body{width:440px;height:990px;overflow:hidden;background:#08271f}
.rail{position:relative;width:440px;height:990px;overflow:hidden;background:radial-gradient(circle at 85% 12%,#1c5d49 0,#0d3a2e 43%,#08251e 100%);color:#fff8e8;font-family:'Public Sans',Arial,sans-serif;display:flex;flex-direction:column;align-items:center;padding:44px 34px 0}
.rail::before{content:'';position:absolute;left:0;right:0;top:0;height:4px;background:#dfa63a}
.pill{min-height:34px;display:inline-flex;align-items:center;justify-content:center;text-align:center;border:1.5px solid rgba(245,223,170,.46);color:#f5dfaa;border-radius:999px;padding:8px 14px;font-size:13px;line-height:1.2;font-weight:800;letter-spacing:.09em;text-transform:uppercase;max-width:372px}
.icon-ring{margin-top:42px;width:132px;height:132px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.035);border:1.5px solid rgba(245,223,170,.33);box-shadow:0 0 0 14px rgba(245,223,170,.04),0 16px 34px rgba(0,0,0,.2)}
.icon{width:74px;height:74px;color:#f0c46c}.icon svg{display:block;width:74px;height:74px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.rule{width:44px;height:2px;background:rgba(245,223,170,.58);margin-top:34px;border-radius:99px}
.caption-area{height:354px;width:100%;display:flex;align-items:center;justify-content:center;padding:6px 0}
.caption{font-family:'Fraunces',Georgia,serif;font-weight:600;font-size:60px;line-height:1.08;letter-spacing:-.025em;text-align:center;color:#fff9ea;max-width:372px;text-wrap:balance}
.caption.empty{opacity:0}
.step-label{margin-top:14px;font-size:14px;font-weight:800;letter-spacing:.115em;text-transform:uppercase;color:#d9c89f;opacity:.86;text-align:center;max-width:372px;line-height:1.35}
.dots{position:absolute;left:42px;right:42px;bottom:46px;display:flex;gap:7px;justify-content:center}
.dots i{display:block;height:6px;flex:1;border-radius:99px;background:rgba(255,255,255,.2)}
.dots i.on{background:#dfa63a}
</style>
</head>
<body>
<div class="rail">
  <div class="pill" id="pill"></div>
  <div class="icon-ring"><div class="icon" id="icon"></div></div>
  <div class="rule"></div>
  <div class="caption-area"><div class="caption" id="caption"></div></div>
  <div class="rule" style="margin-top:0;width:34px;opacity:.7"></div>
  <div class="step-label" id="step-label"></div>
  <div class="dots" id="dots"></div>
</div>
<script>
const ICONS = {
  1: '<svg viewBox="0 0 32 32"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M9 9h8M9 13h5"/></svg>',
  2: '<svg viewBox="0 0 32 32"><rect x="5" y="6" width="22" height="21" rx="3"/><path d="M5 12h22M11 3v6M21 3v6M11 18h4M11 22h7"/></svg>',
  3: '<svg viewBox="0 0 32 32"><path d="M8 23V14a8 8 0 0 1 16 0v9l2 2H6z"/><path d="M13 28h6M16 4v2"/></svg>',
  4: '<svg viewBox="0 0 32 32"><path d="M8 11h14l-3-3M24 21H10l3 3"/><path d="M24 11a8 8 0 0 1 0 10M8 21a8 8 0 0 1 0-10" opacity=".55"/></svg>',
  5: '<svg viewBox="0 0 32 32"><path d="M16 3l10 4v8c0 7-4 11-10 14C10 26 6 22 6 15V7z"/><path d="M11 16l4 4 7-8"/></svg>',
  6: '<svg viewBox="0 0 32 32"><path d="M9 5l4 6-2.5 3a17 17 0 0 0 7.5 7.5L21 19l6 4-2 4c-9 0-18-9-18-18z"/></svg>',
  7: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12"/><path d="M12 12a4 4 0 1 1 6 3.5c-1.2.8-2 1.3-2 2.5"/><circle cx="16" cy="23" r="1" fill="currentColor" stroke="none"/></svg>',
  8: '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="8" rx="9" ry="4"/><path d="M7 8v8c0 2.2 4 4 9 4s9-1.8 9-4V8M7 16v8c0 2.2 4 4 9 4s9-1.8 9-4v-8"/></svg>'
};
const STEP_NAMES = ['The after-hours gap','Route and book','Reminders','Change or cancel','Guardrails','Missed calls','One more chance','The foundation and the path'];
const PILLS = {1:'Local test mode · synthetic data',2:'Local test mode · synthetic data',3:'Local test mode · synthetic data',4:'Local test mode · synthetic data',5:'Guardrails fire before booking',6:'Missed call · test inbox',7:'Clarify once · then hand off',8:'Working skeleton · production path'};
window.renderRail = ({ caption, section, closing }) => {
  const sec = Math.max(1, Math.min(8, Number(section) || 1));
  document.getElementById('pill').textContent = closing ? 'Front Desk Agent · portfolio demo' : PILLS[sec];
  document.getElementById('icon').innerHTML = ICONS[sec];
  const cap = document.getElementById('caption');
  cap.textContent = caption || '';
  cap.classList.toggle('empty', !caption);
  let size = 60;
  cap.style.fontSize = size + 'px';
  while (size > 38 && cap.scrollHeight > 336) { size -= 2; cap.style.fontSize = size + 'px'; }
  document.getElementById('step-label').textContent = closing ? 'Working skeleton · test mode only' : `Step ${String(sec).padStart(2,'0')} of 08 · ${STEP_NAMES[sec - 1]}`;
  document.getElementById('dots').innerHTML = Array.from({ length: 8 }, (_, i) => `<i class="${i < sec ? 'on' : ''}"></i>`).join('');
  return { caption: cap.textContent, section: sec, fontSize: size };
};
window.renderPanel = ({ caption, section, closing, inactive }) => {
  const sec = Math.max(1, Math.min(8, Number(section) || 1));
  document.getElementById('pill').textContent = 'Front Desk Agent · local test mode';
  document.getElementById('icon').innerHTML = closing ? '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12"/><path d="M10 16l4 4 8-9"/></svg>' : ICONS[sec];
  const cap = document.getElementById('caption');
  cap.textContent = caption || '';
  cap.classList.toggle('empty', !caption);
  document.getElementById('step-label').textContent = closing ? 'Working skeleton · test mode only' : (inactive ? `Step ${String(sec).padStart(2,'0')} of 08 · ${STEP_NAMES[sec - 1]}` : 'Recording call preview');
  document.getElementById('dots').innerHTML = Array.from({ length: 8 }, (_, i) => `<i class="${i < sec ? 'on' : ''}"></i>`).join('');
};
window.measureRail = () => {
  const cap = document.getElementById('caption');
  const rect = cap.getBoundingClientRect();
  return { caption: cap.textContent, width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight, capRect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }, scrollHeight: cap.scrollHeight, clientHeight: cap.clientHeight, fontSize: cap.style.fontSize };
};
</script>
</body>
</html>
