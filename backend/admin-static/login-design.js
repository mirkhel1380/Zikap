'use strict';
(() => {
  const auth = document.getElementById('auth-screen');
  if (!auth) return;
  const scene = auth.querySelector('.login-scene');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function reset() {
    scene.classList.remove('is-private', 'is-looking');
    scene.style.setProperty('--look-x', '0px');
  }
  function update(event) {
    const field = event.target;
    if (!(field instanceof HTMLInputElement)) return;
    const privateField = /password/.test(field.autocomplete) || field.type === 'password' || field.id === 'recover-code';
    scene.classList.toggle('is-private', privateField);
    scene.classList.toggle('is-looking', !privateField && (field.type === 'email' || field.autocomplete === 'username'));
    if (!privateField && (field.type === 'email' || field.autocomplete === 'username') && !motion.matches) {
      scene.style.setProperty('--look-x', Math.min(6, field.value.length / 6) + 'px');
    }
  }
  auth.addEventListener('focusin', update);
  auth.addEventListener('input', update);
  auth.addEventListener('focusout', event => {
    if (event.target.closest('.password-field')?.contains(event.relatedTarget)) return;
    reset();
  });
  auth.addEventListener('submit', reset, true);
  document.addEventListener('zikap-session-cleared', reset);
  window.addEventListener('pagehide', reset);
})();

'use strict';
(() => {
  if (!document.getElementById('auth-screen')) return;
  const canvas = document.createElement('canvas');
  canvas.id = 'login-network';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return; }
  const toggle = document.createElement('button');
  toggle.id = 'login-motion-toggle';
  toggle.type = 'button';
  document.querySelector('footer')?.before(toggle);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches, width = 0, height = 0, points = [], frame = 0, last = 0;
  function label() {
    toggle.textContent = paused ? 'Play background motion' : 'Pause background motion';
    toggle.setAttribute('aria-label', toggle.textContent);
  }
  function active() { return !paused && !document.hidden && !document.body.classList.contains('signed-in'); }
  function draw(time) {
    frame = 0;
    if (time - last < 32 && active()) { frame = requestAnimationFrame(draw); return; }
    const dt = Math.min((time - last) / 1000 || 0, .05); last = time;
    ctx.clearRect(0, 0, width, height);
    for (const p of points) {
      if (active()) {
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.x < -15) p.x = width + 15;
        if (p.x > width + 15) p.x = -15;
        if (p.y < -15) p.y = height + 15;
        if (p.y > height + 15) p.y = -15;
      }
    }
    const reach = width < 600 ? 115 : 165;
    points.forEach((p, i) => {
      for (let j = i + 1; j < points.length; j++) {
        const q = points[j], distance = Math.hypot(p.x-q.x, p.y-q.y);
        if (distance >= reach) continue;
        ctx.strokeStyle = `rgba(50,165,240,${.24*(1-distance/reach)})`;
        ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(q.x,q.y); ctx.stroke();
      }
      ctx.shadowBlur = p.r > 2 ? 14 : 5; ctx.shadowColor = '#39bfff';
      ctx.fillStyle = p.r > 2 ? '#70ddff' : '#3a9dd4';
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2); ctx.fill(); ctx.shadowBlur = 0;
    });
    if (active()) frame = requestAnimationFrame(draw);
  }
  function render() { cancelAnimationFrame(frame); frame = 0; last = performance.now(); draw(last); }
  function resize() {
    width = innerWidth; height = innerHeight;
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width*scale); canvas.height = Math.round(height*scale);
    ctx.setTransform(scale,0,0,scale,0,0);
    const count = Math.min(85, Math.max(30, Math.round(width*height/17000)));
    points = Array.from({length:count}, () => ({x:Math.random()*width,y:Math.random()*height,vx:(Math.random()-.5)*13,vy:(Math.random()-.5)*11,r:Math.random()>.8?2.5:1.3}));
    render();
  }
  toggle.addEventListener('click', () => { paused = !paused; label(); render(); });
  reduced.addEventListener('change', () => { paused = reduced.matches; label(); render(); });
  document.addEventListener('visibilitychange', render);
  new MutationObserver(render).observe(document.body,{attributes:true,attributeFilter:['class']});
  addEventListener('resize', resize, {passive:true});
  addEventListener('pagehide', () => cancelAnimationFrame(frame));
  addEventListener('pageshow', render);
  label(); resize();
})();
