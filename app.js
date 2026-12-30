const $ = (s) => document.querySelector(s),
  dialog = $("dialog"),
  main = $("section");
const pages = [
  "Overview",
  "Contacts",
  "Pipeline",
  "Companies",
  "Inbox",
  "Calendar",
  "Tasks",
  "Reports",
  "Forecast",
  "Quotes",
  "Settings",
  "Deals",
  "Teams",
  "AI prospecting",
];
const glyphs =
  "house users chart-no-axes-column building-2 mail calendar square-check chart-pie target tag settings layers users search".split(
    " ",
  );
const stages = [
    "Lead",
    "Qualified",
    "Proposal",
    "Negotiation",
    "Closed won",
    "Lost",
  ],
  prob = [15, 35, 60, 80, 100, 0];
const types = ["Contacts", "Companies", "Deals", "Tasks", "Quotes", "Inbox"],
  states = {
    Contacts: ["Lead", "Customer", "Qualified", "At risk"],
    Companies: ["Prospect", "Client", "Partner"],
    Deals: stages,
    Tasks: ["Open", "Done"],
    Quotes: ["Draft", "Accepted", "Declined"],
    Inbox: ["Unread", "Read"],
  };
const today = new Date(),
  date = (d) =>
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-"),
  now = date(today),
  month = now.slice(0, 7);
