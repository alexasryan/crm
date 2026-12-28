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
      } else msg.textContent = tr("Check your email on this device.");
    } catch (err) {
      msg.textContent = fail(err);
    } finally {
      form.inert = false;
    }
  };
}
async function boot() {
  ready = false;
  notice("Loading…");
  try {
    const url = new URL(location.href),
      code = url.searchParams.get("code");
    if (
      code ||
      url.searchParams.has("error") ||
      location.hash.includes("access_token")
    )
      history.replaceState(null, "", location.pathname);
    if (code) {
      const { data, error } = await supa.auth.exchangeCodeForSession(code);
      if (error) throw error;
      if (
        data.redirectType === "recovery" ||
        data.redirectType === "PASSWORD_RECOVERY"
      ) {
        authForm("New password");
        notice("New password");
        return;
      }
    }
    if (!supa) throw Error();
    const {
      data: { session },
    } = await supa.auth.getSession();
    if (!session) {
      notice("");
      return;
    }
    const {
      data: { user },
      error,
    } = await supa.auth.getUser();
    if (error || !user?.email_confirmed_at) throw error;
    account = user.id;
    await reloadCloud();
  } catch (e) {
    notice(fail(e));
  } finally {
    ready = true;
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
  historyRows =
    (
      await supa
        .from("audit_log")
        .select("created_at,action")
        .order("created_at", { ascending: false })
        .limit(12)
    ).data || [];
  notice("");
  go(0);
}
async function persist() {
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
  let { error } = await supa.auth.signOut({ scope: "local" });
  if (error) {
    notice(fail(error));
    return;
  }
  location.replace(location.pathname);
}
function integration() {
  return (
    "<div class=stack><h2>ChatGPT · Sites MCP</h2><p>" +
    pairText("Сначала выберите разрешения. Код действителен 5 минут. Не отправляйте его в чат.", "Choose access first. The code expires in 5 minutes. Never send it in chat.") +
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
    "</select>" + pairPanel() + "<h3>" +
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
    cloud &&
    (event === "SIGNED_OUT" ||
      (session?.user?.id && session.user.id !== account))
  ) {
    document.body.hidden = true;
    location.replace(location.pathname);
  }
});

function pairText(ru,en){return lang==='ru'?ru:en}
function pairPanel(){
 if(mode==='off')return '';
 queueMicrotask(()=>pairAction('status'));
 return '<div class=stack id=pairbox><div role=status></div><div class=stack id=pairbuttons></div></div>';
}
async function pairAction(action){
 const box=document.getElementById('pairbox');
 if(!cloud||!box||box.inert)return;
 if(action==='cancel'&&!confirm(pairText('Отменить код и отключить привязку?','Cancel code and unlink?')))return;
 const label=box.querySelector('[role=status]'),controls=box.querySelector('#pairbuttons');
 box.inert=true;controls.replaceChildren();label.textContent=tr('Loading…');
 const add=(text,callback)=>{const button=document.createElement('button');button.type='button';button.textContent=text;button.onclick=callback;controls.append(button)};
 let code='',fingerprint=null;
 try{
 if(action==='issue'){
  code=Array.from(crypto.getRandomValues(new Uint8Array(20)),x=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[x&31]).join('');
  fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))),x=>x.toString(16).padStart(2,'0')).join('');
 }
 const {data,error}=await supa.rpc('prism_pair',{action,fingerprint});
 if(!box.isConnected)return;
 if(error)throw error;
 label.textContent=({
 linked:pairText('ChatGPT подключён','ChatGPT linked'),
 pending:pairText('Ожидается привязка','Waiting for connection'),
 none:pairText('Привязки нет','Not linked'),
 slow:pairText('Подождите 30 секунд','Wait 30 seconds')
 })[data];
 if(code&&data==='pending'){
  const field=document.createElement('input');
  field.readOnly=true;field.value=code;field.autocomplete='off';
  field.setAttribute('aria-label',pairText('Код привязки','Pairing code'));
  field.onclick=()=>field.select();
  controls.append(field);
  add(pairText('Скопировать код','Copy code'),async()=>{try{await navigator.clipboard.writeText(field.value);label.textContent=pairText('Скопировано','Copied')}catch{field.select()}});
  setTimeout(()=>{field.value='';if(field.isConnected)pairAction('status')},300000)
 }
 if(data==='pending'){
 const a=document.createElement('a');a.href='https://prism-crm-7g42.warmmacaron4.chatgpt.site/link';a.target='_blank';a.rel='noopener noreferrer';a.style.color='inherit';a.textContent=pairText('Открыть приватную страницу ChatGPT','Open private ChatGPT linking page');controls.append(a);
 }
 if(data!=='linked')add(pairText('Получить новый код','Get new code'),()=>pairAction('issue'));
 if(data!=='none')add(data==='linked'?pairText('Отключить привязку','Unlink'):pairText('Отменить код','Cancel code'),()=>pairAction('cancel'));
 }catch{label.textContent=pairText('Не удалось проверить привязку','Link status unavailable')}
 finally{box.inert=false;add(pairText('Проверить статус','Check status'),()=>pairAction('status'))}
}
window.addEventListener('pageshow',()=>{if(document.getElementById('pairbox'))pairAction('status')});
