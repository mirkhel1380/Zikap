'use strict';
(() => {
  for (const input of document.querySelectorAll('input[autocomplete="current-password"], input[autocomplete="new-password"]')) {
    const wrapper = document.createElement('span');
    wrapper.className = 'password-field';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'password-toggle';
    toggle.setAttribute('aria-controls', input.id);
    toggle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="eye-slash" d="m3 3 18 18"/></svg>';
    input.before(wrapper);
    wrapper.append(input, toggle);

    function show(visible) {
      input.type = visible ? 'text' : 'password';
      const action = visible ? 'Hide password' : 'Show password';
      toggle.setAttribute('aria-label', action);
      toggle.title = action;
      toggle.classList.toggle('revealed', visible);
    }
    show(false);
    toggle.addEventListener('click', () => {
      if (!input.disabled) show(input.type === 'password');
    });
    wrapper.addEventListener('focusout', event => {
      if (!wrapper.contains(event.relatedTarget)) show(false);
    });
    input.form.addEventListener('submit', () => show(false), true);
    document.addEventListener('zikap-session-cleared', () => show(false));
    window.addEventListener('pagehide', () => show(false));
  }
})();
