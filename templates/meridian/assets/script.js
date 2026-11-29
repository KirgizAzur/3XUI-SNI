// Меридиан — веб-студия. Небольшая клиентская логика сайта.
(function () {
  'use strict';

  // Год в подвале.
  var yearEls = document.querySelectorAll('[data-year]');
  var y = String(new Date().getFullYear());
  yearEls.forEach(function (el) { el.textContent = y; });

  // Мобильное меню.
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.querySelector('.nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    nav.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') {
        nav.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // Форма обратной связи: проверка полей и отправка на /api/contact.
  var form = document.getElementById('contact-form');
  if (form) {
    var status = document.getElementById('form-status');

    form.addEventListener('submit', function (e) {
      e.preventDefault();

      var name = (form.elements.name || {}).value.trim();
      var email = (form.elements.email || {}).value.trim();
      var message = (form.elements.message || {}).value.trim();
      var emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);

      var errors = [];
      if (!name) { errors.push('Укажите ваше имя.'); }
      if (!email) { errors.push('Укажите адрес электронной почты.'); }
      else if (!emailOk) { errors.push('Похоже, в адресе почты опечатка — проверьте его.'); }
      if (!message) { errors.push('Напишите сообщение.'); }

      if (errors.length) {
        if (status) {
          status.textContent = errors[0];
          status.className = 'form-status error';
        }
        return;
      }

      if (status) { status.textContent = ''; status.className = 'form-status'; }

      var btn = form.querySelector('button[type="submit"]');
      var original = btn ? btn.textContent : '';
      if (btn) { btn.disabled = true; btn.textContent = 'Отправка…'; }

      fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name, email: email, message: message })
      }).then(function (res) {
        if (!res.ok) { throw new Error('HTTP ' + res.status); }
        return res.json().catch(function () { return {}; });
      }).then(function () {
        form.reset();
        if (status) {
          status.textContent = 'Спасибо! Заявка получена — свяжемся с вами в течение рабочего дня.';
          status.className = 'form-status success';
        }
      }).catch(function () {
        if (status) {
          status.textContent = 'Не удалось отправить заявку. Попробуйте ещё раз или напишите на info@meridian-web.ru.';
          status.className = 'form-status error';
        }
      }).finally(function () {
        if (btn) { btn.disabled = false; btn.textContent = original; }
      });
    });
  }
})();