const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const money = (n) =>
    new Intl.NumberFormat(locale(), {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(n),
  short = (n) =>
    n < 10000
      ? money(n)
      : new Intl.NumberFormat(locale(), {
          style: "currency",
          currency: "USD",
          notation: "compact",
          maximumFractionDigits: 1,
        }).format(n);
const uid = () => crypto.randomUUID(),
  key = "prism.demo.1",
  icon = (n) => icons[n],
  av = (n) =>
    "<span class=avatar>" +
    esc(
      n
        .split(" ")
        .map((v) => v[0])
        .join("")
        .slice(0, 2),
    ) +
    "</span>";
function seed() {
  const db = { goal: 600000, dark: false, rows: [] };
  function add(
    type,
    name,
    s,
    company = "",
    amount = 0,
    contact = "",
    day = now,
    note = "",
    time = "12:00",
  ) {
    const id = uid();
    db.rows.push({
      id,
      type,
      name,
      status: states[type][s],
      company,
      amount,
      contact,
      day,
      note,
      time,
    });
    return id;
  }
  const co =
    "Northwind|Atlas Field|Lumen Health|Orchid Studio|Solace|Bluepeak|Helix Bio|Kitepay|Verdant Foods|Piloz|Monarch|Cloudline"
      .split("|")
      .map((n, i) => add("Companies", n, i % 3));
  const people =
    "Elena Novak|Daniel Reyes|Amara Okafor|Karim Haddad|Sofia Marino|Peter Lund|Arjun Mehta|Noah Ferreira|Clara Weiss|Diego Alvarez|Lina Park|Jo Chen".split(
      "|",
    );
  const ids = people.map((n, i) =>
    add(
      "Contacts",
      n,
      i % 4,
      co[i],
      0,
      "",
      now,
      n.split(" ")[0].toLowerCase() + "@example.com",
    ),
  );
  const names =
    "Agency API pilot|Bluepeak expansion|Lumen Health rollout|Northwind renewal|Supply chain suite|Studio workspace|Analytics add-on|120 seats|Team plan · 45 seats|2 clinics pilot|POS integration|Partner license|Cloud migration|Research seats|Regional launch|Platform upgrade".split(
      "|",
    );
  names.forEach((n, i) => {
    let j = [4, 5, 2, 0, 8, 3, 6, 1, 7, 9, 10, 11, 0, 6, 3, 5][i];
    add(
      "Deals",
      n,
      i % 4,
      co[j],
      [
        9800, 18200, 36500, 48000, 7500, 12400, 14800, 29900, 12000, 8100,
        21000, 16700, 85000, 26100, 54000, 70500,
      ][i],
      ids[j],
      date(
        new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() + i * 5,
        ),
      ),
      "Confirm scope and schedule the next review.",
    );
  });
  [
    62000, 71000, 59000, 82000, 75000, 91000, 74000, 86500, 79000, 151000,
    158000, 173400,
  ].forEach((a, i) => {
    for (let k = 0; k < 4; k++) {
      let j = (i + k) % 12;
      add(
        "Deals",
        ["Enterprise license", "Agency plan", "Starter plan", "Support"][k],
        4,
        co[j],
        a / 4,
        ids[j],
        date(
          new Date(
            today.getFullYear(),
            today.getMonth() - 11 + i,
            Math.min(1 + k * 7, i === 11 ? today.getDate() : 28),
          ),
        ),
      );
    }
  });
  for (let i = 0; i < 19; i++)
    add(
      "Deals",
      "Archived pilot " + (i + 1),
      5,
      co[i % 12],
      12000,
      ids[i % 12],
      date(new Date(today.getFullYear(), today.getMonth() - (i % 12), 1)),
    );
  [
    "Demo · Lumen Health",
    "Call · Atlas Field",
    "Northwind renewal",
    "Pipeline review",
  ].forEach((n, i) =>
    add(
      "Tasks",
      n,
      0,
      co[[2, 1, 0, 3][i]],
      0,
      ids[[2, 1, 0, 3][i]],
      now,
      "",
      ["11:30", "14:00", "15:30", "17:00"][i],
    ),
  );
  people.slice(0, 5).forEach((n, i) => {
    add(
      "Inbox",
      n,
      i % 2,
      co[i],
      0,
      ids[i],
      now,
      [
        "Can we review the renewal this afternoon?",
        "Please share the updated timeline.",
        "The team confirmed the pilot. Can we add 12 seats?",
        "Thank you for the demo!",
        "Could you prepare a quote for 50 users?",
      ][i],
    );
    add("Quotes", "Q-10" + i, i % 3, co[i], (i + 2) * 3100, ids[i]);
  });
  return db;
}
let db = { rows: [] },
  page = 0,
  search = "",
  filter = "",
  focusId = "",
  stage = 0,
  day = now;
const content = (v) => "<span data-content>" + esc(v) + "</span>",
  save = persist,
  all = (t) => db.rows.filter((r) => r.type === t),
  get = (id) => db.rows.find((r) => r.id === id),
  nameOf = (id) => get(id)?.name || "",
  sum = (a) => a.reduce((s, r) => s + r.amount, 0),
  weighted = (a) =>
    a.reduce(
      (s, r) => s + (r.amount * prob[stages.indexOf(r.status)]) / 100,
      0,
    );
const btn = (label, action, c = "", attr = "") =>
    '<button class="' +
    c +
    '" onclick="' +
    action +
    '" ' +
    attr +
    ">" +
    label +
    "</button>",
  goBtn = (label, i, c = "") => btn(label, "go(" + i + ")", c),
  navBtn = (i) =>
    btn(
      icon(glyphs[i]) + "<span class=mobile>" + (i===2?"Deals":pages[i]) + "</span>",
      "go(" + i + ")",
      (page === i ? "selected " : "") +
        ([0, 1, 2, 6].includes(i) ? "" : "desktop"),
      'title="' + pages[i] + '" aria-label="' + pages[i] + '"',
    );
const card = (html, c = "") => '<div class="card ' + c + '">' + html + "</div>",
  row = (...parts) => '<div class="row spread">' + parts.join("") + "</div>",
  tag = (n) => "<span class=badge>" + esc(n) + "</span>",
  empty = "<p class=sub>No records</p>",
  track = (p) =>
    '<div class=track><div style="width:' +
    Math.min(100, p) +
    '%"></div></div>',
  editBtn = (r, label, c = "item", attr = "") =>
    btn(label, "edit('" + r.type + "','" + r.id + "')", c, attr);
function go(i) {
  if(page===12) Teams.leave();
  page = i;
  filter = search = focusId = "";
  $("#q").value = "";
  $("#find").className = "";
  dialog.close();
  render();
  scrollTo(0, 0);
}
function toggle() {
  db.dark = !db.dark;
  save();
  render();
}
function menu() {
  dialog.innerHTML =
    "<h2 id=heading>Workspace</h2>" +
    [4,12,13,10].map(i=>goBtn(icon(glyphs[i])+tr(pages[i]),i,"item")).join("")+
    "<details><summary>"+(lang==="ru"?"Другие разделы":"Other sections")+"</summary>"+
    [3,5,7,8,9,11].map(i=>goBtn(icon(glyphs[i])+(i===11?(lang==="ru"?"Список сделок":"Deal list"):tr(pages[i])),i,"item")).join("")+"</details>";
  translate(dialog);
  dialog.showModal();
}
$("#find").innerHTML =
  icon("search") +
  '<input id=q type=search placeholder="Search records…" aria-label="Search records"><small>⌘K</small>';
$("#q").oninput = (e) => {
  search = e.target.value.trim().toLowerCase();
  focusId = "";
  render();
};
function find() {
  if(page>=12)return;
  $("#find").className = "open";
  $("#q").focus();
}
onkeydown = (e) => {
  if (!ready) return;
  if (
    !busy &&
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === "k" &&
    !dialog.open
  ) {
    e.preventDefault();
    find();
  }
};
const match = (r) =>
  [r.name, r.status, nameOf(r.company), nameOf(r.contact), r.note]
    .join(" ")
    .toLowerCase()
    .includes(search);
function render() {
  if (!ready) return;
  draw();
  translate($("main"));
  translate($("nav"));
}
function draw() {
  document.title = cloud ? "Prism CRM" : "Prism CRM · " + tr("Demo");
  document.body.className = db.dark ? "dark" : "";
  $("nav").innerHTML =
    "<div class=pill>" +
    btn(icon("layers"), "go(0)", "primary", 'aria-label="Prism"') +
    "</div><div class=pill>" +
    [0, 1, 2, 6, 4, 12, 13].map(navBtn).join("") +
    btn(icon("ellipsis") + tr("More"), "menu()", "", 'aria-label="'+tr("More")+'"') +
    "</div><div class=pill>" +
    navBtn(10) +
    btn(av("Alex Sky"), "go(10)", "", 'aria-label="Profile"') +
    "</div>";
  $("#title").innerHTML =
    "<small class=mobile>Prism · DEMO</small><h1>" +
    (page === 0
      ? "<span class=desktop>Good " +
        (today.getHours() < 12
          ? "morning"
          : today.getHours() < 18
            ? "afternoon"
            : "evening") +
        ", Alex</span><span class=mobile>Overview</span>"
      : pages[page]) +
    "</h1> <small class=desktop> &nbsp; Prism CRM · DEMO</small>";
  $("#tools").innerHTML =
    btn(lang === "ru" ? "EN" : "RU", "language()") +
    btn(tr(cloud ? "Sign out" : "Sign in"), cloud ? "logout()" : "authForm()") +
    btn(icon("search"), "find()", "mobile", 'aria-label="Search"') +
    btn(
      icon(db.dark ? "sun" : "moon"),
      "toggle()",
      "",
      'aria-label="Switch theme"',
    ) +
    goBtn(icon("settings"), 10, "desktop", "");
  if (cloud) {
    $("#title").innerHTML =
      "<h1>" +
      tr(pages[page]) +
      "</h1> <small>Prism · " +
      tr("Personal") +
      "</small>";
    $("nav").lastElementChild.lastElementChild.remove();
  }
  document.body.classList.toggle('teams-page', page>=12);
  if(page===13){
    $('#title').innerHTML='<h1>'+tr(pages[13])+'</h1>';
    main.innerHTML='<div id="prospects" class="stack"></div>';
    if(cloud) Prospects.mount($('#prospects'));
    else $('#prospects').innerHTML=btn(tr('Sign in'),'authForm()','primary');
    return;
  }
  if(page===12){
    $('#title').innerHTML='<h1>'+tr('Teams')+'</h1>';
    main.innerHTML='<div class="team" id="team-panel"></div>';
    if(cloud) Teams.mount();
    else $('#team-panel').innerHTML=card('<h2>'+tr("Teams")+'</h2><p>'+(lang==='ru'?'Войдите, чтобы открыть свои команды или принять приглашение.':'Sign in to manage your teams or accept an invitation.')+'</p>'+btn(tr('Sign in'),'authForm()','primary')+goBtn(tr('Overview'),0));
    return;
  }
  let t =
    page === 5 ? "Tasks" : types.includes(pages[page]) ? pages[page] : "Deals";
  const tabs = (arr) =>
    "<div class=tabs>" +
    arr
      .map((i) =>
        goBtn(
          i === 2 ? "Board" : i === 11 ? "List" : pages[i],
          i,
          page === i ? "selected" : "",
        ),
      )
      .join("") +
    "</div>";
  const controls =
    page === 0 || page === 7
      ? tabs([0, 7, 8])
      : [2, 11, 8].includes(page)
        ? tabs([2, 11, 8])
        : page === 10
          ? "<b>" + tr(cloud ? "Personal" : "Local workspace") + "</b>"
          : "<b>" + all(t).length + " " + t.toLowerCase() + "</b>";
  const select =
    types.includes(pages[page]) && page !== 4
      ? '<select aria-label="Filter by status" onchange="filter=this.value;focusId=\'\';render()"><option value="">All statuses</option>' +
        options(states[t], filter) +
        "</select>"
      : "";
  main.innerHTML =
    "<div class=actions>" +
    controls +
    (page===4&&cloud?btn("Telegram","go(10);telegramPanel().then(()=>telegramInbox())"):"") +
    select +
    (page === 10
      ? ""
      : btn(icon("download") + " Export", "exportData()", "desktop") +
        btn(
          icon("plus") +
            " New " +
            ({ Companies: "company", Inbox: "draft" }[t] ||
              t.slice(0, -1).toLowerCase()),
          "edit('" + t + "')",
          "primary",
        )) +
    "</div>" +
    (search && !types.includes(pages[page]) && page !== 2
      ? list("", db.rows.filter(match))
      : page === 0
        ? dashboard()
        : page === 7
          ? reports()
          : page === 2
            ? board()
            : page === 8
              ? forecast()
              : page === 10
                ? settings()
                : page === 5
                  ? calendar()
                  : list(
                      t,
                      all(t).filter(
                        (r) => match(r) && (!filter || r.status === filter),
                      ),
                    ));
}
const options = (a, v) =>
  a
    .map(
      (n) =>
        '<option value="' +
        esc(n) +
        '" ' +
        (n === v ? "selected" : "") +
        ">" +
        n +
        "</option>",
    )
    .join("");
function trend(data, mini = false) {
  let max = Math.max(1, ...data);
  return (
    '<div class="trend ' +
    (mini ? "mini" : "") +
    '">' +
    data
      .map(
        (n) =>
          '<i title="' +
          esc(n) +
          '" style="--h:' +
          (7 + (85 * n) / max) +
          '%"></i>',
      )
      .join("") +
    "</div>"
  );
}
function metric(i, n, v, a) {
  return card(
    "<div class=row><span class=ico>" +
      icon(i) +
      "</span>" +
      n +
      "</div>" +
      row("<strong>" + v + "</strong>", trend(a, true)),
    "metric",
  );
}
const active = () => all("Deals").filter((r) => stages.indexOf(r.status) < 4),
  won = () => all("Deals").filter((r) => r.status === stages[4]),
  months = Array.from(
    { length: 12 },
    (_, i) => new Date(today.getFullYear(), today.getMonth() - 11 + i, 1),
  ),
  label = (d) => d.toLocaleString(locale(), { month: "short" }),
  inMonth = (a, d) => a.filter((r) => r.day.startsWith(date(d).slice(0, 7)));
function dashboard() {
  let deals = all("Deals"),
    w = won(),
    open = active(),
    revenue = months.map((d) => sum(inMonth(w, d))),
    total = revenue.slice(-3).reduce((a, b) => a + b),
    pct = Math.round((total / db.goal) * 100),
    target = db.goal / 3,
    max = Math.max(...revenue, target) * 1.14,
    rate = Math.round(
      (w.length /
        Math.max(
          1,
          w.length + deals.filter((r) => r.status === "Lost").length,
        )) *
        100,
    );
  let cumulative = Array.from({ length: 42 }, (_, i) =>
    sum(
      w.filter(
        (r) =>
          r.day >= date(months[9]) &&
          r.day <=
            date(new Date(+months[9] + ((+today - +months[9]) * i) / 41)),
      ),
    ),
  );
  let hero = card(
    row(
      "<div class=row><span class=ico>" +
        icon("circle-dollar-sign") +
        "</span>Revenue won · 3 months</div>",
      tag(pct + "%"),
    ) +
      "<strong>" +
      money(total) +
      "</strong><span class=sub>of " +
      short(db.goal) +
      " goal · " +
      short(Math.abs(db.goal - total)) +
      (total >= db.goal ? " above" : " to go") +
      "</span>" +
      trend(cumulative) +
      row(...[9, 11].map((i) => "<small>" + label(months[i]) + "</small>")),
    "hero",
  );
  let metrics =
    "<div class=metrics>" +
    metric(
      "wallet",
      "Pipeline value",
      short(sum(open)),
      open.map((r) => r.amount),
    ) +
    metric(
      "trophy",
      "Win rate",
      rate + "%",
      months.map((d) =>
        Math.round(
          (100 * inMonth(w, d).length) / Math.max(1, inMonth(deals, d).length),
        ),
      ),
    ) +
    metric(
      "target",
      "Weighted",
      short(weighted(open)),
      open.map((r) => weighted([r])),
    ) +
    metric(
      "users",
      "Accounts",
      all("Companies").length,
      all("Companies").map(
        (c) => deals.filter((r) => r.company === c.id).length,
      ),
    ) +
    "</div>";
  let tasks = all("Tasks")
    .filter((r) => r.day === now && r.status === "Open")
    .sort((a, b) => a.time.localeCompare(b.time));
  let agenda = card(
    row(
      "<h2>Today</h2><small>" +
        today.toLocaleDateString(locale(), {
          weekday: "short",
          day: "numeric",
          month: "short",
        }) +
        "</small>",
      goBtn(tasks.length + " events", 5, "flat"),
    ) +
      (tasks
        .slice(0, 4)
        .map((r, i) =>
          editBtn(
            r,
            "<b>" +
              r.time +
              "</b><div class=grow>" +
              content(r.name) +
              "<small>" +
              content(nameOf(r.contact)) +
              "</small></div>" +
              av(nameOf(r.contact) || "A"),
            "item " + (!i ? "primary" : ""),
          ),
        )
        .join("") || empty),
    "today",
  );
  let chart = card(
    row(
      "<h2>Revenue vs target</h2>",
      "<small>Monthly goal · " + short(target) + "</small>",
    ) +
      "<small>Closed won · Last 12 months</small><br><br>" +
      row(
        ...["Total revenue", "Monthly avg", "Best month", "On target"].map(
          (n, i) =>
            "<div><small>" +
            n +
            "</small><h3>" +
            [
              short(sum(months.flatMap((d) => inMonth(w, d)))),
              short(revenue.reduce((a, b) => a + b) / 12),
              label(months[revenue.indexOf(Math.max(...revenue))]),
              revenue.filter((x) => x >= target).length + " of 12",
            ][i] +
            "</h3></div>",
        ),
      ) +
      '<div class=bars><span style="bottom:' +
      (target / max) * 100 +
      '%"></span>' +
      revenue
        .map(
          (v, i) =>
            '<i title="' +
            money(v) +
            '" style="height:' +
            (100 * v) / max +
            '%"><small>' +
            label(months[i]) +
            "</small></i>",
        )
        .join("") +
      "</div>",
  );
  let funnel = card(
    row("<h2>Pipeline</h2>", goBtn(short(sum(open)), 2, "flat")) +
      stages
        .slice(0, 5)
        .map((n, i) => {
          let a = deals.filter((r) => r.status === n);
          return (
            row(
              "<b>" + n + " <small>" + a.length + " deals</small></b>",
              short(sum(a)),
            ) + track((a.length / Math.max(1, deals.length)) * 100)
          );
        })
        .join("") +
      tag(open.length + " open deals"),
  );
  let top = all("Companies")
    .map((r) => [r, sum(w.filter((d) => d.company === r.id))])
    .sort((a, b) => b[1] - a[1]);
  return (
    "<div class=home>" +
    hero +
    metrics +
    agenda +
    "</div><div class=bottom>" +
    chart +
    funnel +
    card(
      row("<h2>Top accounts</h2>", "<small>Won</small>") +
        top
          .slice(0, 6)
          .map(([r, v], i) =>
            editBtn(
              r,
              av(r.name) +
                "<div class=grow>" +
                content(r.name) +
                "</div><b>" +
                short(v) +
                "</b>",
              i ? "item flat" : "item",
            ),
          )
          .join(""),
    ) +
    "</div>"
  );
}
function board() {
  let a = all("Deals").filter(match),
    open = active().filter(match);
  return (
    '<div class="actions desktop">' +
    tag(open.length + " open") +
    "<strong>" +
    short(sum(open)) +
    "</strong> Weighted " +
    short(weighted(open)) +
    '</div><div class="tabs mobile">' +
    stages
      .slice(0, 5)
      .map((s, i) =>
        btn(s, "stage=" + i + ";render()", stage === i ? "primary" : ""),
      )
      .join("") +
    "</div><br class=mobile><div class=board>" +
    stages
      .slice(0, 5)
      .map((s, i) => {
        let b = a
          .filter((r) => r.status === s)
          .sort((a, b) => b.day.localeCompare(a.day));
        return (
          '<div class="card ' +
          (stage === i ? "" : "hideStage") +
          '" ondragover="event.preventDefault();this.classList.add(\'over\')" ondragleave="this.classList.remove(\'over\')" ondrop="dropDeal(event,' +
          i +
          ')">' +
          row("<b>" + s + " · " + b.length + "</b>", short(sum(b))) +
          '<hr style="border:2px solid ' +
          ["#939aaa", "#75baff", "#b895f9", "#ffab73", "#64dcaa"][i] +
          ';border-radius:8px">' +
          btn("+ Add deal", "edit('Deals',''," + i + ")", "item flat") +
          b
            .map((r) =>
              editBtn(
                r,
                "<b>" +
                  content(r.name) +
                  "</b><small>" +
                  content(nameOf(r.company)) +
                  "</small><strong>" +
                  money(r.amount) +
                  "</strong>" +
                  track(prob[i]) +
                  row(
                    av(nameOf(r.contact) || "A") +
                      "<small>" +
                      new Date(r.day + "T12:00").toLocaleDateString(locale(), {
                        month: "short",
                        day: "numeric",
                      }) +
                      "</small>",
                    prob[i] + "%",
                  ),
                "item",
                "draggable=true ondragstart=\"event.dataTransfer.setData('text/plain','" +
                  r.id +
                  "')\"",
              ),
            )
            .join("") +
          "</div>"
        );
      })
      .join("") +
    "</div>"
  );
}
function dropDeal(e, i) {
  e.preventDefault();
  let r = get(e.dataTransfer.getData("text/plain"));
  if (r?.type === "Deals") {
    r.status = stages[i];
    save();
    stage = i;
    render();
  }
}
function list(t, a) {
  let r = a.find((r) => r.id === focusId) || a[0];
  if (!r) return card(empty);
  let info = card(
    "<div class=stack><div class=center>" +
      av(r.name) +
      "<h2>" +
      content(r.name) +
      "</h2>" +
      tag(r.status) +
      "</div>" +
      content(nameOf(r.company)) +
      " " +
      content(nameOf(r.contact)) +
      '<p style="white-space:pre-wrap">' +
      content(r.note) +
      "</p>" +
      r.day +
      " " +
      (r.type === "Tasks" ? r.time : "") +
      (r.amount ? "<strong>" + money(r.amount) + "</strong>" : "") +
      editBtn(
        r,
        r.type === "Inbox" ? "Open local thread" : "Edit details",
        "primary",
      ) +
      db.rows
        .filter((x) => x.contact === r.id || x.company === r.id)
        .map((x) => editBtn(x, content(x.name) + " · " + x.type))
        .join("") +
      "</div>",
  );
  return (
    "<div class=split>" +
    card(
      '<div class="record sub desktop"><span>Name</span><span>Company</span><span>Status</span><span>Amount / date</span></div>' +
        a
          .map((x) =>
            btn(
              "<span class=row>" +
                av(x.name) +
                content(x.name) +
                "</span><span>" +
                content(nameOf(x.company) || x.type) +
                "</span><span>" +
                tag(x.status) +
                "</span><b>" +
                (x.amount
                  ? money(x.amount)
                  : new Date(x.day + "T12:00").toLocaleDateString(locale())) +
                "</b>",
              "choose('" + x.id + "')",
              "record " + (x === r ? "selected" : "flat"),
            ),
          )
          .join(""),
    ) +
    info +
    "</div>"
  );
}
function choose(id) {
  focusId = id;
  let r = get(id);
  if (
    matchMedia("(max-width:840px)").matches ||
    ["Deals", "Tasks", "Inbox", "Quotes"].includes(r.type)
  )
    edit(r.type, id);
  else render();
}
function calendar() {
  let d = new Date(day + "T12:00"),
    y = d.getFullYear(),
    m = d.getMonth(),
    tasks = all("Tasks"),
    cells = "";
  for (let i = 0; i < new Date(y, m, 1).getDay(); i++) cells += "<span></span>";
  for (let i = 1; i <= new Date(y, m + 1, 0).getDate(); i++) {
    let v = date(new Date(y, m, i)),
      n = tasks.filter((x) => x.day === v).length;
    cells += btn(
      i + "<small>" + (n ? "• " + n : " ") + "</small>",
      "day='" + v + "';render()",
      v === day ? "primary" : "",
    );
  }
  return (
    "<div class=split>" +
    card(
      row(
        btn("←", "day='" + date(new Date(y, m - 1, 1)) + "';render()"),
        "<h2>" +
          label(d) +
          " " +
          y +
          "</h2>" +
          btn("→", "day='" + date(new Date(y, m + 1, 1)) + "';render()"),
      ) +
        '<br><div class="calendar center">' +
        ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]
          .map((n) => "<b>" + n + "</b>")
          .join("") +
        cells +
        "</div>",
    ) +
    card(
      "<h2>" +
        day +
        "</h2>" +
        (tasks
          .filter((r) => r.day === day)
          .sort((a, b) => a.time.localeCompare(b.time))
          .map((r) =>
            editBtn(r, r.time + " " + content(r.name) + tag(r.status)),
          )
          .join("") || empty),
    ) +
    "</div>"
  );
}
function forecast() {
  let a = active();
  return card(
    "<h2>Weighted forecast · " +
      money(weighted(a)) +
      "</h2><p>Open amount × stage probability · grouped by closing month</p><br>" +
      [...new Set(a.map((r) => r.day.slice(0, 7)))]
        .sort()
        .map((m) => {
          let b = a.filter((r) => r.day.startsWith(m));
          return (
            row(
              "<h3>" + m + "</h3>",
              money(weighted(b)) + " / " + money(sum(b)),
            ) + track((weighted(b) / Math.max(sum(b), 1)) * 100)
          );
        })
        .join("") +
      stages
        .slice(0, 4)
        .map((s, i) => tag(s + " " + prob[i] + "%"))
        .join(" "),
  );
}
function edit(t, id = "", i = 0) {
  let r = get(id) || {
    name: "",
    day: page === 5 ? day : now,
    time: "12:00",
    status: states[t][i],
    note: "",
    amount: 0,
  };
  const field = (key, label, type = "text") =>
    "<label>" +
    label +
    "<input required maxlength=100 name=" +
    key +
    " type=" +
    type +
    ' value="' +
    esc(r[key]) +
    '" ' +
    (type === "number" ? "min=0 max=999999999" : "") +
    "></label>";
  const link = (k, t) =>
    "<label>" +
    k +
    "<select name=" +
    k +
    '><option value="">None</option>' +
    all(t)
      .map(
        (x) =>
          '<option data-user value="' +
          x.id +
          '" ' +
          (x.id === r[k] ? "selected" : "") +
          ">" +
          esc(x.name) +
          "</option>",
      )
      .join("") +
    "</select></label>";
  dialog.innerHTML =
    "<form class=stack>" +
    row(
      "<h2 id=heading>" + t + " · " + (id ? "Details" : "New") + "</h2>",
      btn("✕", "dialog.close()", "", "type=button aria-label=Close"),
    ) +
    field("name", t === "Inbox" ? "Participant" : "Name") +
    (t !== "Companies" ? link("company", "Companies") : "") +
    (!["Companies", "Contacts"].includes(t)
      ? link("contact", "Contacts")
      : "") +
    (["Deals", "Quotes"].includes(t)
      ? field("amount", "Amount · USD", "number")
      : "") +
    "<label>Status<select name=status>" +
    options(states[t], r.status) +
    "</select></label>" +
    field("day", t === "Deals" ? "Close date" : "Date", "date") +
    (t === "Tasks" ? field("time", "Time", "time") : "") +
    "<label>" +
    (t === "Inbox" ? "Local conversation · nothing is sent" : "Notes / email") +
    "<textarea rows=3 maxlength=3000 name=note>" +
    esc(r.note) +
    "</textarea></label>" +
    (t === "Inbox"
      ? "<label>Local reply<input name=reply maxlength=500></label>"
      : "") +
    row(
      id
        ? btn("Delete", "removeRow('" + id + "')", "danger", "type=button")
        : "",
      "<button class=primary>Save</button>",
    ) +
    "</form>";
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    let o = Object.fromEntries(new FormData(e.target));
    o.name = o.name.trim();
    if (o.reply) o.note += "\nYou · " + o.reply;
    delete o.reply;
    let x = {
      company: "",
      contact: "",
      time: "12:00",
      ...o,
      amount: Number(o.amount || 0),
      type: t,
      id: id || uid(),
    };
    let next = {
      ...db,
      rows: id ? db.rows.map((z) => (z.id === id ? x : z)) : [x, ...db.rows],
    };
    if (!valid(next))
      return alert(tr("Check the name, date and field lengths."));
    db = next;
    save();
    dialog.close();
    focusId = x.id;
    if (t === "Deals") stage = Math.min(4, stages.indexOf(x.status));
    if (t === "Tasks") day = x.day;
    filter = "";
    render();
  };
  translate(dialog);
  dialog.showModal();
}
function removeRow(id) {
  if (!confirm(tr("Delete this record? Linked records will remain."))) return;
  db.rows = db.rows.filter((r) => r.id !== id);
  for (let r of db.rows)
    for (let k of ["contact", "company"]) if (r[k] === id) r[k] = "";
  save();
  dialog.close();
  render();
}
function settings() {
  return card(
    "<div class=stack><h2>Prism · " +
      tr(cloud ? "Personal" : "Demo") +
      "</h2>" +
      "<small>"+(lang==="ru"?"Используйте тестовые данные до проверки резервных копий и доставки почты. Доступ к плагину Sites предоставляется отдельно. Приглашения передаются вручную.":"Use test data until backup and email delivery are verified. Sites plugin access is separate. Deliver invitations manually.")+"</small>" +
      (cloud
        ? btn(tr("Refresh"), "location.reload()")
        : "<p>Local demo only. Use synthetic records.</p>") +
      btn(tr("Language") + " · RU / EN", "language()") +
      '<label>Three-month revenue goal ($) <input type=number min=1 max=999999999 value="' +
      db.goal +
      '" onchange="if(this.value&&this.checkValidity()){db.goal=+this.value;save()}else this.value=db.goal"></label>' +
      btn("Switch theme", "toggle()") +
      btn("Export all · JSON", "exportData()") +
      '<label>Import JSON <input type=file accept=".json" onchange="restore(this)"></label>' +
      (cloud ? '<div class="stack" id="telegram" style="min-width:0;overflow-wrap:anywhere"><h2>'+(lang==='ru'?'Уведомления':'Notifications')+' · Telegram</h2>'+btn(lang==='ru'?'Настроить':'Configure','telegramPanel()')+'</div>'+integration() : btn("Reset demo", "resetDemo()", "danger")) +
      "</div>",
  );
}
function resetDemo() {
  if (!cloud && confirm(tr("Replace all local data?"))) {
    db = seed();
    save();
    go(0);
  }
}
function valid(d) {
  if (
    !d ||
    Object.keys(d).sort().join() !== "dark,goal,rows" ||
    typeof d.dark !== "boolean" ||
    !Number.isInteger(d.goal) ||
    d.goal < 1 ||
    d.goal > 999999999 ||
    !Array.isArray(d.rows) ||
    d.rows.length > 2500
  )
    return false;
  let map = new Map(d.rows.map((r) => [r.id, r.type]));
  return (
    map.size === d.rows.length &&
    d.rows.every(
      (r) =>
        Object.keys(r).sort().join() ===
          "amount,company,contact,day,id,name,note,status,time,type" &&
        types.includes(r.type) &&
        states[r.type].includes(r.status) &&
        typeof r.id === "string" &&
        /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(r.id) &&
        typeof r.name === "string" &&
        r.name.trim() &&
        r.name.length <= 100 &&
        typeof r.note === "string" &&
        r.note.length <= 3000 &&
        Number.isInteger(r.amount) &&
        (r.amount === 0 || ["Deals", "Quotes"].includes(r.type)) &&
        r.amount >= 0 &&
        r.amount <= 999999999 &&
        typeof r.day === "string" &&
        /^\d{4}-\d\d-\d\d$/.test(r.day) &&
        date(new Date(r.day + "T12:00")) === r.day &&
        typeof r.time === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) &&
        (r.company === "" || map.get(r.company) === "Companies") &&
        (r.contact === "" || map.get(r.contact) === "Contacts"),
    )
  );
}
function exportData() {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(db)], { type: "application/json" }),
  );
  a.download = "prism-" + now + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
