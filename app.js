"use strict";
/* Agendamento de Montagem — Valdar (v3)
   Papéis: admin (vê/gerencia tudo, define cargos), crediario (agenda),
   usuario (o montador: vê só a própria agenda, conclui / não consegue).
   Conta nova nasce usuario. */

var configured = window.SUPABASE_URL && window.SUPABASE_URL.indexOf("TODO") !== 0 &&
  window.SUPABASE_PUBLISHABLE_KEY && window.SUPABASE_PUBLISHABLE_KEY.indexOf("TODO") !== 0;
var sb = configured ? window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY) : null;

var state = {
  user: null, profile: null, profiles: [], assemblies: [],
  tab: "montagens", authMode: "login", authError: "", authInfo: "",
  filterMontador: "todos", filterStatus: "ativos", editingId: null, busy: false,
  reasonForm: null
};

var ROLE_LABEL = { admin: "ADM", crediario: "Crediário", montador: "Montador", usuario: "Usuário" };
var STATUS_LABEL = { agendada: "Agendada", nao_consegue: "Não consegue ir", reagendar: "Reagendar", concluida: "Concluída", cancelada: "Cancelada" };

function $(sel, el) { return (el || document).querySelector(sel); }
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function toast(msg) {
  var t = $("#toast"); t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(toast._h); toast._h = setTimeout(function () { t.classList.add("hidden"); }, 3200);
}
function todayStr(offset) {
  var d = new Date(); d.setDate(d.getDate() + (offset || 0));
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function fmtDate(iso) {
  if (!iso) return "";
  var p = iso.split("-"); return p[2] + "/" + p[1] + "/" + p[0];
}
function fmtTime(t) { return t ? String(t).slice(0, 5) : ""; }
function waPhone(phone) {
  var d = String(phone || "").replace(/\D/g, "").replace(/^0+/, "");
  if ((d.length === 12 || d.length === 13) && d.indexOf("55") === 0) return d;
  if (d.length === 10 || d.length === 11) return "55" + d;
  return d;
}
function profileName(p) { return (p && (p.name || p.email)) || "—"; }
function normalizeRole(role) {
  // Compatibilidade: cargos antigos viram "usuario" antes/depois da migração SQL.
  return (role === "admin" || role === "crediario" || role === "montador") ? role : "usuario";
}
function normalizeProfile(p) { if (p) p.role = normalizeRole(p.role); return p; }
function montadores() { return state.profiles.filter(function (p) { return p.role === "montador"; }); }
function montadorById(id) { return state.profiles.find(function (p) { return p.id === id; }) || null; }
function canSchedule() { return state.profile && (state.profile.role === "admin" || state.profile.role === "crediario"); }
function isAdmin() { return state.profile && state.profile.role === "admin"; }
function isUsuario() { return state.profile && state.profile.role === "usuario"; }
function isMontador() { return state.profile && state.profile.role === "montador"; }

/* ---------- dados ---------- */
async function loadProfile() {
  for (var i = 0; i < 5; i++) {
    var r = await sb.from("profiles").select("*").eq("id", state.user.id).maybeSingle();
    if (r.data) { state.profile = normalizeProfile(r.data); return true; }
    await new Promise(function (res) { setTimeout(res, 600); });
  }
  return false;
}
async function loadData() {
  var jobs = [sb.from("assemblies").select("*").order("scheduled_date").order("scheduled_time")];
  if (canSchedule()) jobs.push(sb.from("profiles").select("*").order("name"));
  var rs = await Promise.all(jobs);
  if (rs[0].error) throw rs[0].error;
  state.assemblies = rs[0].data || [];
  if (rs[1]) {
    if (rs[1].error) throw rs[1].error;
    state.profiles = (rs[1].data || []).map(normalizeProfile);
  } else {
    state.profiles = [state.profile];
  }
}
async function refresh() {
  try { await loadData(); } catch (e) { toast("Erro ao carregar: " + (e.message || e)); }
  render();
}

/* ---------- telas ---------- */
function render() {
  var app = $("#app");
  if (!configured) {
    app.innerHTML = '<div class="auth"><div class="logo"><img src="./favicon.svg" alt=""></div>' +
      "<h1>Agendamento de Montagem</h1><p class=\"muted\">Valdar Rondon - PR</p>" +
      '<div class="notice info">Site ainda não conectado ao banco de dados.<br>' +
      "Falta preencher <b>supabase-config.js</b> com a URL e a publishable key do projeto Supabase.</div></div>";
    return;
  }
  if (!state.user) { app.innerHTML = viewAuth(); bindAuth(); return; }
  if (!state.profile) { app.innerHTML = '<p class="loading">Carregando seu perfil…</p>'; return; }
  app.innerHTML = viewProfileBar() + '<main class="wrap">' + viewTab() + "</main>" + viewNav();
  bindMain();
}

function viewAuth() {
  var login = state.authMode === "login";
  return '<div class="auth"><div class="logo"><img src="./favicon.svg" alt=""></div>' +
    "<h1>Agendamento de Montagem</h1><p class=\"muted\">Valdar Rondon - PR</p>" +
    (state.authError ? '<div class="notice error">' + esc(state.authError) + "</div>" : "") +
    (state.authInfo ? '<div class="notice info">' + esc(state.authInfo) + "</div>" : "") +
    '<div class="tabs-auth">' +
    '<button data-auth-mode="login" class="' + (login ? "active" : "") + '">Entrar</button>' +
    '<button data-auth-mode="signup" class="' + (!login ? "active" : "") + '">Criar conta</button></div>' +
    '<form id="auth-form">' +
    (login ? "" : '<label class="field"><span>Seu nome</span><input name="name" autocomplete="name" required></label>') +
    '<label class="field"><span>Usuário ou e-mail</span><input name="email" type="text" autocomplete="username" autocapitalize="none" required placeholder="Ex.: alex"></label>' +
    '<label class="field"><span>Senha</span><input name="password" type="password" autocomplete="' +
    (login ? "current-password" : "new-password") + '" minlength="6" required></label>' +
    '<button class="btn btn-primary btn-block" ' + (state.busy ? "disabled" : "") + ">" +
    (login ? "Entrar" : "Criar conta") + "</button></form>" +
    (login ? '<p><button class="btn btn-block" id="forgot">Esqueci minha senha</button></p>' : "") +
    '<p class="small muted">Conta nova entra como <b>Usuário</b> e o ADM libera o cargo (Crediário ou Montador). ' +
    "Quem agenda é o Crediário.</p></div>";
}

function bindAuth() {
  document.querySelectorAll("[data-auth-mode]").forEach(function (b) {
    b.onclick = function () { state.authMode = b.dataset.authMode; state.authError = ""; render(); };
  });
  $("#auth-form").onsubmit = async function (ev) {
    ev.preventDefault();
    var fd = new FormData(ev.target);
    state.busy = true; state.authError = ""; render();
    try {
      var loginId = String(fd.get("email") || "").trim().toLowerCase();
      if (loginId && loginId.indexOf("@") === -1) loginId = loginId + "@valdar.local";
      if (state.authMode === "signup") {
        var r = await sb.auth.signUp({
          email: loginId, password: fd.get("password"),
          options: { data: { name: fd.get("name") } }
        });
        if (r.error) throw r.error;
        if (!r.data.session) state.authInfo = "Conta criada! Confirme pelo link enviado ao seu e-mail e depois entre.";
      } else {
        var r2 = await sb.auth.signInWithPassword({ email: loginId, password: fd.get("password") });
        if (r2.error) throw r2.error;
      }
    } catch (e) {
      state.authError = /invalid login/i.test(e.message || "") ? "Usuário ou senha incorretos." : (e.message || "Erro ao entrar.");
    }
    state.busy = false; render();
  };
  var forgot = $("#forgot");
  if (forgot) forgot.onclick = async function () {
    var email = prompt("Digite seu e-mail para receber o link de nova senha:");
    if (!email) return;
    var r = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    toast(r.error ? "Erro: " + r.error.message : "Link enviado para o seu e-mail.");
  };
}

function viewProfileBar() {
  var p = state.profile, name = profileName(p);
  return '<header class="profilebar"><div class="profilebar-inner">' +
    '<div class="profile-left"><div class="avatar">' + esc(name.charAt(0).toUpperCase()) + "</div>" +
    '<div><div class="who">' + esc(name) + '</div><div class="sub">' +
    esc(ROLE_LABEL[p.role] || p.role) + " · Valdar Rondon - PR</div></div></div>" +
    '<div class="profile-right"><div class="brand-center"><img src="./favicon.svg" alt="">Agendamento de Montagem</div>' +
    '<button class="btn" data-action="logout">Sair</button></div></div></header>';
}

function tabsForRole() {
  if (isMontador()) return [["agenda", "🗓️", "Minha agenda"], ["concluidas", "✔️", "Concluídas"], ["ajustes", "⚙️", "Ajustes"]];
  if (isUsuario()) return [["agenda", "🗓️", "Minha agenda"], ["ajustes", "⚙️", "Ajustes"]];
  if (canSchedule()) {
    var t = [["montagens", "🗓️", "Montagens"], ["nova", "➕", "Nova"], ["concluidas", "✔️", "Concluídas"]];
    if (isAdmin()) t.push(["equipe", "👥", "Equipe"]);
    t.push(["ajustes", "⚙️", "Ajustes"]);
    return t;
  }
  return [["agenda", "🗓️", "Minha agenda"], ["ajustes", "⚙️", "Ajustes"]];
}
function viewNav() {
  return '<nav class="mainnav">' + tabsForRole().map(function (t) {
    return '<button data-tab="' + t[0] + '" class="' + (state.tab === t[0] ? "active" : "") +
      '"><span class="ico">' + t[1] + "</span>" + t[2] + "</button>";
  }).join("") + "</nav>";
}

function viewTab() {
  if (state.tab === "nova" && canSchedule()) return viewForm();
  if (state.tab === "equipe" && isAdmin()) return viewEquipe();
  if (state.tab === "concluidas" && (canSchedule() || isMontador())) return viewConcluidas();
  if (state.tab === "ajustes") return viewAjustes();
  if (isUsuario()) return '<h1>Minha agenda</h1><div class="card empty">Sua conta foi criada como <b>Usuário</b>.<br>Peça pro ADM liberar seu cargo (Crediário ou Montador) na aba Equipe.</div>';
  if (isMontador()) return viewAgendaMontador();
  return viewMontagens();
}

/* ---------- crediário / ADM ---------- */
function filteredAssemblies() {
  return state.assemblies.filter(function (a) {
    if (state.filterMontador !== "todos" && a.montador_id !== state.filterMontador) return false;
    if (state.filterStatus === "ativos") return a.status === "agendada" || a.status === "nao_consegue" || a.status === "reagendar";
    if (state.filterStatus !== "todos") return a.status === state.filterStatus;
    return true;
  });
}
function groupLabel(a) {
  if (a.status === "nao_consegue" || a.status === "reagendar") return "⚠️ Precisa remarcar";
  if (a.status === "concluida" || a.status === "cancelada") return "Concluídas / canceladas";
  if (a.scheduled_date < todayStr()) return "Atrasadas";
  if (a.scheduled_date === todayStr()) return "Hoje";
  if (a.scheduled_date === todayStr(1)) return "Amanhã";
  return "Próximos dias";
}
var GROUP_ORDER = ["⚠️ Precisa remarcar", "Atrasadas", "Hoje", "Amanhã", "Próximos dias", "Concluídas / canceladas"];



function dateOptions(current) {
  var dias = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  var opts = [];
  for (var i = 0; i < 21; i++) {
    var iso = todayStr(i);
    var d = new Date(iso + "T12:00:00");
    var label = (i === 0 ? "Hoje" : i === 1 ? "Amanhã" : dias[d.getDay()]) + " · " + fmtDate(iso);
    opts.push([iso, label]);
  }
  if (current && !opts.some(function (o) { return o[0] === current; })) {
    opts.unshift([current, fmtDate(current)]);
  }
  return opts;
}
function timeOptions(current) {
  var opts = [];
  for (var h = 7; h <= 19; h++) {
    ["00", "30"].forEach(function (m) {
      if (h === 19 && m === "30") return;
      var t = (h < 10 ? "0" : "") + h + ":" + m;
      opts.push([t, t]);
    });
  }
  if (current && !opts.some(function (o) { return o[0] === current; })) opts.unshift([current, current]);
  return opts;
}

/* ---------- menu de opções personalizado (sem select nativo) ---------- */
function dropdown(action, currentValue, options, extra) {
  var cur = options.find(function (o) { return String(o[0]) === String(currentValue); }) || options[0];
  return '<div class="dd">' +
    '<button type="button" class="dd-btn" data-dd-toggle aria-haspopup="listbox">' +
    '<span>' + esc(cur ? cur[1] : "") + '</span><span class="dd-arrow">▾</span></button>' +
    '<div class="dd-menu hidden" role="listbox">' +
    options.map(function (o) {
      var sel = String(o[0]) === String(currentValue);
      return '<button type="button" class="dd-opt' + (sel ? " selected" : "") + '" role="option" ' +
        'data-dd-opt data-dd-action="' + action + '" data-dd-value="' + esc(o[0]) + '" ' + (extra || "") + '>' +
        '<span>' + esc(o[1]) + '</span>' + (sel ? '<span class="dd-check">✔</span>' : "") + '</button>';
    }).join("") + '</div></div>';
}
function closeDropdowns(except) {
  document.querySelectorAll(".dd-menu").forEach(function (m) { if (m !== except) m.classList.add("hidden"); });
}

function viewMontagens() {
  var alerts = state.assemblies.filter(function (a) { return a.status === "nao_consegue" || a.status === "reagendar"; });
  var html = "<h1>Montagens</h1><p class=\"muted small\">Quem agenda é o Crediário. " +
    "Montador que não consegue ir aparece em alerta aqui pra remarcar.</p>";
  if (alerts.length) {
    html += '<div class="alert-banner">⚠️ ' + alerts.length +
      (alerts.length === 1 ? " montagem precisa" : " montagens precisam") +
      " de remarcação (não consegue ir / devolvida pra reagendar).</div>";
  }
  var ms = montadores();
  if (ms.length) {
    html += '<div class="stats-grid">' + ms.map(function (m) {
      var mine = state.assemblies.filter(function (a) { return a.montador_id === m.id; });
      var done = mine.filter(function (a) { return a.status === "concluida"; });
      var doneToday = done.filter(function (a) { return a.scheduled_date === todayStr(); }).length;
      var pending = mine.filter(function (a) {
        return a.status === "agendada" || a.status === "nao_consegue" || a.status === "reagendar";
      }).length;
      return '<div class="card stat-card"><b>👷 ' + esc(profileName(m)) + '</b>' +
        '<div class="stat-row"><span>✔ Finalizadas</span><b class="stat-ok">' + done.length +
        (doneToday ? ' <span class="muted small">(' + doneToday + ' hoje)</span>' : '') + '</b></div>' +
        '<div class="stat-row"><span>⏳ Faltam</span><b class="stat-warn">' + pending + '</b></div></div>';
    }).join("") + '</div>';
  }
  html += '<div class="filters">' +
    dropdown("filter-montador", state.filterMontador,
      [["todos", "Todos"]].concat(montadores().map(function (m) { return [m.id, profileName(m)]; }))) +
    dropdown("filter-status", state.filterStatus,
      [["ativos", "Ativas"], ["agendada", "Agendadas"], ["nao_consegue", "Não consegue ir"], ["reagendar", "Reagendar"],
       ["concluida", "Concluídas"], ["cancelada", "Canceladas"], ["todos", "Todas"]]) +
    "</div>";
  var list = filteredAssemblies();
  if (!list.length) return html + '<div class="card empty">Nenhuma montagem aqui.<br>Toque em <b>Nova</b> para agendar.</div>';
  GROUP_ORDER.forEach(function (g) {
    var items = list.filter(function (a) { return groupLabel(a) === g; });
    if (!items.length) return;
    html += "<h2>" + g + ' <span class="muted small">(' + items.length + ")</span></h2>";
    html += items.map(function (a) { return cardAssembly(a, true); }).join("");
  });
  return html;
}


function viewConcluidas() {
  var done = state.assemblies
    .filter(function (a) {
      return a.status === "concluida" && (!isMontador() || a.montador_id === state.profile.id);
    })
    .sort(function (x, y) {
      return (y.scheduled_date + y.scheduled_time).localeCompare(x.scheduled_date + x.scheduled_time);
    });
  var html = "<h1>Concluídas</h1><p class=\"muted small\">Montagens finalizadas, com a foto que o montador enviou. " +
    "Toque na foto para ampliar.</p>";
  if (!done.length) return html + '<div class="card empty">Nenhuma montagem concluída ainda.</div>';
  var lastDate = "";
  done.forEach(function (a) {
    if (a.scheduled_date !== lastDate) {
      lastDate = a.scheduled_date;
      var label = a.scheduled_date === todayStr() ? "Hoje" :
        a.scheduled_date === todayStr(-1) ? "Ontem" : fmtDate(a.scheduled_date);
      html += "<h2>" + label + "</h2>";
    }
    html += cardAssembly(a, canSchedule());
  });
  return html;
}

function cardAssembly(a, staffView) {
  var m = montadorById(a.montador_id);
  var html = '<article class="card assembly status-' + a.status + '">' +
    '<div class="assembly-head"><div><span class="time">' + esc(fmtTime(a.scheduled_time)) + "</span> " +
    '<span class="muted">' + esc(fmtDate(a.scheduled_date)) + "</span>" +
    "<div><b>" + esc(a.client_name) + "</b></div></div>" +
    '<span class="pill pill-' + a.status + '">' + esc(STATUS_LABEL[a.status]) + "</span></div>" +
    '<div class="meta">🔧 <b>' + esc(a.product) + "</b></div>" +
    '<div class="meta">📍 ' + esc(a.address) + "</div>" +
    (a.client_phone ? '<div class="meta">📱 ' + esc(a.client_phone) + "</div>" : "") +
    (staffView ? '<div class="meta">👷 Montador: <b>' + esc(m ? profileName(m) : "—") + "</b></div>" : "") +
    (a.observation ? '<div class="meta">📝 ' + esc(a.observation) + "</div>" : "") +
    (a.photo_url ? '<a class="photo-thumb" href="' + esc(a.photo_url) + '" target="_blank" rel="noopener">' +
      '<img src="' + esc(a.photo_url) + '" alt="Foto da montagem" loading="lazy">' +
      '<span>📷 Foto da montagem — toque para ampliar</span></a>' : "") +
    ((a.status === "nao_consegue" || a.status === "reagendar") && a.status_reason
      ? '<div class="reason-box">⚠️ <b>' + (a.status === "reagendar" ? "Justificativa do cancelamento da conclusão" : "Justificativa do montador") +
        ":</b> " + esc(a.status_reason) + "</div>" : "") +
    '<div class="row" style="margin-top:.8rem">';
  if (a.client_phone) {
    html += '<a class="btn btn-wa grow" target="_blank" rel="noopener" href="https://wa.me/' +
      waPhone(a.client_phone) + '">WhatsApp do cliente</a>';
  }
  html += '<a class="btn grow" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent(a.address) + '">Mapa</a>';
  if (staffView) {
    if (m && m.phone && a.status !== "concluida" && a.status !== "cancelada" && a.status !== "reagendar") {
      html += '<a class="btn btn-wa grow" target="_blank" rel="noopener" href="https://wa.me/' +
        waPhone(m.phone) + "?text=" + encodeURIComponent(msgMontador(a, m)) + '">Enviar pro montador</a>';
    }
    html += '<button class="btn grow" data-action="edit" data-id="' + a.id + '">Editar / remarcar</button>';
    if (a.status !== "cancelada" && a.status !== "concluida") {
      html += '<button class="btn btn-danger grow" data-action="cancel" data-id="' + a.id + '">Cancelar</button>';
    }
    if (a.status === "nao_consegue" || a.status === "reagendar") {
      html += '<button class="btn btn-ok grow" data-action="reactivate" data-id="' + a.id + '">Voltar p/ agendada</button>';
    }
  } else if (a.status === "agendada" || a.status === "nao_consegue") {
    html += '<button class="btn btn-ok grow" data-action="done" data-id="' + a.id + '">✔ Concluído</button>';
    if (a.status === "agendada") {
      html += '<button class="btn btn-warn grow" data-action="cant" data-id="' + a.id + '">Não vou conseguir</button>';
    }
  } else if (a.status === "concluida") {
    html += '<button class="btn btn-warn grow" data-action="undo-done" data-id="' + a.id + '">Cancelar conclusão</button>';
  }
  html += "</div>";
  if (state.reasonForm && state.reasonForm.id === a.id && state.reasonForm.kind !== "done-photo") {
    var late = state.reasonForm.kind === "undo-late";
    html += '<div class="reason-form">' +
      "<b>" + (late ? "Cancelar a conclusão desta montagem?" : "Não vou conseguir ir") + "</b>" +
      '<p class="small muted">' + (late
        ? "O dia desta montagem já passou. Ela volta pro Crediário como <b>Reagendar</b>. Explique o motivo:"
        : "A loja vai ser avisada pra remarcar. Explique o motivo:") + "</p>" +
      '<label class="field"><span>Justificativa *</span>' +
      '<textarea data-reason-input="' + a.id + '" rows="2" placeholder="Ex.: ' +
      (late ? "marquei concluído sem querer, faltou uma peça" : "cliente não estava em casa") + '"></textarea></label>' +
      '<p class="reason-error hidden" data-reason-error="' + a.id + '">A justificativa é obrigatória.</p>' +
      '<div class="row"><button class="btn btn-primary grow" data-action="reason-confirm" data-id="' + a.id + '">' +
      (late ? "Confirmar e devolver pra reagendar" : "Confirmar e avisar a loja") + "</button>" +
      '<button class="btn grow" data-action="reason-cancel" data-id="' + a.id + '">Voltar</button></div></div>';
  }
  if (state.reasonForm && state.reasonForm.id === a.id && state.reasonForm.kind === "done-photo") {
    html += '<div class="reason-form photo-form">' +
      "<b>Concluir montagem</b>" +
      '<p class="small muted">Adicione uma foto da montagem pronta. A foto é <b>obrigatória</b> para concluir.</p>' +
      '<label class="photo-pick"><span>📷 Tirar foto ou escolher da galeria</span>' +
      '<input type="file" accept="image/*" capture="environment" data-photo-input="' + a.id + '"></label>' +
      '<img class="photo-preview hidden" data-photo-preview="' + a.id + '" alt="Prévia da foto">' +
      '<p class="reason-error hidden" data-photo-error="' + a.id + '">Adicione a foto para concluir.</p>' +
      '<div class="row"><button class="btn btn-ok grow" data-action="done-confirm" data-id="' + a.id + '">✔ Concluir com foto</button>' +
      '<button class="btn grow" data-action="reason-cancel" data-id="' + a.id + '">Voltar</button></div></div>';
  }
  return html + "</article>";
}

function msgMontador(a, m) {
  return "Olá, " + profileName(m).split(" ")[0] + "! Nova montagem agendada 🛠️\n\n" +
    "📅 " + fmtDate(a.scheduled_date) + " às " + fmtTime(a.scheduled_time) + "\n" +
    "👤 Cliente: " + a.client_name + "\n" +
    (a.client_phone ? "📱 Telefone: " + a.client_phone + "\n" : "") +
    "📍 Endereço: " + a.address + "\n" +
    "🔧 Montar: " + a.product + "\n" +
    (a.observation ? "📝 Obs.: " + a.observation + "\n" : "") +
    "\nQualquer problema, avisa a loja. Quando terminar, marca Concluído no site de montagem. 👍";
}

function viewForm() {
  var a = state.editingId ? state.assemblies.find(function (x) { return x.id === state.editingId; }) : null;
  var ms = montadores();
  if (!ms.length) {
    return '<div class="card"><h1>Nova montagem</h1><p class="muted">Ainda não há nenhum montador cadastrado. ' +
      "O montador precisa criar a conta neste site (entra como <b>Usuário</b>) para aparecer aqui.</p></div>";
  }
  function v(field, def) { return esc(a ? (a[field] || "") : (def || "")); }
  return "<h1>" + (a ? "Editar / remarcar montagem" : "Nova montagem") + "</h1>" +
    '<form id="assembly-form" class="card">' +
    '<label class="field"><span>Nome do cliente *</span><input name="client_name" required value="' + v("client_name") + '"></label>' +
    '<label class="field"><span>Telefone do cliente (WhatsApp)</span><input name="client_phone" inputmode="tel" placeholder="(44) 99999-9999" value="' + v("client_phone") + '"></label>' +
    '<label class="field"><span>Endereço completo *</span><input name="address" required placeholder="Rua, número, bairro, cidade" value="' + v("address") + '"></label>' +
    '<label class="field"><span>O que vai montar *</span><input name="product" required placeholder="Ex.: guarda-roupa 6 portas" value="' + v("product") + '"></label>' +
    '<div class="grid2 keep">' +
    '<div class="field"><span>Dia *</span>' +
    '<input type="hidden" name="scheduled_date" value="' + v("scheduled_date", todayStr()) + '">' +
    dropdown("form-date", a ? a.scheduled_date : todayStr(), dateOptions(a ? a.scheduled_date : todayStr())) + "</div>" +
    '<div class="field"><span>Horário *</span>' +
    '<input type="hidden" name="scheduled_time" value="' + esc(a ? fmtTime(a.scheduled_time) : "09:00") + '">' +
    dropdown("form-time", a ? fmtTime(a.scheduled_time) : "09:00", timeOptions(a ? fmtTime(a.scheduled_time) : "09:00")) + "</div></div>" +
    '<div class="field"><span>Montador *</span>' +
    '<input type="hidden" name="montador_id" value="' + esc(a ? a.montador_id : ms[0].id) + '">' +
    dropdown("form-montador", a ? a.montador_id : ms[0].id,
      ms.map(function (m) { return [m.id, profileName(m)]; })) + "</div>" +
    '<label class="field"><span>Observação</span><textarea name="observation" rows="2" placeholder="Ex.: só à tarde, casa de esquina, levar parafusadeira">' + v("observation") + "</textarea></label>" +
    (a && (a.status === "nao_consegue" || a.status === "reagendar")
      ? '<div class="notice">' + (a.status === "reagendar"
          ? "Esta montagem foi devolvida pra reagendar" : "Este montador avisou que não consegue ir") +
        (a.status_reason ? ": <b>" + esc(a.status_reason) + "</b>" : "") +
        ". Troque o dia/horário ou o montador e salve — volta para <b>Agendada</b>.</div>" : "") +
    '<button class="btn btn-primary btn-block" ' + (state.busy ? "disabled" : "") + ">" +
    (a ? "Salvar alterações" : "Agendar montagem") + "</button>" +
    (a ? '<p><button type="button" class="btn btn-block" data-action="cancel-edit">Voltar sem salvar</button></p>' : "") +
    "</form>";
}

/* ---------- montador ---------- */
function viewAgendaMontador() {
  var mine = state.assemblies; // RLS já entrega só as dele
  var html = "<h1>Minha agenda</h1><p class=\"muted small\">Suas montagens, em ordem de dia e horário.</p>";
  var groups = [
    ["Hoje", mine.filter(function (a) { return a.scheduled_date === todayStr() && a.status !== "concluida" && a.status !== "cancelada" && a.status !== "reagendar"; })],
    ["Amanhã", mine.filter(function (a) { return a.scheduled_date === todayStr(1) && a.status !== "concluida" && a.status !== "cancelada" && a.status !== "reagendar"; })],
    ["Semana / próximos dias", mine.filter(function (a) { return a.scheduled_date > todayStr(1) && a.status !== "concluida" && a.status !== "cancelada" && a.status !== "reagendar"; })],
    ["Atrasadas", mine.filter(function (a) { return a.scheduled_date < todayStr() && a.status !== "concluida" && a.status !== "cancelada" && a.status !== "reagendar"; })]
  ];
  var any = false;
  groups.forEach(function (g) {
    if (!g[1].length) return;
    any = true;
    html += "<h2>" + g[0] + ' <span class="muted small">(' + g[1].length + ")</span></h2>" +
      g[1].map(function (a) { return cardAssembly(a, false); }).join("");
  });
  var devolvidas = mine.filter(function (a) { return a.status === "reagendar"; });
  if (devolvidas.length) {
    any = true;
    html += "<h2>Devolvidas p/ reagendar <span class=\"muted small\">(" + devolvidas.length + ")</span></h2>" +
      '<p class="small muted">Estas voltaram pro Crediário remarcar e saíram da sua agenda ativa.</p>' +
      devolvidas.map(function (a) { return cardAssembly(a, false); }).join("");
  }
  if (!any) html += '<div class="card empty">Nenhuma montagem agendada pra você. 🎉</div>';
  return html;
}

/* ---------- equipe (ADM) ---------- */
function viewEquipe() {
  var team = state.profiles.filter(function (p) { return p.role !== "admin"; });
  return "<h1>Equipe</h1><p class=\"muted small\">Defina o cargo de cada pessoa e o telefone (WhatsApp) dos montadores, " +
    "para o botão “Enviar pro montador” funcionar. Conta nova nasce <b>Usuário</b>; libere como Crediário ou Montador. O botão <b>Excluir perfil</b> apaga a conta e os dados da pessoa (montagens dela inclusive).</p>" +
    (!team.length ? '<div class="card empty">Nenhuma outra conta ainda. Peça pro crediário e pros montadores criarem a conta neste site.</div>' : "") +
    team.map(function (p) {
      var isSelf = p.id === state.profile.id;
      return '<div class="card"><div class="team-row"><div><b>' + esc(profileName(p)) + "</b>" +
        '<div class="muted small">' + esc(p.email || "") + (isSelf ? " (você)" : "") + "</div></div>" +
        '<div class="field" style="margin:0"><span>Cargo</span>' +
        dropdown("role", p.role,
          ["crediario", "montador", "usuario"].map(function (r) { return [r, ROLE_LABEL[r]]; }),
          'data-role-for="' + p.id + '"') + "</div>" +
        '<label class="field" style="margin:0"><span>Telefone (WhatsApp)</span>' +
        '<input data-phone-for="' + p.id + '" inputmode="tel" placeholder="(44) 99999-9999" value="' + esc(p.phone || "") + '"></label>' +
        '<button class="btn btn-danger btn-block" data-delete-profile="' + p.id + '" data-delete-name="' + esc(profileName(p)) + '">🗑️ Excluir perfil</button>' +
        "</div></div>";
    }).join("");
}

function viewAjustes() {
  var p = state.profile;
  return "<h1>Ajustes</h1>" +
    '<form id="settings-form" class="card">' +
    '<label class="field"><span>Seu nome</span><input name="name" value="' + esc(p.name || "") + '"></label>' +
    '<label class="field"><span>Seu telefone (WhatsApp)</span><input name="phone" inputmode="tel" placeholder="(44) 99999-9999" value="' + esc(p.phone || "") + '"></label>' +
    '<p class="muted small">E-mail: ' + esc(p.email || "") + " · Cargo: <b>" + esc(ROLE_LABEL[p.role]) + "</b></p>" +
    '<button class="btn btn-primary btn-block">Salvar</button></form>' +
    '<div class="card"><h2>Trocar senha</h2><form id="password-form">' +
    '<label class="field"><span>Nova senha</span><input name="password" type="password" minlength="6" required></label>' +
    '<button class="btn btn-block">Trocar senha</button></form></div>';
}


function compressImage(file) {
  return new Promise(function (resolve) {
    var img = new Image();
    var url = URL.createObjectURL(file);
    img.onload = function () {
      var max = 1280;
      var scale = Math.min(1, max / Math.max(img.width, img.height));
      var canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(function (blob) { resolve(blob || file); }, "image/jpeg", 0.82);
    };
    img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}


async function deletePhoto(a) {
  if (!a || !a.photo_url) return;
  var marker = "/montagens/";
  var idx = a.photo_url.indexOf(marker);
  if (idx === -1) return;
  var path = decodeURIComponent(a.photo_url.slice(idx + marker.length));
  await sb.storage.from("montagens").remove([path]);
}

/* ---------- ações ---------- */
function bindMain() {
  document.querySelectorAll("[data-tab]").forEach(function (b) {
    b.onclick = function () { state.tab = b.dataset.tab; if (b.dataset.tab !== "nova") state.editingId = null; render(); };
  });
  var logout = $('[data-action="logout"]');
  if (logout) logout.onclick = async function () { await sb.auth.signOut(); };

  document.querySelectorAll("[data-photo-input]").forEach(function (inp) {
    inp.onchange = function () {
      var file = inp.files && inp.files[0];
      var prev = document.querySelector('[data-photo-preview="' + inp.dataset.photoInput + '"]');
      if (file && prev) { prev.src = URL.createObjectURL(file); prev.classList.remove("hidden"); }
      var err = document.querySelector('[data-photo-error="' + inp.dataset.photoInput + '"]');
      if (err) err.classList.add("hidden");
    };
  });
  document.querySelectorAll("[data-dd-toggle]").forEach(function (b) {
    b.onclick = function (ev) {
      ev.stopPropagation();
      var menu = b.parentElement.querySelector(".dd-menu");
      var wasHidden = menu.classList.contains("hidden");
      closeDropdowns();
      if (wasHidden) menu.classList.remove("hidden");
    };
  });
  document.querySelectorAll("[data-dd-opt]").forEach(function (b) {
    b.onclick = async function (ev) {
      ev.stopPropagation();
      var action = b.dataset.ddAction, value = b.dataset.ddValue;
      var dd = b.closest(".dd");
      closeDropdowns();
      if (action === "filter-montador") { state.filterMontador = value; render(); return; }
      if (action === "filter-status") { state.filterStatus = value; render(); return; }
      if (action === "form-montador" || action === "form-date" || action === "form-time") {
        var fieldName = action === "form-montador" ? "montador_id" : action === "form-date" ? "scheduled_date" : "scheduled_time";
        var hidden = document.querySelector('input[name="' + fieldName + '"]');
        if (hidden) hidden.value = value;
        dd.querySelector(".dd-btn span").textContent = b.querySelector("span").textContent;
        dd.querySelectorAll(".dd-opt").forEach(function (o) { o.classList.toggle("selected", o === b); });
        return;
      }
      if (action === "role") {
        var r = await sb.from("profiles").update({ role: value }).eq("id", b.dataset.roleFor);
        if (r.error) { toast("Erro: " + r.error.message); } else { toast("Cargo atualizado ✔"); }
        await loadData(); render();
      }
    };
  });
  document.onclick = function () { closeDropdowns(); };

  var form = $("#assembly-form");
  if (form) form.onsubmit = async function (ev) {
    ev.preventDefault();
    var fd = new FormData(form);
    var payload = {
      client_name: String(fd.get("client_name")).trim(),
      client_phone: String(fd.get("client_phone") || "").trim() || null,
      address: String(fd.get("address")).trim(),
      product: String(fd.get("product")).trim(),
      scheduled_date: fd.get("scheduled_date"),
      scheduled_time: fd.get("scheduled_time"),
      montador_id: fd.get("montador_id"),
      observation: String(fd.get("observation") || "").trim() || null
    };
    state.busy = true; render();
    try {
      if (state.editingId) {
        var cur = state.assemblies.find(function (x) { return x.id === state.editingId; });
        if (cur && (cur.status === "nao_consegue" || cur.status === "reagendar")) { payload.status = "agendada"; payload.status_reason = null; }
        var r = await sb.from("assemblies").update(payload).eq("id", state.editingId);
        if (r.error) throw r.error;
        toast("Montagem atualizada ✔");
      } else {
        payload.created_by = state.profile.id;
        var r2 = await sb.from("assemblies").insert(payload);
        if (r2.error) throw r2.error;
        toast("Montagem agendada ✔ Agora é só enviar pro montador no WhatsApp.");
      }
      state.editingId = null; state.tab = "montagens";
      await loadData();
    } catch (e) { toast("Erro ao salvar: " + (e.message || e)); }
    state.busy = false; render();
  };

  document.querySelectorAll("[data-action]").forEach(function (b) {
    var act = b.dataset.action, id = b.dataset.id;
    if (act === "logout") return;
    b.onclick = async function () {
      try {
        if (act === "edit") { state.editingId = id; state.tab = "nova"; render(); window.scrollTo(0, 0); return; }
        if (act === "cancel-edit") { state.editingId = null; state.tab = "montagens"; render(); return; }
        if (act === "cancel") {
          if (!confirm("Cancelar esta montagem?")) return;
          var r = await sb.from("assemblies").update({ status: "cancelada", status_reason: null }).eq("id", id);
          if (r.error) throw r.error; toast("Montagem cancelada.");
        } else if (act === "reactivate") {
          var r2 = await sb.from("assemblies").update({ status: "agendada", status_reason: null }).eq("id", id);
          if (r2.error) throw r2.error; toast("Montagem voltou para Agendada.");
        } else if (act === "done") {
          state.reasonForm = { id: id, kind: "done-photo" }; render();
          var pf = document.querySelector('[data-photo-input="' + id + '"]');
          if (pf) pf.scrollIntoView({ behavior: "smooth", block: "center" });
          return;
        } else if (act === "done-confirm") {
          var fileInput = document.querySelector('[data-photo-input="' + id + '"]');
          var file = fileInput && fileInput.files && fileInput.files[0];
          if (!file) {
            var perr = document.querySelector('[data-photo-error="' + id + '"]');
            if (perr) perr.classList.remove("hidden");
            return;
          }
          b.disabled = true; b.textContent = "Enviando foto…";
          var blob = await compressImage(file);
          var path = state.user.id + "/" + id + "-" + Date.now() + ".jpg";
          var up = await sb.storage.from("montagens").upload(path, blob, { contentType: "image/jpeg" });
          if (up.error) throw up.error;
          var pub = sb.storage.from("montagens").getPublicUrl(path);
          var r3 = await sb.from("assemblies").update({
            status: "concluida", completed_at: new Date().toISOString(),
            status_reason: null, photo_url: pub.data.publicUrl
          }).eq("id", id);
          if (r3.error) throw r3.error;
          state.reasonForm = null;
          toast("Montagem concluída com foto ✔ Obrigado!");
        } else if (act === "cant") {
          state.reasonForm = { id: id, kind: "cant" }; render();
          var ta = document.querySelector('[data-reason-input="' + id + '"]'); if (ta) { ta.scrollIntoView({ behavior: "smooth", block: "center" }); ta.focus(); }
          return;
        } else if (act === "undo-done") {
          var cur2 = state.assemblies.find(function (x) { return x.id === id; });
          if (cur2 && cur2.scheduled_date < todayStr()) {
            state.reasonForm = { id: id, kind: "undo-late" }; render();
            var ta2 = document.querySelector('[data-reason-input="' + id + '"]'); if (ta2) { ta2.scrollIntoView({ behavior: "smooth", block: "center" }); ta2.focus(); }
            return;
          }
          if (!confirm("Cancelar a conclusão? A montagem volta pra sua agenda.")) return;
          await deletePhoto(cur2);
          var r5 = await sb.from("assemblies").update({ status: "agendada", completed_at: null, status_reason: null, photo_url: null }).eq("id", id);
          if (r5.error) throw r5.error; toast("Conclusão cancelada. Montagem de volta na agenda.");
        } else if (act === "reason-cancel") {
          state.reasonForm = null; render(); return;
        } else if (act === "reason-confirm") {
          var input = document.querySelector('[data-reason-input="' + id + '"]');
          var reason = input ? input.value.trim() : "";
          if (!reason) {
            var err = document.querySelector('[data-reason-error="' + id + '"]');
            if (err) err.classList.remove("hidden");
            if (input) input.focus();
            return;
          }
          var kind = state.reasonForm && state.reasonForm.kind;
          var upd = kind === "undo-late"
            ? { status: "reagendar", status_reason: reason, completed_at: null, photo_url: null }
            : { status: "nao_consegue", status_reason: reason };
          if (kind === "undo-late") {
            await deletePhoto(state.assemblies.find(function (x) { return x.id === id; }));
          }
          var r6 = await sb.from("assemblies").update(upd).eq("id", id);
          if (r6.error) throw r6.error;
          state.reasonForm = null;
          toast(kind === "undo-late" ? "Devolvida pro Crediário reagendar." : "Loja avisada. Eles vão remarcar.");
        }
        await loadData(); render();
      } catch (e) { toast("Erro: " + (e.message || e)); }
    };
  });

  document.querySelectorAll("[data-phone-for]").forEach(function (inp) {
    inp.onchange = async function () {
      var r = await sb.from("profiles").update({ phone: inp.value.trim() || null }).eq("id", inp.dataset.phoneFor);
      toast(r.error ? "Erro: " + r.error.message : "Telefone salvo ✔");
      await loadData();
    };
  });

  document.querySelectorAll("[data-delete-profile]").forEach(function (b) {
    b.onclick = async function () {
      var nome = b.dataset.deleteName || "esta pessoa";
      if (!confirm("Excluir o perfil de " + nome + "?\n\nIsso apaga a conta, o login e os dados dela (montagens dela inclusive) e não tem volta.")) return;
      if (!confirm("Tem certeza mesmo? " + nome + " não vai conseguir mais entrar.")) return;
      var r = await sb.rpc("delete_profile_account", { p_profile_id: b.dataset.deleteProfile });
      if (r.error) { toast("Erro ao excluir: " + r.error.message); return; }
      toast("Perfil de " + nome + " excluído ✔");
      await loadData(); render();
    };
  });

  var sf = $("#settings-form");
  if (sf) sf.onsubmit = async function (ev) {
    ev.preventDefault();
    var fd = new FormData(sf);
    var r = await sb.from("profiles").update({
      name: String(fd.get("name") || "").trim() || null,
      phone: String(fd.get("phone") || "").trim() || null
    }).eq("id", state.profile.id);
    if (r.error) { toast("Erro: " + r.error.message); return; }
    await loadProfile(); toast("Ajustes salvos ✔"); render();
  };
  var pf = $("#password-form");
  if (pf) pf.onsubmit = async function (ev) {
    ev.preventDefault();
    var r = await sb.auth.updateUser({ password: new FormData(pf).get("password") });
    toast(r.error ? "Erro: " + r.error.message : "Senha trocada ✔");
    pf.reset();
  };
}

/* ---------- início ---------- */
async function boot() {
  render();
  if (!configured) return;
  sb.auth.onAuthStateChange(async function (_event, session) {
    var newUser = session ? session.user : null;
    // Voltar pra aba do navegador renova o token: se é o mesmo usuário
    // já carregado, não recarrega nada (mantém aba, rolagem e formulários).
    if (newUser && state.user && newUser.id === state.user.id && state.profile) {
      state.user = newUser;
      return;
    }
    state.user = newUser;
    state.profile = null; state.profiles = []; state.assemblies = [];
    if (state.user) {
      render();
      var ok = await loadProfile();
      if (!ok) { toast("Perfil não encontrado. Fale com o ADM."); render(); return; }
      state.tab = canSchedule() ? "montagens" : "agenda";
      await refresh();
    } else {
      render();
    }
  });
}
boot();
