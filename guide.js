// مرشد التثبيت في وضع ARCore: يوجّه المستخدم أين يقف وكيف يمسك الهاتف حتى يُثبَّت التصميم بحجمه وموضعه الحقيقيين.
// الخطوات: الوصول إلى التصميم ← رصد الأرض ← الثبات حتى التثبيت ← المطابقة على نقطتين ← تم.
// الأرقام مأخوذة مما يحتاجه الكود فعلاً (شروط التثبيت التلقائي تأتي من التطبيق عبر api.lockProgress).

const NEAR = 30; // م: أبعد مسافة يُنصح بالتثبيت منها (خطأ اتجاه 1° يزيح التصميم نحو 0.5 م على بعد 30 م)
const SPAN = 10; // م: أقل تباعد يُنصح به بين نقطتي المطابقة

const CSS = `
#guide { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(88px + env(safe-area-inset-bottom)); width: min(430px, calc(100% - 24px));
  padding: 12px 14px 12px; border-radius: 18px; background: var(--panel, rgba(14,20,23,.86)); border: 1px solid var(--line, rgba(255,255,255,.14));
  backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); color: var(--text, #f3f5f4); z-index: 5; }
#guide .g-h { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
#guide .g-n { font-size: 12px; color: var(--muted, #a8b3b1); white-space: nowrap; }
#guide .g-t { flex: 1; font-size: 15.5px; font-weight: 700; }
#guide .g-x { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; font-size: 20px; line-height: 1; color: var(--muted, #a8b3b1); background: rgba(255,255,255,.06); }
#guide .g-b { display: flex; gap: 12px; align-items: center; }
#guide .g-a { flex: none; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; background: rgba(255,255,255,.06); border: 1px solid var(--line, rgba(255,255,255,.14)); }
#guide .g-a svg { width: 40px; height: 40px; transition: transform .25s linear; }
#guide .g-a b { font-size: 26px; }
#guide .g-m { flex: 1; min-width: 0; }
#guide .g-d { font-size: 22px; font-weight: 700; color: var(--accent, #ffb224); direction: ltr; unicode-bidi: isolate; display: inline-block; }
#guide p { margin: 0; font-size: 14px; line-height: 1.55; }
#guide .g-s { margin-top: 5px; font-size: 12.5px; color: var(--muted, #a8b3b1); }
#guide .g-s.warn { color: var(--warn, #ffc53d); }
#guide .g-bar { height: 6px; border-radius: 3px; background: rgba(255,255,255,.12); overflow: hidden; margin-top: 8px; }
#guide .g-bar i { display: block; height: 100%; width: 0; background: var(--ok, #3dd68c); transition: width .3s; }
#guide .g-f { display: flex; gap: 8px; margin-top: 10px; }
#guide .g-f button { flex: 1; min-height: 40px; border-radius: 12px; font-weight: 600; font-size: 14px; background: rgba(255,255,255,.09); border: 1px solid var(--line, rgba(255,255,255,.14)); }
#guide .g-f button.pri { background: var(--accent, #ffb224); color: var(--accent-ink, #1d1400); border-color: transparent; }
#guide-open.ok { color: var(--ok, #3dd68c); } #guide-open.warn { color: var(--warn, #ffc53d); } #guide-open.bad { color: var(--bad, #ff6369); }
#guide-open { position: absolute; top: calc(56px + env(safe-area-inset-top)); inset-inline-start: calc(12px + env(safe-area-inset-right)); min-height: 34px; padding: 4px 13px;
  border-radius: 999px; background: var(--panel, rgba(14,20,23,.82)); border: 1px solid var(--line, rgba(255,255,255,.14)); color: var(--accent, #ffb224); font-weight: 600; font-size: 13.5px; }
`;

const ARROW = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 4 L32 30 L20 24 L8 30 Z" fill="currentColor"/></svg>';

