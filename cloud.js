const supa = window.prismClient?.(
  "https://jyxbgmkuhcsjviqtuxom.supabase.co",
  "sb_publishable_IOXBlEketqVvRUPuG3nHrg_W4-iCfHA",
  {
    auth: {
      flowType: "pkce",
      detectSessionInUrl: false,
      storageKey: "prism-v2-session",
    },
  },
);
const redirect = "https://alexasryan.github.io/crm/";
let lang = localStorage.getItem("prism.lang") === "en" ? "en" : "ru",
  cloud = false,
  revision = 0,
  mode = "off",
  baseline,
  busy = false,
  account = "",
  historyRows = [],
  ready = false;
const locale = () => (lang === "ru" ? "ru-RU" : "en-US");
function language() {
  lang = lang === "ru" ? "en" : "ru";
  localStorage.setItem("prism.lang", lang);
  if (cloud) save();
  render();
}
function notice(s) {
  document.getElementById("notice").textContent = tr(s);
}
function fail(e) {
  return tr(
    {
      invalid_credentials: "Invalid sign-in",
      email_not_confirmed: "Confirm your email",
      over_email_send_rate_limit: "Too many emails",
      weak_password: "Use a stronger password",
      user_already_exists: "Already registered",
    }[e?.code] || "Request failed. Check your connection or email link.",
  );
}
function authForm(kind = "Sign in") {
  if (ready && !cloud) gate("guest");
  dialog.innerHTML =
    "<form class=stack>" +
    row(
      "<h2 id=heading>" + tr(kind) + "</h2>",
      btn("×", "dialog.close()", "", "type=button"),
    ) +
    (kind === "New password"
      ? ""
      : "<label>Email<input name=email required type=email autocomplete=email maxlength=254></label>") +
    (["Recover", "Resend"].includes(kind)
      ? ""
      : "<label>" +
        tr("Password") +
        '<input type=password required minlength=10 maxlength=128 autocomplete="' +
        (kind === "Sign in" ? "current-password" : "new-password") +
        '" name=password></label>') +
    "<button class=primary>" +
    tr("Continue") +
    "</button><div role=status></div><div class=tabs>" +
    ["Sign in", "Register", "Recover", "Resend"]
      .filter((x) => x !== kind)
      .map((x) => btn(tr(x), "authForm('" + x + "')", "flat", "type=button"))
      .join("") +
    "</div></form>";
  if (!dialog.open) dialog.showModal();
  let form = dialog.querySelector("form"),
    msg = form.querySelector("[role=status]");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const { email, password } = Object.fromEntries(new FormData(form));
    form.inert = true;
    if (kind === "Sign in" || kind === "Register") gate();
    msg.textContent = tr("Loading…");
    try {
      let { data, error } = await {
        "Sign in": () => supa.auth.signInWithPassword({ email, password }),
        Register: () =>
          supa.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: redirect },
          }),
        Recover: () =>
          supa.auth.resetPasswordForEmail(email, { redirectTo: redirect }),
        Resend: () =>
          supa.auth.resend({
            type: "signup",
            email,
            options: { emailRedirectTo: redirect },
          }),
        "New password": () => supa.auth.updateUser({ password }),
      }[kind]();
      if (error) throw error;
      if (data?.session || kind === "New password") {
        dialog.close();
        await boot();
      } else {
        if (kind === "Register") gate("guest");
        msg.textContent = tr("Check your email on this device.");
      }
    } catch (err) {
      gate("error");
      msg.textContent = fail(err);
    } finally {
      form.inert = false;
    }
  };
}
function gate(state = "loading") {
  ready = false;
  document.documentElement.setAttribute("data-starting", "");
  document.documentElement.lang = lang;
  document.title = "Prism CRM";
  if (page === 12) Teams.leave();
  page = 0;
  db = { rows: [] };
  baseline = null;
  historyRows = [];
  for (const selector of ["nav", "section", "#title", "#tools"]) $(selector).innerHTML = "";
  $("#q").value = "";
  notice("");
  const retry = btn(lang === "ru" ? "Повторить" : "Retry", "location.reload()");
  const login = btn(tr("Sign in"), "authForm()", "primary");
  $("#connection").innerHTML = state === "guest"
    ? "<p>" + login + btn(tr("Register"), "authForm('Register')") + "</p>" +
      btn(tr("Demo"), "openDemo()", "flat") + btn(lang === "ru" ? "EN" : "RU", "language();gate('guest')")
    : state === "error" ? "<p>" + fail() + "</p>" + retry + login
    : state === "logout" ? "<p>" + fail() + "</p>" + btn(tr("Sign out"),"logout()")
    : "<p>" + tr("Loading…") + "</p>";
}
function reveal() {
  if (leaving) return;
  ready = true;
  const inbox=cloud && location.hash==='#telegram'
  go(inbox?10:0);
  if(inbox) telegramPanel().then(()=>telegramInbox())
  document.documentElement.removeAttribute("data-starting");
}
function openDemo() {
  if (cloud || account || ready || dialog.open) return;
  try {
    db = JSON.parse(localStorage.getItem(key) || "null") || seed();
    if (!valid(db)) throw Error();
    reveal();
    save();
  } catch { gate("error"); }
}
let leaving = false;
window.addEventListener("pagehide", () => {
  leaving = true;
  dialog.close();
  gate();
});
window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });

async function boot() {
  gate();
  try {
    const url = new URL(location.href),
      code = url.searchParams.get("code");
    if (
      code ||
      url.searchParams.has("error") ||
      location.hash.includes("access_token")
    )
      history.replaceState(null, "", location.pathname);
    if (url.searchParams.has("error")) throw Error();
    if (code) {
      const { data, error } = await supa.auth.exchangeCodeForSession(code);
      if (error) throw error;
      if (
        data.redirectType === "recovery" ||
        data.redirectType === "PASSWORD_RECOVERY"
      ) {
        authForm("New password");
        $("#connection").innerHTML = btn(tr("New password"), "authForm('New password')");
        return;
      }
    }
    if (!supa) throw Error();
    const {
      data: { session }, error: sessionError,
    } = await supa.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session) {
      gate("guest");
      return;
    }
    const {
      data: { user },
      error,
    } = await supa.auth.getUser();
    if (error || !user?.email_confirmed_at || user.id !== session.user.id) throw error;
    account = user.id;
    await reloadCloud();
  } catch (e) {
    cloud = false;
    account = "";
    gate("error");
  }
}
async function reloadCloud() {
  let { data, error } = await supa.rpc("snapshot");
  if (error || !data) throw error;
  const { prefs, rows } = data;
  let next = { dark: prefs.dark, goal: prefs.goal, rows };
  if (!valid(next)) throw Error();
  revision = data.revision;
  mode = prefs.access_mode;
  lang = prefs.lang || lang;
  localStorage.setItem("prism.lang", lang);
  db = next;
  baseline = structuredClone(db);
  cloud = true;
  const audit = await supa
        .from("audit_log")
        .select("created_at,action")
        .order("created_at", { ascending: false })
        .limit(12);
  if (audit.error) throw audit.error;
  historyRows = audit.data || [];
  reveal();
}
async function persist() {
  if (!ready) return;
  if (!cloud) {
    localStorage.setItem(key, JSON.stringify(db));
    return;
  }
  if (busy) return;
  busy = true;
  document.querySelector("main").inert = true;
  notice("Saving…");
  try {
    let old = new Map(baseline.rows.map((r) => [r.id, JSON.stringify(r)])),
      ids = new Set(db.rows.map((r) => r.id));
    const changes = db.rows.filter((r) => old.get(r.id) !== JSON.stringify(r)),
      removed = [...old.keys()].filter((id) => !ids.has(id));
    const { data, error } = await supa.rpc("commit_changes", {
      expected: revision,
      changes,
      removed,
      prefs: { lang, dark: db.dark, goal: db.goal, access_mode: mode },
    });
    if (error) throw error;
    revision = data;
    baseline = structuredClone(db);
    notice("Saved");
  } catch (e) {
    db = structuredClone(baseline);
    render();
    notice("Changes not saved. Reload to refresh.");
    document.querySelector("main").inert = true;
    document.querySelector("nav").inert = true;
    return;
  } finally {
    busy = false;
  }
  document.querySelector("main").inert = false;
}
async function logout() {
  if (busy) return;
  leaving = true;
  dialog.close();
  gate();
  try {
    const { error } = await supa.auth.signOut({ scope: "local" });
    if (error) throw error;
  } catch {
    gate("logout");
    return;
  }
  location.replace(location.pathname);
}
function integration() {
  return (
    "<div class=stack><h2>ChatGPT · Sites MCP</h2><p>" +
    (lang==='ru'?'Выберите доступ. Попросите ChatGPT начать привязку Prism. Подтвердите только код из собственного чата. Отключение разрывает связь.':'Choose access, then ask ChatGPT to begin Prism pairing. Only confirm your own chat’s code. Off unlinks the account.') + '</p>' +
    (mode==='off'?'':btn(lang==='ru'?'Привязать ChatGPT':'Link ChatGPT','confirmPair()')) + '<p>' +
    '</p><select aria-label="ChatGPT" onchange="changeMode(this.value)">' +
    ["off", "read", "write"]
      .map(
        (x) =>
          '<option value="' +
          x +
          '" ' +
          (x === mode ? "selected" : "") +
          ">" +
          tr(x) +
          "</option>",
      )
      .join("") +
    "</select><h3>" +
    tr("History") +
    "</h3>" +
    historyRows
      .map(
        (x) =>
          "<small>" +
          new Date(x.created_at).toLocaleString(locale()) +
          " · " +
          esc(x.action) +
          "</small>",
      )
      .join("") +
    "</div>"
  );
}
function changeMode(next) {
  if (next === "off" || confirm(tr("Allow ChatGPT access?") + " " + tr(next))) {
    mode = next;
    save();
  }
  render();
}
async function restore(input) {
  try {
    let f = input.files[0];
    if (!f) return;
    if (f.size > 2000000) throw Error();
    let d = JSON.parse(await f.text());
    if (!valid(d)) throw Error();
    let known = new Set(db.rows.map((r) => r.id)),
      fresh = d.rows.filter((r) => !known.has(r.id)),
      preview = types
        .map((t) => tr(t) + " " + fresh.filter((x) => x.type === t).length)
        .join(" · ");
    if (!fresh.length) return alert(tr("No new records"));
    const next = { ...db, rows: [...fresh, ...db.rows] };
    if (!valid(next)) throw Error();
    if (
      confirm(
        tr("Add these records?") +
          "\n" +
          preview +
          "\n" +
          tr("Skipped IDs") +
          " " +
          (d.rows.length - fresh.length) +
          "\n" +
          fresh
            .slice(0, 4)
            .map((x) => x.name.slice(0, 40))
            .join("\n"),
      )
    ) {
      db = next;
      await save();
      go(0);
    }
  } catch {
    alert(tr("Invalid backup"));
  } finally {
    input.value = "";
  }
}

