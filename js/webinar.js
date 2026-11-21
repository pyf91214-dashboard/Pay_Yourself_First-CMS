// PYF webinar page: shows upcoming sessions and sends the sign-up form to
// payyourselffirst.com/api/webinar (the pyf-webinar Cloudflare Worker).
(function () {
    // Site key of the Turnstile widget for payyourselffirst.com (public, not a secret).
    var TURNSTILE_SITE_KEY = 'PASTE_TURNSTILE_SITE_KEY_HERE';
    var API = '/api/webinar';
    var AID_KEY = 'pyf_webinar_aid';
    var AID_RE = /^[A-Za-z0-9_-]{1,40}$/;

    var form = document.getElementById('form');
    var box = document.getElementById('sessions');
    var errorBox = document.getElementById('form-error');
    var submit = document.getElementById('submit');
    var widgetId = null;
    var sessions = [];
    var chosen = null;

    // The affiliate who shared the link: ?a_aid= in the address, remembered for 30 days.
    function affiliateId() {
        var fromUrl = new URLSearchParams(location.search).get('a_aid') || '';
        try {
            if (AID_RE.test(fromUrl)) {
                localStorage.setItem(AID_KEY, JSON.stringify({ id: fromUrl, at: Date.now() }));
                return fromUrl;
            }
            var saved = JSON.parse(localStorage.getItem(AID_KEY) || 'null');
            if (saved && AID_RE.test(saved.id) && Date.now() - saved.at < 30 * 86400000) return saved.id;
        } catch (e) {}
        return AID_RE.test(fromUrl) ? fromUrl : '';
    }
    var aid = affiliateId();
    if (aid) document.getElementById('invited').hidden = false;

    function when(ms) {
        var d = new Date(ms);
        var local = d.toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
        var eastern = d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
        var localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        return localZone === 'America/New_York' ? local : local + ' (' + eastern + ' Eastern)';
    }

    function el(tag, attrs, text) {
        var n = document.createElement(tag);
        for (var k in attrs || {}) n.setAttribute(k, attrs[k]);
        if (text != null) n.textContent = text;
        return n;
    }

    function showSessions() {
        box.textContent = '';
        if (!sessions.length) {
            box.appendChild(el('p', { class: 'text-gray-600' }, 'The next sessions are being scheduled. Please check back soon, or email info@payyourselffirst.com and we will let you know.'));
            submit.disabled = true;
            return;
        }
        sessions.forEach(function (s, i) {
            var label = el('label', { class: 'session-opt block cursor-pointer' });
            var input = el('input', { type: 'radio', name: 'session', value: s.id, class: 'sr-only' });
            if (i === 0) input.checked = true;
            var card = el('span', { class: 'flex items-center justify-between gap-4 border-2 border-gray-200 rounded-xl px-5 py-4 transition' });
            var left = el('span', { class: 'flex flex-col' });
            left.appendChild(el('span', { class: 'font-bold text-brand-dark' }, when(s.start)));
            left.appendChild(el('span', { class: 'text-sm text-gray-500' }, (s.topic || 'PYF Affiliate Opportunity Webinar') + ' · about ' + s.minutes + ' minutes'));
            card.appendChild(left);
            card.appendChild(el('i', { class: 'tick fas fa-circle-check text-brand-primary text-xl', 'aria-hidden': 'true' }));
            card.appendChild(el('i', { class: 'unpicked far fa-circle text-gray-300 text-xl', 'aria-hidden': 'true' }));
            label.appendChild(input);
            label.appendChild(card);
            box.appendChild(label);
        });
        submit.disabled = false;
    }

    fetch(API + '/sessions', { headers: { accept: 'application/json' } })
        .then(function (r) { return r.json(); })
        .then(function (d) { sessions = Array.isArray(d.sessions) ? d.sessions : []; showSessions(); })
        .catch(function () { sessions = []; showSessions(); });

    // Turnstile ("I am human" check).
    function renderTurnstile() {
        if (!window.turnstile || widgetId !== null) return;
        widgetId = window.turnstile.render('#turnstile', { sitekey: TURNSTILE_SITE_KEY, theme: 'light' });
    }
    var waitTs = setInterval(function () { if (window.turnstile) { clearInterval(waitTs); renderTurnstile(); } }, 200);

    // Show the OK-to-call box once a phone number is typed.
    var phone = form.elements.namedItem('phone');
    phone.addEventListener('input', function () { document.getElementById('callok-row').hidden = !phone.value.trim(); });

    function clearErrors() {
        errorBox.hidden = true;
        form.querySelectorAll('[data-f]').forEach(function (f) {
            f.classList.remove('invalid');
            var e = f.querySelector('.field-err');
            if (e) e.hidden = true;
        });
    }
    function showErrors(fields) {
        Object.keys(fields || {}).forEach(function (k) {
            var f = form.querySelector('[data-f="' + k + '"]');
            if (!f) return;
            f.classList.add('invalid');
            var e = f.querySelector('.field-err');
            if (e) { e.textContent = fields[k]; e.hidden = false; }
        });
    }

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (submit.disabled) return;
        clearErrors();
        var picked = form.querySelector('input[name="session"]:checked');
        var token = widgetId !== null && window.turnstile ? window.turnstile.getResponse(widgetId) : '';
        if (!token) {
            errorBox.textContent = 'Please complete the "I am human" check.';
            errorBox.hidden = false;
            return;
        }
        var body = {
            session: picked ? picked.value : '',
            firstName: form.elements.namedItem('firstName').value,
            lastName: form.elements.namedItem('lastName').value,
            email: form.elements.namedItem('email').value,
            phone: phone.value,
            callOk: form.elements.namedItem('callOk').checked,
            website: form.elements.namedItem('website').value,
            aid: aid,
            turnstileToken: token
        };
        chosen = sessions.filter(function (s) { return s.id === body.session; })[0] || null;
        submit.disabled = true;
        submit.textContent = 'Registering…';
        fetch(API + '/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
            .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
            .then(function (res) {
                if (!res.ok || !res.d.ok) throw res.d;
                done(res.d);
            })
            .catch(function (d) {
                showErrors(d && d.fields);
                errorBox.textContent = (d && d.error) || 'Something went wrong. Please try again.';
                errorBox.hidden = false;
                if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId);
                submit.disabled = false;
                submit.textContent = 'Register free';
            });
    });

    function done(d) {
        var start = d.start || (chosen && chosen.start);
        form.hidden = true;
        var doneBox = document.getElementById('done');
        doneBox.hidden = false;
        document.getElementById('done-when').textContent = start ? 'See you ' + when(start) + '.' : '';
        var join = document.getElementById('done-join');
        if (d.joinLink && /^https:\/\//.test(d.joinLink)) { join.href = d.joinLink; join.hidden = false; }
        document.getElementById('done-cal').addEventListener('click', function () { calendar(start, d.minutes || 60, d.joinLink); });
        doneBox.focus();
        doneBox.scrollIntoView({ block: 'center' });
    }

    // A small calendar file (.ics) the visitor can open in Outlook, Apple or Google Calendar.
    function calendar(start, minutes, link) {
        if (!start) return;
        var fmt = function (ms) { return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); };
        var text = function (s) { return String(s).replace(/[\;,]/g, '\\$&').replace(/\n/g, '\\n'); };
        var lines = [
            'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pay Yourself First//Webinar//EN', 'BEGIN:VEVENT',
            'UID:' + start + '-' + Math.random().toString(36).slice(2) + '@payyourselffirst.com',
            'DTSTAMP:' + fmt(Date.now()), 'DTSTART:' + fmt(start), 'DTEND:' + fmt(start + minutes * 60000),
            'SUMMARY:' + text('PYF Affiliate Opportunity Webinar'),
            'DESCRIPTION:' + text(link ? 'Join here: ' + link : 'Your join link is in the email from Zoho Webinar.'),
            link ? 'URL:' + link : '',
            'END:VEVENT', 'END:VCALENDAR'
        ].filter(Boolean);
        var blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
        var a = el('a', { href: URL.createObjectURL(blob), download: 'PYF-webinar.ics' });
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }
})();