function hav(lon1, lat1, lon2, lat2) {
  const R = 6371008.8, r = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
function bearing(lon1, lat1, lon2, lat2) { // مع عقارب الساعة من الشمال
  const r = Math.PI / 180, y = Math.sin((lon2 - lon1) * r) * Math.cos(lat2 * r);
  const x = Math.cos(lat1 * r) * Math.sin(lat2 * r) - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lon2 - lon1) * r);
  return Math.atan2(y, x) / r;
}
const cm = v => v < 1 ? Math.round(v * 100) + ' سم' : v.toFixed(2) + ' م';
const fmtD = d => d < 10 ? d.toFixed(1) + ' م' : d < 1000 ? Math.round(d) + ' م' : (d / 1000).toFixed(1) + ' كم';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createGuide(api) {
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  const root = api.root;
  const el = document.createElement('div');
  el.id = 'guide'; el.hidden = true; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  el.innerHTML = `<div class="g-h"><span class="g-n" id="g-n"></span><b class="g-t" id="g-t"></b><button class="g-x" id="g-x" aria-label="إخفاء المرشد">×</button></div>
    <div class="g-b"><div class="g-a" id="g-a"></div><div class="g-m"><p id="g-p"></p><div class="g-s" id="g-s"></div><div class="g-bar" id="g-bar" hidden><i id="g-bi"></i></div></div></div>
    <div class="g-f" id="g-f" hidden><button id="g-2"></button><button class="pri" id="g-1"></button></div>`;
  const open = document.createElement('button');
  open.id = 'guide-open'; open.hidden = true; open.textContent = 'مرشد التثبيت';
  root.append(el, open);
  const q = id => el.querySelector('#' + id);

  const g = { dismissed: false, skipFar: false, skip3: false, warnKey: '', pill: ['', ''], wasLocked: false, lockAcc: null, lockNoGps: false, doneT: 0, last: null, speed: 0, pts: [], ptsT: 0, act1: null, act2: null, key: '' };
  q('g-x').onclick = () => { g.dismissed = true; if (!api.locked()) g.skipFar = true; api.hold(false); render(); };
  open.onclick = () => { g.dismissed = false; g.doneT = 0; tick(); };
  q('g-1').onclick = () => g.act1 && g.act1();
  q('g-2').onclick = () => g.act2 && g.act2();

  let view = null;
  function set(v) { view = v; }
  function render() {
    const on = api.active();
    const busy = on && api.busy();
    el.hidden = !on || busy || g.dismissed || !view;
    open.hidden = !on || busy || !g.dismissed;
    open.textContent = g.pill[0] || 'مرشد التثبيت';
    open.className = g.pill[1];
    if (el.hidden || !view) return;
    q('g-n').textContent = view.n ? `الخطوة ${view.n} من 4` : '';
    q('g-t').textContent = view.t;
    const a = q('g-a');
    if (view.arrow != null) {
      if (!a.querySelector('svg')) a.innerHTML = ARROW;
      a.style.color = view.arrowColor || 'var(--accent, #ffb224)';
      a.querySelector('svg').style.transform = `rotate(${view.arrow.toFixed(1)}deg)`;
    } else {
      a.innerHTML = `<b>${view.icon || '•'}</b>`;
      a.style.color = view.iconColor || 'var(--text, #f3f5f4)';
    }
    q('g-p').innerHTML = view.p;
    const s = q('g-s');
    s.textContent = view.s || '';
    s.className = 'g-s' + (view.warn ? ' warn' : '');
    q('g-bar').hidden = view.bar == null;
    if (view.bar != null) q('g-bi').style.width = Math.round(Math.max(0, Math.min(1, view.bar)) * 100) + '%';
    g.act1 = view.b1 ? view.b1[1] : null;
    g.act2 = view.b2 ? view.b2[1] : null;
    q('g-f').hidden = !view.b1 && !view.b2;
    q('g-1').hidden = !view.b1; q('g-2').hidden = !view.b2;
    if (view.b1) q('g-1').textContent = view.b1[0];
    if (view.b2) q('g-2').textContent = view.b2[0];
  }

  // اتجاه السهم: 0 = أمامك، موجب = إلى اليمين
  function relAR(P, w) {
    const dx = w.x - P.pos.x, dz = w.z - P.pos.z;
    let fx = P.fwd.x, fz = P.fwd.z;
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    return { d: Math.hypot(dx, dz), a: Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz) * 180 / Math.PI };
  }

  function tick() {
    if (!api.active()) {
      g.wasLocked = false; g.last = null; g.doneT = 0; g.skipFar = false; g.skip3 = false; g.dismissed = false; g.warnKey = '';
      api.hold(false); view = null; render(); return;
    }
    const now = performance.now();
    if (now - g.ptsT > 3000) { g.pts = api.targets(); g.ptsT = now; }
    const P = api.pose(), G = api.gps(), locked = api.locked();
    if (g.last) { const dt = (now - g.last.t) / 1000; if (dt > 0) g.speed += (Math.hypot(P.pos.x - g.last.x, P.pos.z - g.last.z) / dt - g.speed) * 0.4; }
    g.last = { x: P.pos.x, z: P.pos.z, t: now };
    if (locked && !g.wasLocked) { g.lockAcc = G ? G.acc : null; g.lockNoGps = !G || G.acc > api.lockProgress().accMax; }
    if (!locked) g.doneT = 0;
    g.wasLocked = locked;

    // أقرب نقطة تصميم حسب GPS
    let near = null;
    if (G) for (const t of g.pts) { const d = hav(G.lon, G.lat, t.c[0], t.c[1]); if (!near || d < near.d) near = { ...t, d }; }

    let hold = false;
    if (!P.tracked) {
      g.pill = ['التتبّع ضعيف', 'bad'];
      set({ t: 'ARCore فقد التتبّع', icon: '!', iconColor: 'var(--bad, #ff6369)',
        p: 'حرّك الهاتف ببطء يميناً ويساراً، ووجّهه إلى أرض فيها تفاصيل مثل التراب والأسفلت والبلاط وخطوط الطريق.',
        s: 'تجنّب الأرض اللامعة أو الملساء تماماً، ولا تغطِّ الكاميرا.' });
    } else if (!g.pts.length) {
      g.pill = ['لا يوجد تصميم', ''];
      set({ t: 'لا يوجد تصميم ظاهر', icon: 'i', p: 'افتح «الطبقات» وحمّل ملف التصميم أو أظهره، ثم ارجع هنا.' });
    } else if (!locked) {
      const LP = api.lockProgress();
      const tilt = Math.asin(Math.max(-1, Math.min(1, -P.fwd.y))) * 180 / Math.PI; // ميل الكاميرا تحت الأفق
      if (G && near && near.d > NEAR && !g.skipFar) {
        hold = true; // لا يُثبَّت التصميم وأنت بعيد عنه
        set({ n: 1, t: 'اذهب إلى موقع التصميم', arrow: near.d > 3 ? bearing(G.lon, G.lat, near.c[0], near.c[1]) - api.headingDeg() : null, icon: '✓',
          p: `<span class="g-d">${fmtD(near.d)}</span><br>إلى أقرب نقطة في التصميم «${esc(near.name)}». امشِ باتجاه السهم، والهاتف أمامك بشكل قائم.`,
          s: `يبدأ التثبيت عندما تصبح على بعد ${NEAR} م أو أقل. دقة GPS الآن ± ${Math.round(G.acc)} م.`,
          b2: ['ثبّت من هنا', () => { g.skipFar = true; tick(); }] });
      } else if (api.fix && !api.fix()) {
        hold = true; // لا يُرسم التصميم قبل تحديد موقعك، حتى لا يظهر في غير مكانه
        set({ n: 1, t: 'بانتظار تحديد موقعك', icon: '⌖', warn: true,
          p: G ? `دقة GPS الآن ± ${Math.round(G.acc)} م. يظهر التصميم في مكانه الحقيقي على الأرض عندما تصبح الدقة ± ${api.fixAcc} م أو أفضل.`
            : 'لم تصل إشارة GPS بعد. تأكد أن الموقع مفعّل ومسموح لهذا التطبيق.',
          s: 'قف في مكان مكشوف للسماء بعيداً عن المباني والأشجار. لن يُرسم التصميم حولك قبل معرفة موقعك.' });
      } else if (!api.ground()) {
        const tip = tilt < 15 ? 'أمِل الهاتف للأسفل أكثر.' : tilt > 75 ? 'لا توجّه الهاتف عمودياً على الأرض، ارفعه قليلاً.' : 'حرّك الهاتف ببطء يميناً ويساراً.';
        set({ n: 2, t: 'وجّه الهاتف نحو الأرض', icon: '⤓',
          p: 'أمسك الهاتف أمام صدرك وأمِله للأسفل حتى ترى الأرض على بعد 1 إلى 3 م أمامك. حرّكه ببطء حتى يتعرّف ARCore على الأرض.',
          s: tip, warn: tilt < 15 || tilt > 75 });
      } else {
        const acc = G ? G.acc : null;
        let s = 'تم التعرّف على الأرض. ', warn = false;
        if (!G) { s += 'بانتظار GPS: قف في مكان مكشوف للسماء.'; warn = true; }
        else if (acc > LP.accMax) { s += `إشارة GPS ضعيفة (± ${Math.round(acc)} م). ابتعد عن المباني والأشجار.`; warn = true; }
        else s += `دقة GPS ± ${acc < 10 ? acc.toFixed(1) : Math.round(acc)} م.`;
        if (g.speed > 0.6) { s = 'أنت تتحرك. قف ثابتاً حتى يكتمل الشريط.'; warn = true; }
        set({ n: 3, t: 'قف ثابتاً حتى يُثبَّت التصميم', icon: '◎',
          p: 'ابقَ في مكانك والهاتف موجّه نحو الأرض أمامك. يُحدَّد موضع التصميم واتجاهه من GPS والبوصلة ثم يُثبَّت على الأرض.',
          s, warn, bar: LP.frac });
      }
    } else {
      const A = api.aligned();
      // النقطة التالية للمطابقة: لم تُستخدم، وتبعد عن النقاط المستخدمة 10 م أو أكثر، ونقاط التحكم المرصودة أولاً، ثم الأقرب إليك
      const nextPt = () => {
        let best = null;
        for (const t of g.pts) {
          if (A.names.includes(t.name)) continue;
          const l = api.toLocal(t.c);
          if (A.used.some(u => Math.hypot(u[0] - l[0], u[2] - l[2]) < SPAN)) continue;
          const r = relAR(P, api.toWorld(l));
          // الأولوية: نقاط التحكم، ثم النقاط التي طوبق عليها سابقاً، ثم الأقرب
          const rk = x => (x.ctl ? 2 : 0) + (x.prev ? 1 : 0);
          if (!best || rk(t) > rk(best.t) || (rk(t) === rk(best.t) && r.d < best.r.d)) best = { t, r };
        }
        return best;
      };
      const goTxt = b => b ? `<br>اذهب إلى «${esc(b.t.name)}» <span class="g-d">${fmtD(b.r.d)}</span>` : '';
      if (A.lost) {
        const b = nextPt() || null;
        set({ t: 'تحقّق قبل القياس', icon: '!', iconColor: 'var(--warn, #ffc53d)',
          p: 'انقطع تتبّع ARCore بعد المطابقة، وقد يكون التصميم انزاح. طابق نقطة معروفة من جديد، أو أعد المطابقة من «الضبط».',
          s: 'إذا ظهر خطأ النقطة صغيراً فالتثبيت ما زال صالحاً.', warn: true,
          b1: ['طابق نقطة', () => api.doAlign(b ? b.t : null)], b2: ['لاحقاً', () => { g.dismissed = true; render(); }] });
      } else if (A.n < 2) {
        const best = nextPt();
        const accTxt = g.lockNoGps ? 'ثُبّت التصميم دون إشارة GPS جيدة، لذلك قد يكون موضعه بعيداً عن الصحيح.'
          : `ثُبّت التصميم بدقة GPS تقريباً (± ${g.lockAcc != null ? Math.round(g.lockAcc) : '?'} م).`;
        set({ n: 4, t: A.n ? 'طابق النقطة الثانية' : 'طابق نقطتين معروفتين',
          arrow: best && best.r.d > 1.5 ? best.r.a : null, icon: '⌖',
          p: (A.n ? 'بقيت نقطة واحدة لتصحيح الاتجاه.' : (A.note || accTxt) + ' ليتطابق مع الواقع، طابق نقاطاً تراها على الأرض: نقاط تحكم مرصودة، أو أوتاد وأركان معروفة.') + goTxt(best),
          s: api.alignHow + ` يُفضّل أن تتباعد النقاط ${SPAN} م أو أكثر وأن تحيط بمكان العمل.`,
          b1: [A.n ? 'طابق النقطة الثانية' : 'ابدأ المطابقة', () => api.doAlign(best ? best.t : null)],
          b2: ['لاحقاً', () => { g.dismissed = true; render(); }] });
      } else if (A.n === 2 && A.can3 && !g.skip3) {
        const best = nextPt();
        set({ n: 4, t: 'طابق نقطة ثالثة للتحقق', arrow: best && best.r.d > 1.5 ? best.r.a : null, icon: '⌖',
          p: 'نقطتان تصحّحان الموضع والاتجاه، لكنهما لا تكشفان خطأً في اختيار نقطة أو في رصدها. نقطة ثالثة بعيدة عنهما تُظهر الخطأ المتبقي عند كل نقطة.' + goTxt(best),
          s: A.info,
          b1: ['طابق نقطة ثالثة', () => api.doAlign(best ? best.t : null)], b2: ['تخطَّ', () => { g.skip3 = true; tick(); }] });
      } else {
        const big = A.max != null && A.max > 0.10;
        const far = A.errHere != null && A.distHere > A.span * 1.5 + 10;
        let p, s = A.info, warn = false;
        if (A.n >= 3 && A.rms != null) {
          p = `مطابقة على ${A.n} نقاط${A.note ? ' (' + esc(A.note) + ')' : ''}. الخطأ المتبقي ${cm(A.rms)} (أكبره ${cm(A.max)} عند «${esc(A.maxName)}»).`;
          if (big) { p += ' الخطأ أكبر من 10 سم: تأكد أن كل نقطة طابقتها هي النقطة الصحيحة على الأرض وأن إحداثياتها صحيحة.'; warn = true; }
          else p += ' التصميم بأبعاده الحقيقية وفي موضعه، ويتتبّعه ARCore وأنت تتحرك.';
        } else p = 'طابقت نقطتين دون نقطة تحقق، لذلك لا يُعرف الخطأ المتبقي. للتدقيق على الأعمال أضف نقطة ثالثة.';
        if (far) { s = `أنت على بعد ${Math.round(A.distHere)} م من منطقة المطابقة، والدقة التقديرية هنا ± ${cm(A.errHere)}. طابق نقاطاً قريبة من مكان العمل.`; warn = true; }
        const key = (big ? 'b' : '') + (far ? 'f' : '');
        if (key && key !== g.warnKey) g.dismissed = false;
        g.warnKey = key;
        if (!warn) { if (!g.doneT) g.doneT = now; if (now - g.doneT > 10000) g.dismissed = true; } else g.doneT = 0;
        set({ n: 0, t: warn ? 'انتبه لدقة المطابقة' : 'التصميم مثبّت ومطابق', icon: warn ? '!' : '✓', iconColor: warn ? 'var(--warn, #ffc53d)' : 'var(--ok, #3dd68c)', p, s, warn,
          b1: ['طابق نقطة أخرى', () => { const b = nextPt(); api.doAlign(b ? b.t : null); }], b2: ['إخفاء', () => { g.dismissed = true; render(); }] });
      }
      // مؤشر الدقة الدائم أعلى الشاشة
      g.pill = !P.tracked ? ['التتبّع ضعيف', 'bad'] : A.lost ? ['تحقّق: انقطع التتبّع', 'warn'] : A.n < 2 ? ['غير مطابق: دقة GPS', 'warn']
        : A.n === 2 || A.errHere == null ? ['مطابق بنقطتين', 'warn'] : [`${A.ctl ? 'نقاط تحكم' : 'معالم'} · دقة هنا ± ${cm(A.errHere)}`, A.errHere > 0.10 ? 'warn' : 'ok'];
    }
    if (!locked && g.pts.length) g.pill = [P.tracked ? 'غير مثبّت بعد' : 'التتبّع ضعيف', P.tracked ? '' : 'bad'];
    api.hold(hold);
    render();
  }
  setInterval(tick, 300);
  return { tick, reset() { g.dismissed = false; g.doneT = 0; g.skipFar = false; g.skip3 = false; g.warnKey = ''; } };
}
