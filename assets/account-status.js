/* Storyhold: sign-in status for the top bar (Dec 9, 2026). Fills every
 * element marked data-sh-account with either
 *   signed in:  a green dot and "Logged in as <first name> · <folder>"
 *               (opens account.html), and a Log out button. The folder is the
 *               one this browser has open.
 *   signed out: a bold Log in link (signin.html)
 * Used by lifeline.html's top bar (the published site and storyhold.net/app/)
 * and by assets/toolbar.js on every other page. Netlify Identity
 * (assets/vendor/netlify-identity.js) is loaded only to read the name and to
 * sign out. Shows nothing on a copy running on this computer (localhost or a
 * file), where there is no sign-in service. */
(function () {
  'use strict';
  if (window.StoryholdAccount) return;

  var host = location.hostname;
  var offline = location.protocol === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '';
  // Craig's own site (craig.storyhold.net) has no sign-in: that's storyhold.net's.
  if (/^craig[.-]/.test(host)) offline = true;

  // storyhold.net's root, worked out from where this script lives:
  // <root>/assets/account-status.js, or <root>/app/assets/account-status.js.
  var me = document.currentScript;
  var assetsUrl = new URL('./', me && me.src ? me.src : location.href);
  var SITE = new URL(window.__STORYHOLD_WEB__ ? '../../' : '../', assetsUrl).href;

  var css = document.createElement('style');
  css.textContent = [
    // Signed in: "Logged in as <name> · <folder>  Log out" on one line.
    '.sh-acct{display:inline-flex;align-items:center;gap:12px;white-space:nowrap;font-family:"Fraunces",Georgia,serif}',
    '.sh-acct-who{display:inline-flex;align-items:center;gap:6px;color:#1F3557;font-weight:700;text-decoration:none;font-size:calc(0.82rem + 2pt);max-width:340px}',
    '.sh-acct-who:hover{text-decoration:underline;text-underline-offset:3px}',
    '.sh-acct-name{overflow:hidden;text-overflow:ellipsis}',
    '.sh-acct-folder{overflow:hidden;text-overflow:ellipsis;font-weight:400}',
    '.sh-acct-folder:empty{display:none}',
    // The badge names the folder, so the line under the logo would repeat it.
    'html.sh-acct-has-folder #sh-toolbar .sh-conn,html.sh-acct-has-folder .brand-col .connected{display:none!important}',
    '.sh-acct-dot{flex:0 0 8px;width:8px;height:8px;border-radius:50%;background:#1A7F37}',
    '.sh-acct-out{font-family:inherit;font-size:0.82rem;padding:3px 12px;border-radius:14px;border:1px solid #D0D7DE;background:#fff;color:#1F3557;cursor:pointer}',
    '.sh-acct-out:hover{border-color:#1F3557}',
    '.sh-acct-out[disabled]{opacity:.6;cursor:default}',
    '.sh-acct-in{color:#1F3557;font-weight:700;text-decoration:none;font-size:calc(0.82rem + 2pt);font-family:"Fraunces",Georgia,serif}',
    '.sh-acct-in:hover{text-decoration:underline;text-underline-offset:3px}',
    // On the navy bar (Craig's own site and storyhold.net) the words are light green.
    ':root:is(.sh-personal,.sh-public) .sh-acct-who,:root:is(.sh-personal,.sh-public) .sh-acct-in{color:#A8E6B8!important}',
    '@media (max-width:1100px){.sh-acct{gap:8px}.sh-acct-words{display:none}.sh-acct-who{font-size:0.82rem;gap:4px}.sh-acct-out{padding:2px 8px;font-size:0.76rem}}',
    '@media (max-width:600px){.sh-acct-who{max-width:170px}}'
  ].join('');
  document.head.appendChild(css);

  var idPromise = null;
  function identity() {
    if (window.NetlifyIdentity) return Promise.resolve(window.NetlifyIdentity);
    if (!idPromise) idPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = new URL('vendor/netlify-identity.js', assetsUrl).href;
      s.onload = function () { window.NetlifyIdentity ? resolve(window.NetlifyIdentity) : reject(new Error('no library')); };
      s.onerror = function () { reject(new Error('library did not load')); };
      document.head.appendChild(s);
    });
    return idPromise;
  }

  function cookieSaysSignedIn() { return /(^|;\s*)nf_jwt=/.test(document.cookie); }

  function displayName(user) {
    if (!user) return '';
    var meta = user.userMetadata || user.user_metadata || {};
    var name = user.name || meta.full_name || meta.name || '';
    return String(name).trim().split(/\s+/)[0] || user.email || 'you';
  }

  // The name of the Storyhold folder this browser has open: the web app keeps
  // it in IndexedDB forebears-fs / handles / root.
  function folderName() {
    return new Promise(function (resolve) {
      if (!window.indexedDB) return resolve('');
      try {
        var req = indexedDB.open('forebears-fs', 1);
        req.onupgradeneeded = function () { req.result.createObjectStore('handles'); };
        req.onerror = function () { resolve(''); };
        req.onsuccess = function () {
          try {
            var db = req.result;
            var get = db.transaction('handles', 'readonly').objectStore('handles').get('root');
            get.onsuccess = function () { resolve((get.result && get.result.name) || ''); db.close(); };
            get.onerror = function () { resolve(''); db.close(); };
          } catch (e) { resolve(''); }
        };
      } catch (e) { resolve(''); }
    });
  }

  function render(el, user) {
    el.innerHTML = '';
    if (user) {
      var wrap = document.createElement('span');
      wrap.className = 'sh-acct';
      var who = document.createElement('a');
      who.className = 'sh-acct-who';
      who.href = SITE + 'account.html';
      who.title = 'Signed in' + (user.email ? ' as ' + user.email : '') + '. Open your account.';
      var dot = document.createElement('span'); dot.className = 'sh-acct-dot'; dot.setAttribute('aria-hidden', 'true');
      var name = document.createElement('span'); name.className = 'sh-acct-name';
      if (user === true) name.textContent = 'Logged in';
      else {
        // The words drop away in a narrower window, leaving the green dot and name.
        var words = document.createElement('span'); words.className = 'sh-acct-words'; words.textContent = 'Logged in as ';
        name.appendChild(words); name.appendChild(document.createTextNode(displayName(user)));
      }
      var folder = document.createElement('span'); folder.className = 'sh-acct-folder';
      who.appendChild(dot); who.appendChild(name); who.appendChild(folder);
      folderName().then(function (f) {
        if (!f) return;
        folder.textContent = '· ' + f;
        document.documentElement.classList.add('sh-acct-has-folder');
        who.title += ' Folder: ' + f + '.';
      });
      var out = document.createElement('button');
      out.type = 'button';
      out.className = 'sh-acct-out';
      out.textContent = 'Log out';
      out.addEventListener('click', function () {
        out.disabled = true; out.textContent = 'Logging out…';
        identity().then(function (ID) { return ID.logout(); }).catch(function () {
          // Library unreachable: clear what it keeps so the page reads as signed out.
          document.cookie = 'nf_jwt=; Max-Age=0; path=/';
          try { localStorage.removeItem('gotrue.user'); } catch (e) {}
        }).then(function () { location.reload(); });
      });
      wrap.appendChild(who); wrap.appendChild(out);
      el.appendChild(wrap);
    } else {
      var a = document.createElement('a');
      a.className = 'sh-acct-in';
      a.href = SITE + 'signin.html';
      a.textContent = 'Log in';
      el.appendChild(a);
    }
  }

  function mount(el) {
    if (!el || el.__shAccount) return;
    el.__shAccount = true;
    if (offline) { el.hidden = true; return; }
    // The cookie answers at once; the library then supplies the name, or
    // finds the sign-in has expired.
    render(el, cookieSaysSignedIn() ? true : null);
    identity().then(function (ID) { return ID.getUser(); })
      .then(function (user) { render(el, user || null); })
      .catch(function () { /* keep what the cookie said */ });
  }

  function mountAll() { Array.prototype.forEach.call(document.querySelectorAll('[data-sh-account]'), mount); }
  window.StoryholdAccount = { mount: mount, mountAll: mountAll, site: SITE };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAll);
  else mountAll();
  window.addEventListener('load', mountAll);
})();