supa?.auth.onAuthStateChange((event, session) => {
  if (
    !leaving &&
    (event === "SIGNED_OUT" ||
      (session?.user?.id && (account || ready) && session.user.id !== account))
  ) {
    leaving = true;
    if (typeof go === "function") {
      dialog.close();
      gate();
    }
    location.replace(location.pathname);
  }
});

async function confirmPair(){
 if (!cloud || busy || mode==='off') return;
 const ru=lang==='ru';
 const code=prompt(ru?'Вставьте код из собственного чата Prism (5 минут)':'Paste your own Prism chat reference (5 minutes)')?.trim();
 if (!code) return;
 if (!/^[a-f0-9]{32}$/.test(code)) return alert(ru?'Неверный формат':'Invalid format');
 if (!confirm((ru?'Предоставить этому аккаунту ChatGPT доступ к вашим данным? Не подтверждайте чужие коды. ':'Grant this ChatGPT account access? Never confirm someone else’s code. ')+tr(mode))) return;
 const {data,error}=await supa.rpc('confirm_prism_pair',{code});
 if(error || data!==true) return alert(ru?'Проверьте доступ и срок кода. Для замены связи сначала отключите доступ.':'Check access and expiry. To replace a link, turn access off first.');
 alert(ru?'ChatGPT подключён':'ChatGPT linked');
 location.reload();
}
