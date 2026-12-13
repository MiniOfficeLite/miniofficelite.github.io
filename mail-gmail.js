
(() => {
  "use strict";

  // Public ID of the site's Google OAuth web client. A company can also configure its own in the app.
  const siteClientId = "";
  const storageKey = "office_lite_gmail_connection";
  const composeScope = "https://www.googleapis.com/auth/gmail.compose";
  const clientIdPattern = /^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;
  const emailPattern = /^[^@<>\s]+@[^@<>\s]+$/;
  const gmailHome = "https://mail.google.com/";
  const attachmentLimit = 24 * 1024 * 1024;
  const connect = byId("mail-connect");
  const setup = byId("gmail-setup");
  const configure = byId("gmail-setup-options");
  const configForm = byId("gmail-config-form");
  const clientInput = byId("gmail-client-id");
  const authorize = byId("gmail-authorize");
  const forget = byId("gmail-forget");
  const setupStatus = byId("gmail-setup-status");
  const accountStatus = byId("mail-gmail-state");
  const createDraft = byId("mail-gmail-draft");
  const openDrafts = byId("mail-gmail-drafts");
  const openWebmail = byId("gmail-open-webmail");
  const closeMail = byId("mail-close");
  let connection = readConnection();
  let account = null;
  let identityLoad = null;
  let authBusy = false;
  let draftBusy = false;
  let completedDraft = null;
  let expiryTimer;

  function readConnection() {
    try {
      const value = JSON.parse(localStorage.getItem(storageKey));
      const clientId = clientIdPattern.test(value?.clientId ?? "") ? value.clientId : siteClientId;
      return { clientId, email: typeof value?.email === "string" && emailPattern.test(value.email) ? value.email : "" };
    } catch {
      return { clientId: siteClientId, email: "" };
    }
  }

  function rememberConnection() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(connection));
      return true;
    } catch {
      return false;
    }
  }

  function gmailUrl(drafts = false) {
    if (!connection.email && !drafts) return gmailHome;
    const url = new URL("/mail/u/", gmailHome);
    if (connection.email) url.searchParams.set("authuser", connection.email);
    if (drafts) url.hash = "drafts";
    return url.href;
  }

  function authorized() {
    return account && account.expiresAt > Date.now() ? account : null;
  }

  function syncControls() {
    const sender = authorized();
    const isCreated = completedDraft?.file === mailAttachment && completedDraft?.email === sender?.email;
    connect.hidden = false;
    connect.textContent = sender ? "Email settings" : connection.email ? "Reconnect email" : "Connect email";
    connect.disabled = draftBusy;
    accountStatus.hidden = !sender;
    accountStatus.textContent = sender ? "From " + sender.email : "";
    openDrafts.hidden = !isCreated;
    openDrafts.href = gmailUrl(true);
    openWebmail.href = gmailUrl();
    createDraft.hidden = !sender || !mailAttachment || isCreated;
    createDraft.disabled = draftBusy;
    if (!createDraft.hidden && mailStatus.dataset.state === "ready") {
      setMailStatus(mailAttachment.name + " is ready. Select Create Gmail draft with attachment.", "ready");
    }
    mailShare.classList.toggle("primary", createDraft.hidden);
  }

  function getIdentityLibrary() {
    if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2);
    if (!identityLoad) {
      identityLoad = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        const fail = () => {
          clearTimeout(timer);
          script.remove();
          reject(new Error("Google sign-in could not load. Check your connection and try again."));
        };
        const timer = setTimeout(fail, 15000);
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.referrerPolicy = "origin";
        script.onload = () => {
          if (!window.google?.accounts?.oauth2) return fail();
          clearTimeout(timer);
          resolve(window.google.accounts.oauth2);
        };
        script.onerror = fail;
        document.head.append(script);
      }).catch(error => {
        identityLoad = null;
        throw error;
      });
    }
    return identityLoad;
  }

  function refreshSetup(message = "") {
    const sender = authorized();
    forget.hidden = !connection.email;
    forget.disabled = authBusy;
    authorize.hidden = !connection.clientId || !window.isSecureContext;
    authorize.disabled = authBusy || !window.google?.accounts?.oauth2;
    clientInput.disabled = authBusy;
    clientInput.value = connection.clientId;
    authorize.textContent = sender ? "Switch Gmail account" : connection.email ? "Reconnect Gmail" : "Connect Gmail";
    if (message) {
      setupStatus.textContent = message;
    } else if (sender) {
      setupStatus.textContent = "Connected as " + sender.email + ".";
    } else if (!window.isSecureContext) {
      setupStatus.textContent = "Open the online OfficeLite app to connect Gmail.";
    } else if (!connection.clientId) {
      setupStatus.textContent = "Gmail draft creation requires a one-time Google OAuth setup.";
    } else {
      setupStatus.textContent = connection.email
        ? "Reconnect " + connection.email + " to create drafts in this session."
        : "Connect a personal Gmail or Google Workspace account.";
    }
    syncControls();
  }

  async function prepareGoogleSignIn(message = "") {
    refreshSetup(message);
    if (authorize.hidden || window.google?.accounts?.oauth2) return;
    try {
      await getIdentityLibrary();
      if (setup.open) refreshSetup(message);
    } catch (error) {
      if (setup.open) refreshSetup(error.message);
    }
  }

  function requestGoogleToken(oauth, switchAccount) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Google sign-in timed out. Try again.")), 90000);
      const finish = (handler, value) => {
        clearTimeout(timer);
        handler(value);
      };
      try {
        oauth.initTokenClient({
          client_id: connection.clientId,
          scope: "openid email " + composeScope,
          include_granted_scopes: false,
          prompt: switchAccount || !connection.email ? "select_account" : "",
          login_hint: switchAccount ? undefined : connection.email || undefined,
          callback: token => finish(resolve, token),
          error_callback: error => finish(reject, new Error(error.type === "popup_failed_to_open"
            ? "Allow the Google sign-in window to open, then try again."
            : "Google sign-in did not finish."))
        }).requestAccessToken();
      } catch {
        finish(reject, new Error("Could not start Google sign-in. Check the client ID and try again."));
      }
    });
  }

  async function googleRequest(url, token, options = {}) {
    return fetch(url, {
      ...options,
      headers: { ...options.headers, Authorization: "Bearer " + token },
      credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(60000)
    });
  }

  async function connectAccount() {
    const oauth = window.google?.accounts?.oauth2;
    if (authBusy || !oauth || !connection.clientId) return;
    const switchAccount = Boolean(authorized());
    authBusy = true;
    refreshSetup("Waiting for Google sign-in…");
    try {
      const token = await requestGoogleToken(oauth, switchAccount);
      if (token.error || !token.access_token) throw new Error("Google did not authorize OfficeLite. Check your account or contact your administrator.");
      if (!oauth.hasGrantedAllScopes(token, composeScope)) throw new Error("Allow Gmail draft access to create an attachment draft.");
      const response = await googleRequest("https://openidconnect.googleapis.com/v1/userinfo", token.access_token);
      if (!response.ok) throw new Error("Could not verify the sender account.");
      const identity = await response.json();
      if (identity.email_verified !== true || !emailPattern.test(identity.email ?? "")) {
        throw new Error("Google did not return a verified email address.");
      }
      const lifetime = Math.min(3600, Number(token.expires_in)) * 1000 - 15000;
      if (!(lifetime > 0)) throw new Error("The Google session expired. Try connecting again.");
      account = { email: identity.email, token: token.access_token, expiresAt: Date.now() + lifetime };
      connection.email = account.email;
      clearTimeout(expiryTimer);
      expiryTimer = setTimeout(() => {
        account = null;
        refreshSetup();
      }, lifetime);
      const saved = rememberConnection();
      refreshSetup(saved ? "" : "Connected as " + account.email + " for this session.");

    } catch (error) {
      setupStatus.textContent = error.message || "Could not connect your Google account.";
    } finally {
      authBusy = false;
      forget.disabled = authorize.disabled = clientInput.disabled = false;
      if (authorized()) authorize.textContent = "Switch Gmail account";
      syncControls();
    }
  }

  function base64Url(bytes) {
    return xlsxBytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  async function encodeGmailDraft(file, sender) {
    const boundary = "OfficeLite_" + crypto.randomUUID();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const asciiName = (file.name.replace(/[^A-Za-z0-9 ._-]/g, "_").slice(0, 100) || "attachment").trim();
    const utf8Name = encodeURIComponent(file.name.toWellFormed()).replace(/['()*]/g, char =>
      "%" + char.charCodeAt(0).toString(16).toUpperCase());
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : "application/octet-stream";
    const content = xlsxBytesToBase64(bytes).match(/.{1,76}/g)?.join("\r\n") || "";
    const mime = [
      "From: " + sender, "Subject: OfficeLite attachment", "MIME-Version: 1.0",
      'Content-Type: multipart/mixed; boundary="' + boundary + '"', "",
      "--" + boundary, "Content-Type: text/plain; charset=UTF-8", "", "",
      "--" + boundary, "Content-Type: " + type, "Content-Transfer-Encoding: base64",
      'Content-Disposition: attachment; filename="' + asciiName + '";',
      " filename*=UTF-8''" + utf8Name, "", content, "--" + boundary + "--", ""
    ].join("\r\n");
    return base64Url(new TextEncoder().encode(mime));
  }

  async function createGmailDraft() {
    const file = mailAttachment;
    const sender = authorized();
    if (!file || draftBusy || completedDraft?.file === file && completedDraft.email === sender?.email) return;
    if (!sender) {
      syncControls();
      setMailStatus("Reconnect Gmail to create this draft.", "error");
      return;
    }
    if (file.size > attachmentLimit) {
      setMailStatus("This attachment exceeds OfficeLite’s 24 MB Gmail limit. Choose a smaller file or use Share file when available.", "error");
      return;
    }
    draftBusy = true;
    syncControls();
    closeMail.disabled = mailPrepare.disabled = mailScope.disabled = mailFormat.disabled = mailSavedFile.disabled = true;
    setMailStatus("Creating a draft in " + sender.email + "…", "working");
    try {
      const raw = await encodeGmailDraft(file, sender.email);
      const response = await googleRequest("https://gmail.googleapis.com/gmail/v1/users/me/drafts", sender.token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: { raw } })
      });
      if (response.status === 401) {
        account = null;
        setMailStatus("Your Gmail session expired. Reconnect email and try again.", "error");
        return;
      }
      if (!response.ok) {
        const message = response.status === 403
          ? "Gmail blocked draft creation. Check the granted permission, Gmail API setup or company policy."
          : response.status >= 500
            ? "Gmail did not confirm the draft. Check Gmail Drafts before trying again."
            : "Gmail could not create a draft with this attachment.";
        setMailStatus(message, "error");
        return;
      }
      completedDraft = { file, email: sender.email };
      setMailStatus("Draft created in " + sender.email + ". Open Gmail Drafts to choose a recipient and send.", "ready");
    } catch {
      setMailStatus("Gmail did not confirm the draft. Check Gmail Drafts before trying again.", "error");
    } finally {
      draftBusy = false;
      closeMail.disabled = mailPrepare.disabled = mailScope.disabled = mailFormat.disabled = mailSavedFile.disabled = false;
      syncControls();
    }
  }

  connect.addEventListener("click", () => {
    setup.showModal();
    void prepareGoogleSignIn();
  });
  configForm.addEventListener("submit", event => {
    event.preventDefault();
    if (authBusy) return;
    const clientId = clientInput.value.trim();
    if (!clientIdPattern.test(clientId)) {
      clientInput.setCustomValidity("Enter a public Google OAuth web client ID ending in apps.googleusercontent.com.");
      clientInput.reportValidity();
      return;
    }
    if (clientId !== connection.clientId) {
      connection = { clientId, email: "" };
      account = completedDraft = null;
      clearTimeout(expiryTimer);
    }
    const saved = rememberConnection();
    configure.open = false;
    void prepareGoogleSignIn(saved ? "Client ID saved on this device." : "Client ID available for this session.");
  });
  clientInput.addEventListener("input", () => clientInput.setCustomValidity(""));
  authorize.addEventListener("click", () => void connectAccount());
  forget.addEventListener("click", () => {
    if (authBusy) return;
    connection.email = "";
    account = completedDraft = null;
    clearTimeout(expiryTimer);
    rememberConnection();
    refreshSetup("Account forgotten on this device.");
  });
  byId("gmail-close").addEventListener("click", () => setup.close());
  createDraft.addEventListener("click", () => void createGmailDraft());
  mailDialog.addEventListener("cancel", event => {
    if (draftBusy) event.preventDefault();
  });
  mailDialog.addEventListener("office-mail-attachment", () => {
    if (!mailAttachment) completedDraft = null;
    syncControls();
  });
  syncControls();
})();