boot();
function reports() {
  const a = all("Deals");
  return (
    card(
      "<h2>Monthly sales report</h2><p>By close date · last 12 months</p><br>" +
        months
          .slice()
          .reverse()
          .map((d) => {
            let b = inMonth(a, d),
              v = sum(inMonth(won(), d));
            return (
              row(
                "<b>" + label(d) + " " + d.getFullYear() + "</b>",
                b.length + " deals",
                money(v) + " won",
              ) + track((300 * v) / db.goal)
            );
          })
          .join(""),
    ) + forecast()
  );
}

async function telegramPanel(action='status'){
  const el=$('#telegram')
  if(!ready||!cloud||!el||el.inert)return
  const t=(ru,en)=>lang==='ru'?ru:en
  const button=(ru,en,op)=>btn(t(ru,en),"telegramPanel('"+op+"')")
  el.inert=true
  el.textContent=tr('Loading…')
  try{
    const {data,error}=await supa.rpc('telegram_settings',{action_name:action})
    if(error||!data)throw Error()
    if(!el.isConnected)return
    el.innerHTML='<h2>'+t('Уведомления','Notifications')+' · Telegram</h2><p>'+
      t('Личная привязка владельца','Owner pairing')+' · '+(data.linked?t('Чат привязан','Chat linked'):t('Чат не привязан','Not linked'))+'</p>'+
      (!data.code?'<a href="https://t.me/KonturTriadaBot" target="_blank" rel="noopener noreferrer">@KonturTriadaBot</a>':'')+
      '<p role="status">'+(data.linked&&data.enabled?t('Уведомления включены','Notifications on'):t('Уведомления выключены','Notifications off'))+' · '+
      (data.automatic&&data.enabled&&data.intake?t('Автоуведомления разрешены','Automatic alerts opted in'):t('Автоуведомления выключены','Automatic alerts off'))+'</p>'+
      '<small>'+t('Автоуведомления касаются только прямых платных заявок. Доставка зависит от настройки сервера.','Automatic alerts cover direct paid requests only. Delivery depends on server configuration.')+'</small>'+
      (data.linked?(data.enabled?button('Выключить','Disable','off'):button('Включить','Enable','on'))+
        button('Отвязать Telegram','Unlink Telegram','unlink'):
        data.code&&/^[a-f0-9]{32}$/.test(data.code)?'<p>'+t('Отправьте эту команду в личный чат @KonturTriadaBot в течение 5 минут. Не делитесь кодом.','Send this command in your private @KonturTriadaBot chat within 5 minutes. Never share the code.')+
          '</p><code style="overflow-wrap:anywhere;user-select:all">/start '+data.code+'</code><a target="_blank" rel="noreferrer noopener" href="https://t.me/KonturTriadaBot">'+t('Открыть бота','Open bot')+'</a>'+
          button('Отменить код','Cancel code','off'):
        button('Получить одноразовый код','Get one-time code','code'))+button('Обновить статус','Refresh status','status')+
      (data.linked&&data.enabled&&data.intake?(data.automatic?button('Остановить автоуведомления','Stop automatic alerts','auto_off'):button('Включить автоуведомления','Enable automatic alerts','auto_on')):'')+
      '<h3>'+t('Личная очередь','Private inbox')+'</h3><small>'+(data.intake?t('Приём включён','Intake on'):t('Приём выключен','Intake off'))+'</small>'+btn(t('Заявки Telegram','Telegram requests'),'telegramInbox()')+'<div id="telegram-inbox" class="stack"></div>'
    if(data.code)setTimeout(()=>{if(el.isConnected&&el.querySelector('a'))telegramPanel()},300000)
  }catch{el.innerHTML=t('Недоступно','Unavailable')+button('Повторить','Retry','status')}
  finally{el.inert=false}
}

