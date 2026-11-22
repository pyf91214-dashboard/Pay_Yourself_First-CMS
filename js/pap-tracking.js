// Post Affiliate Pro click tracking + Stripe referral hand-off for payyourselffirst.com.
// Records referral visits (?a_aid=...) and adds the PAP visitor ID to Stripe Payment
// Links as client_reference_id, so the PAP Stripe plugin credits the right affiliate.
//
// Affiliate recruiting (added Nov 2026): when a visitor arrives on an affiliate's link
// (?a_aid=ID), that ID is remembered for 60 days and added to every link to the PAP
// affiliate signup form, so PAP records the referring affiliate as the new affiliate's
// Parent affiliate. Rules mirror PAP's campaign settings: 60-day cookie lifetime,
// "Overwrite previous cookies" = Yes (the most recent valid affiliate link wins).
(function () {
    if (window.__pyfPapLoaded) return;
    window.__pyfPapLoaded = true;
    var ACCOUNT = 'default1';
    var visitorId = '';

    // ---------- Stripe hand-off (unchanged) ----------
    function tag(link) {
        if (!visitorId || !link || !link.href || link.href.indexOf('buy.stripe.com') === -1) return;
        if (link.href.indexOf('client_reference_id=') !== -1) return;
        link.href += (link.href.indexOf('?') !== -1 ? '&' : '?') + 'client_reference_id=' + ACCOUNT + visitorId;
    }
    function tagAll() {
        var links = document.querySelectorAll("a[href*='buy.stripe.com']");
        for (var i = 0; i < links.length; i++) tag(links[i]);
    }

    // ---------- Affiliate recruiting: carry the referring affiliate to PAP signup ----------
    var SIGNUP_HOST = 'backoffice.pyfaffiliates.com';
    var SIGNUP_PATH = '/affiliates/signup.php';
    var REF_KEY = 'pyf_ref_aid';
    var REF_DAYS = 60;                         // = PAP campaign cookie lifetime
    var ID_PATTERN = /^[A-Za-z0-9_-]{2,32}$/;  // letters, numbers, - and _ only

    function validId(v) {
        return typeof v === 'string' && ID_PATTERN.test(v);
    }

    // a_aid from ?a_aid=ID or #a_aid=ID (PAP's standard and anchor link styles).
    function incomingId() {
        try {
            var q = new URLSearchParams(window.location.search).get('a_aid');
            if (q !== null) return q;
            var h = window.location.hash.replace(/^#/, '');
            if (h.indexOf('a_aid=') !== -1) return new URLSearchParams(h).get('a_aid');
        } catch (err) {}
        return null;
    }

    function readStored() {
        try {
            var raw = window.localStorage.getItem(REF_KEY);
            if (!raw) return '';
            var rec = JSON.parse(raw);
            var fresh = rec && validId(rec.id) && (Date.now() - rec.ts) < REF_DAYS * 864e5;
            if (!fresh) { window.localStorage.removeItem(REF_KEY); return ''; }
            return rec.id;
        } catch (err) { return ''; }
    }

    function store(id) {
        try { window.localStorage.setItem(REF_KEY, JSON.stringify({ id: id, ts: Date.now() })); } catch (err) {}
    }

    // Decide which ID applies to this visit.
    // - A valid ID in the link replaces any saved one (last click wins, like PAP).
    // - An invalid ID is ignored and never replaces a valid saved one.
    // - No ID: keep the saved one, if it hasn't expired.
    var arrived = incomingId();
    var refId = '';
    if (validId(arrived)) { store(arrived); refId = arrived; }
    else { refId = readStored(); }

    function isSignupLink(link) {
        return link && link.hostname === SIGNUP_HOST && link.pathname === SIGNUP_PATH;
    }

    // Put the referring affiliate's ID in a signup link. If the link already carries a
    // different ID (e.g. typed into the CMS), the visitor's own referrer takes priority.
    function tagSignup(link) {
        if (!refId || !isSignupLink(link)) return;
        try {
            var url = new URL(link.href);
            if (url.searchParams.get('a_aid') === refId) return;
            url.searchParams.set('a_aid', refId);
            link.href = url.toString();
        } catch (err) {}
    }
    function tagAllSignups() {
        if (!refId) return;
        var links = document.querySelectorAll("a[href*='" + SIGNUP_HOST + "']");
        for (var i = 0; i < links.length; i++) tagSignup(links[i]);
    }

    // Links already on the page, plus buttons the CMS adds or changes later.
    tagAllSignups();
    document.addEventListener('DOMContentLoaded', tagAllSignups);
    if (refId && window.MutationObserver) {
        new MutationObserver(tagAllSignups).observe(document.documentElement, {
            childList: true, subtree: true, attributes: true, attributeFilter: ['href']
        });
    }

    // Safety net: tag the link at the moment it's clicked (left or middle click).
    function onClick(e) {
        var el = e.target;
        while (el && el.tagName !== 'A') el = el.parentElement;
        if (el) { tag(el); tagSignup(el); }
    }
    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onClick, true);

    // ---------- PAP click tracking (unchanged) ----------
    var s = document.createElement('script');
    s.type = 'text/javascript';
    s.id = 'pap_x2s6df8d';
    s.src = 'https://payyourselffirst.postaffiliatepro.com/scripts/ojyfma';
    s.onload = function () {
        try {
            PostAffTracker.setAccountId(ACCOUNT);
            PostAffTracker.executeOnResponseFinished.push(function () {
                visitorId = PostAffTracker.getVisitorId() || '';
                tagAll();
            });
            PostAffTracker.track();
        } catch (err) {}
    };
    document.body.appendChild(s);
})();
