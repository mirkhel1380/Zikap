'use strict';
(() => {
  const auth = document.getElementById('auth');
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
    scene.classList.toggle('is-looking', !privateField && field.type === 'email');
    if (!privateField && field.type === 'email' && !motion.matches) {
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