async function telegramInbox(before=null){
  const box=$('#telegram-inbox')
  if(!box||!cloud||!ready||box.inert)return
  const t=(ru,en)=>lang==='ru'?ru:en
  box.inert=true
  box.textContent=tr('Loading…')
  try{
    const {data,error}=await supa.rpc('telegram_settings',{action_name:'queue',original:before})
    if(error||!data)throw Error()
    const entries=data.entries
    box.innerHTML=entries.map(x=>card('<strong>№ '+esc(x.id)+' · '+esc(new Date(x.published).toLocaleString(locale()))+'</strong>'+
      (x.edited?'<p>'+ (x.review?t('На проверку · оригинал не получен','Review · original not received'):t('Изменено','Edited'))+' · '+esc(new Date(x.edited).toLocaleString(locale()))+'</p>':'')+
      '<p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(x.body)+'</p>'+
      (x.media==='text'?'':'<p>'+t('Вложение','Attachment')+' · '+esc(x.media)+'</p>')+
      (x.attachment?'<p style="overflow-wrap:anywhere">'+esc(x.attachment.label)+' · '+esc(x.attachment.bytes??'?')+' B</p>'+
        (x.attachment.bytes>20000000?t('Больше 20 МБ','Over 20 MB'):btn(t('Скачать безопасно как .bin','Download as .bin'),'','', 'data-get="'+esc(x.id)+'"'))+
        btn(t('Забыть вложение','Forget attachment'),'','', 'data-forget="'+esc(x.id)+'"')+'<small role="status"></small>':'')+
      (x.deadline?'<p>'+t('Заявленный срок','Stated deadline')+' · '+esc(new Date(x.deadline).toLocaleString(locale()))+'</p>':'')+
      (/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(x.handle||'')?'<span>@'+esc(x.handle)+'</span>':t('Нет публичного имени','No public username'))
    )).join('')||t('Заявок нет','No requests')
    box.insertAdjacentHTML('afterbegin','<h3>'+t('Личные заявки Telegram','Private Telegram requests')+'</h3><details><summary>'+t('Как распознаются заявки','Request format')+'</summary><p>'+
      t('Только прямые сообщения боту с публичным именем. Это не поиск по каналам. Три строки, третья — будущий срок UTC в пределах 30 дней.','Direct messages with a public username only. No channel search. Use three lines with a future UTC deadline within 30 days.')+
      '</p><p style="overflow-wrap:anywhere">'+t('Оплачу помощь с гражданством Армении','I will pay for Armenian citizenship assistance')+'<br>500 EUR<br>YYYY-MM-DDTHH:mmZ</p><p>'+t('Для срочного заказа первая строка — Срочно оплачу юридическую помощь','For urgent work start with Urgent: I will pay for legal help')+'</p></details>')
    if(before)box.innerHTML+=btn(t('К новым','Newest'),'telegramInbox()')
    for(const button of box.querySelectorAll('[data-get],[data-forget]'))button.onclick=async()=>{
      const id=button.dataset.get||button.dataset.forget
      const msg=button.parentElement.querySelector('[role=status]')
      if(!ready||!cloud||!button.isConnected||!/^\d+$/.test(id))return
      button.disabled=true
      try{
        if(button.dataset.forget){
          if(!confirm(t('Удалить ссылку на файл только из Prism? Сообщение останется.','Remove the file reference from Prism only? The message stays.')))return
          const {error}=await supa.rpc('telegram_settings',{action_name:'forget_file',original:id})
          if(error)throw error
          await telegramInbox(before)
          return
        }
        msg.textContent=tr('Loading…')
        const {data,error}=await supa.functions.invoke('prism-telegram-file',{body:{id}})
        if(error||!(data instanceof Blob)||!data.size||data.size>20000000)throw error||Error()
        if(!button.isConnected||!cloud||!ready)return
        const url=URL.createObjectURL(data),a=document.createElement('a')
        a.download='prism-'+id+'.bin'
        a.href=url
        document.body.append(a)
        a.click()
        a.remove()
        setTimeout(()=>URL.revokeObjectURL(url),60000)
        msg.textContent=t('Проверьте файл перед открытием.','Scan the file before opening.')
      }catch(e){
        msg.textContent=e?.context?.status===413?t('Ограничение 20 МБ или размер не совпал','Over 20 MB or size mismatch'):t('Недоступно. Проверьте привязку и доступ к файлу.','Unavailable. Check your link and file access.')
      }finally{button.disabled=false}
    }
    if(entries.length===20){
      const next=document.createElement('button')
      next.textContent=t('Ранее','Older')
      next.onclick=()=>telegramInbox(entries.at(-1).id)
      box.append(next)
    }
  }catch{box.textContent=t('Очередь недоступна','Inbox unavailable')}
  finally{box.inert=false}
}
