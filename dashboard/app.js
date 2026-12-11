"use strict";
/* Retention Radar dashboard. No build step, no libraries: one small render function per page.
   Sections: helpers -> api/auth -> pages -> customer drawer -> tour -> start. */

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ic = (n) => `<svg class="i"><use href="#i-${n}"/></svg>`;
const money = (n, d = 0) => "$" + (n || 0).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (n, d = 0) => ((n || 0) * 100).toFixed(d) + "%";
const num = (n) => (n ?? 0).toLocaleString();
const badge = (l) => (l ? `<span class="badge ${l}">${l}</span>` : `<span class="badge off">Not scored</span>`);
const meter = (p, l = "") => `<div class="meter"><i class="${l}" style="width:${Math.min(100, p * 100)}%"></i></div>`;
const prob = (p, l) => (p == null ? "" : `<div class="prob">${meter(p, l)}<b class="num">${pct(p)}</b></div>`);
const nice = (s) => String(s || "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const empty = (icon, text) => `<div class="empty">${ic(icon)}<p>${text}</p></div>`;
const skeleton = () => `<div class="skeleton"></div><div class="skeleton"></div>`;
const kpi = (icon, tone, label, val, hint) =>
  `<div class="card kpi lift"><div class="ic ${tone}">${ic(icon)}</div><div class="label">${label}</div><div class="val num">${val}</div><div class="hint">${hint}</div></div>`;

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2800);
}

/* light that follows the mouse over any card */
document.addEventListener("pointermove", (e) => {
  const c = e.target.closest?.(".card"); if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty("--x", e.clientX - r.left + "px"); c.style.setProperty("--y", e.clientY - r.top + "px");
});

/* ---------- api + auth ---------- */
let token = null, me = null;
try { token = sessionStorage.getItem("rr_token"); } catch (e) { /* storage blocked: stay in memory */ }

async function api(path, { method = "GET", body, form } = {}) {
  const opts = { method, headers: {} };
  if (token) opts.headers.Authorization = "Bearer " + token;
  if (body) { opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }
  if (form) opts.body = form;
  const r = await fetch(path, opts);
  if (r.status === 401 && token) { logout(); throw new Error("Your session expired. Please sign in again."); }
  const isJson = (r.headers.get("content-type") || "").includes("json");
  const data = isJson ? await r.json() : await r.blob();
  if (!r.ok) throw new Error(data?.error?.message || `Request failed (${r.status})`);
  return data;
}

async function download(path, name) {
  const blob = await api(path);
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  a.click(); URL.revokeObjectURL(a.href);
}

function logout() {
  token = me = null;
  try { sessionStorage.removeItem("rr_token"); } catch (e) { /* ignore */ }
  $("#app").hidden = true; $("#login").hidden = false;
}

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault(); $("#loginErr").textContent = "";
  const f = Object.fromEntries(new FormData(e.target));
  try {
    const d = await api("/auth/login", { method: "POST", body: f });
    token = d.access_token;
    try { sessionStorage.setItem("rr_token", token); } catch (err) { /* ignore */ }
    start();
  } catch (err) { $("#loginErr").textContent = err.message; }
});
$("#logoutBtn").onclick = logout;

/* ---------- router ---------- */
const PAGES = {
  overview: ["Overview", "A one-minute picture of who is likely to leave, and what it costs.", overview],
  customers: ["Customers", "Every customer with their churn risk. Click any row for the full story.", customers],
  segments: ["Segments", "Which groups of customers leave the most?", segments],
  campaign: ["Campaign planner", "Pick a budget and see how much revenue a retention campaign could save.", campaign],
  actions: ["Action board", "Follow-up tasks for at-risk customers, from open to done.", actions],
  import: ["Import data", "Add or update customers from a CSV file. New customers are scored automatically.", importPage],
  model: ["Model quality", "How good is the prediction, in plain English?", model],
};

async function route() {
  const [name, query = ""] = location.hash.slice(1).split("?");
  const key = PAGES[name] ? name : "overview";
  const [title, sub, render] = PAGES[key];
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + key));
  $("#title").textContent = title; $("#sub").textContent = sub; document.title = title + " · Retention Radar";
  closeDrawer(); $("#view").innerHTML = skeleton(); $("#view").onclick = null;
  try { await render(new URLSearchParams(query)); }
  catch (err) { $("#view").innerHTML = `<div class="card">${empty("triangle-alert", esc(err.message))}<p style="text-align:center"><button class="btn" onclick="route()">Try again</button></p></div>`; }
}
window.addEventListener("hashchange", route);

/* ---------- Overview ---------- */
async function overview() {
  const [o, r, t, hr] = await Promise.all([
    api("/analytics/overview"), api("/analytics/risk-distribution"), api("/analytics/trends"), api("/analytics/high-risk"),
  ]);
  const c = r.counts, total = (c.High + c.Medium + c.Low) || 1;
  const a = (c.High / total) * 100, b = a + (c.Medium / total) * 100;
  const weekly = t.weekly.slice(-13), max = Math.max(...weekly.map((w) => w.churned), 1), w = 600 / (weekly.length || 1);
  const bars = weekly.map((x, k) => { const h = (x.churned / max) * 120;
    return `<rect x="${k * w + 5}" y="${135 - h}" width="${w - 10}" height="${h}" rx="5" fill="#c7cbff"><title>Week of ${x.week}: ${x.churned} customers left</title></rect>`; }).join("");
  const tone = { High: "high", Medium: "med", Low: "low" };
  const legend = ["High", "Medium", "Low"].map((l) =>
    `<a href="#customers?risk_level=${l}"><span><i style="background:var(--${tone[l]})"></i>${l} risk</span><b class="num">${num(c[l])}</b></a>`).join("");
  $("#view").innerHTML = `
    <div class="insight">${ic("lightbulb")}<p><b>${num(o.high_risk_count)} customers</b> (${pct(o.high_risk_count / (o.active_customers || 1), 1)} of active) are likely to leave soon.
      Together they pay <b>${money(o.revenue_at_risk)} per month</b> &mdash; ${pct(o.revenue_at_risk_share, 1)} of all monthly revenue. Start with the list below.</p></div>
    <div class="grid g4">
      ${kpi("users", "", "Active customers", num(o.active_customers), `${num(o.total_customers)} in total, ${num(o.churned_customers)} have already left`)}
      ${kpi("trending-down", "med", "Customers lost so far", pct(o.lifetime_churn_rate, 1), "Share of all customers who have left")}
      ${kpi("triangle-alert", "high", "High-risk customers", num(o.high_risk_count), "Most likely to leave &mdash; contact these first")}
      ${kpi("circle-dollar-sign", "high", "Revenue at risk", money(o.revenue_at_risk), "Monthly revenue from high-risk customers")}
    </div>
    <div class="grid g21">
      <div class="card"><h2>${ic("chart-pie")}Who is at risk?</h2>
        <div class="donut-wrap"><div class="donut" style="background:conic-gradient(var(--high) 0 ${a}%,var(--med) ${a}% ${b}%,var(--low) ${b}% 100%)"><div><span><b class="num">${num(total)}</b><br><span class="muted">scored</span></span></div></div>
        <div class="legend">${legend}<span class="muted" style="font-size:12.5px;padding:0 10px">Click a row to see those customers.</span></div></div></div>
      <div class="card"><h2>${ic("activity")}Customers leaving each week</h2>
        <svg class="chart" viewBox="0 0 600 170">${bars}<text x="0" y="160">${weekly[0]?.week || ""}</text><text x="600" y="160" text-anchor="end">${weekly.at(-1)?.week || ""}</text></svg></div>
    </div>
    <div class="card"><h2>${ic("flame")}Call these customers first</h2>
      <div class="tbl"><table><thead><tr><th>Customer</th><th>Contract</th><th class="r">Pays / month</th><th>Chance of leaving</th><th>Suggested next step</th></tr></thead><tbody>
      ${hr.items.slice(0, 8).map((x) => `<tr class="row" data-id="${x.customer_id}"><td class="who"><b>${esc(x.name)}</b><span>${esc(x.email)}</span></td><td>${nice(x.contract_type)}</td>
        <td class="r num">${money(x.monthly_charges, 2)}</td><td>${prob(x.churn_probability, "High")}</td><td>${esc(x.recommended_action)}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="pager"><span class="muted">Showing the 8 highest-risk active customers.</span><a class="btn" href="#customers?risk_level=High&is_active=true">See all high-risk customers</a></div></div>`;
  $("#view tbody").onclick = (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) openDrawer(tr.dataset.id); };
}

/* ---------- Customers (every record, searchable and pageable) ---------- */
async function customers(params) {
  const S = { q: "", risk_level: "", contract_type: "", is_active: "", sort_by: "id", order: "asc", page: 1, per_page: 25, ...Object.fromEntries(params) };
  const opt = (v, label, cur) => `<option value="${v}" ${String(cur) === v ? "selected" : ""}>${label}</option>`;
  $("#view").innerHTML = `
    <div class="card">
      <div class="bar">
        <div class="search">${ic("search")}<input id="q" placeholder="Search name, email or ID  (Ctrl+K)" value="${esc(S.q)}"></div>
        <span id="chips">${["", "High", "Medium", "Low"].map((l) => `<button class="chip ${S.risk_level === l ? "on" : ""}" data-risk="${l}">${l || "All risks"}</button>`).join(" ")}</span>
        <select id="contract">${opt("", "Any contract", S.contract_type)}${opt("month-to-month", "Month-to-month", S.contract_type)}${opt("one-year", "One year", S.contract_type)}${opt("two-year", "Two year", S.contract_type)}</select>
        <select id="status">${opt("", "Active + churned", S.is_active)}${opt("true", "Active only", S.is_active)}${opt("false", "Churned only", S.is_active)}</select>
        <select id="sort">${opt("id|asc", "Sort: customer ID", S.sort_by + "|" + S.order)}${opt("monthly_charges|desc", "Sort: highest bill", S.sort_by + "|" + S.order)}${opt("tenure_months|asc", "Sort: newest customers", S.sort_by + "|" + S.order)}${opt("tenure_months|desc", "Sort: longest customers", S.sort_by + "|" + S.order)}${opt("name|asc", "Sort: name A-Z", S.sort_by + "|" + S.order)}</select>
        <button class="btn" id="exp">${ic("download")}Export all (CSV)</button>
      </div>
      <div class="tbl"><table><thead><tr><th>Customer</th><th>Contract</th><th class="r">Tenure</th><th class="r">Pays / month</th><th>Risk</th><th>Status</th></tr></thead><tbody id="rows"></tbody></table></div>
      <div class="pager"><span class="muted" id="count"></span><span><select id="per">${[25, 50, 100].map((n) => opt(String(n), n + " per page", S.per_page)).join("")}</select>
        <button class="btn sm" id="prev">${ic("chevron-left")}Prev</button> <span id="pg" class="muted"></span> <button class="btn sm" id="next">Next${ic("chevron-right")}</button></span></div>
    </div>`;

  async function load() {
    const qs = new URLSearchParams(Object.entries(S).filter(([, v]) => v !== ""));
    history.replaceState(null, "", "#customers?" + qs);  // keeps the view shareable without re-rendering
    $("#rows").innerHTML = `<tr><td colspan="6"><div class="skeleton"></div></td></tr>`;
    const d = await api("/customers?" + qs);
    $("#rows").innerHTML = d.items.length ? d.items.map((c) => `
      <tr class="row" data-id="${c.id}"><td class="who"><b>${esc(c.name)}</b><span>${esc(c.email)}</span></td><td>${nice(c.contract_type)}</td>
      <td class="r num">${c.tenure_months} mo</td><td class="r num">${money(c.monthly_charges, 2)}</td>
      <td>${c.is_active ? `${badge(c.latest_risk_level)} ${prob(c.latest_churn_probability, c.latest_risk_level)}` : '<span class="badge off">Churned</span>'}</td>
      <td>${c.is_active ? "Active" : "Left " + (c.churned_at || "").slice(0, 10)}</td></tr>`).join("")
      : `<tr><td colspan="6">${empty("search", "No customers match these filters.")}</td></tr>`;
    const from = d.total ? (d.page - 1) * d.per_page + 1 : 0;
    $("#count").textContent = `Showing ${num(from)}–${num(Math.min(d.page * d.per_page, d.total))} of ${num(d.total)} customers`;
    $("#pg").textContent = `Page ${d.page} of ${num(d.total_pages || 1)}`;
    $("#prev").disabled = d.page <= 1; $("#next").disabled = d.page >= d.total_pages;
  }
  const reload = (patch) => { Object.assign(S, patch, { page: patch.page || 1 }); load().catch((e) => toast(e.message)); };
  $("#q").oninput = debounce((e) => reload({ q: e.target.value.trim() }));
  $("#chips").onclick = (e) => { const b = e.target.closest("[data-risk]"); if (!b) return;
    document.querySelectorAll("#chips .chip").forEach((x) => x.classList.toggle("on", x === b)); reload({ risk_level: b.dataset.risk }); };
  $("#contract").onchange = (e) => reload({ contract_type: e.target.value });
  $("#status").onchange = (e) => reload({ is_active: e.target.value });
  $("#sort").onchange = (e) => { const [sort_by, order] = e.target.value.split("|"); reload({ sort_by, order }); };
  $("#per").onchange = (e) => reload({ per_page: +e.target.value });
  $("#prev").onclick = () => reload({ page: S.page - 1 }); $("#next").onclick = () => reload({ page: +S.page + 1 });
  $("#exp").onclick = () => download("/export/customers.csv", "customers.csv").catch((e) => toast(e.message));
  $("#rows").onclick = (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) openDrawer(tr.dataset.id); };
  await load();
}

/* ---------- Segments ---------- */
const DIMENSIONS = { contract_type: "Contract", tenure_bucket: "Time as a customer", charge_band: "Monthly bill", internet_service: "Internet service",
  payment_method: "Payment method", tech_support: "Tech support", online_security: "Online security", streaming_tv: "Streaming TV",
  paperless_billing: "Paperless billing", partner: "Has partner", dependents: "Has dependents", senior_citizen: "Senior citizen" };

async function segments(params) {
  const dim = DIMENSIONS[params.get("dimension")] ? params.get("dimension") : "contract_type";
  const d = await api("/analytics/explorer?dimension=" + dim);
  const segs = d.segments.slice().sort((x, y) => y.lifetime_churn_rate - x.lifetime_churn_rate);
  const label = (s) => (dim === "senior_citizen" ? (s === "1" ? "Senior" : "Not senior") : nice(s));
  const worst = segs[0];
  $("#view").innerHTML = `
    <div class="bar"><label style="display:flex;align-items:center;gap:10px">Group customers by
      <select id="dim">${Object.entries(DIMENSIONS).map(([k, v]) => `<option value="${k}" ${k === dim ? "selected" : ""}>${v}</option>`).join("")}</select></label></div>
    ${worst ? `<div class="insight">${ic("lightbulb")}<p>Customers in <b>${esc(label(worst.segment))}</b> leave the most: <b>${pct(worst.lifetime_churn_rate, 1)}</b> of them have already left.</p></div>` : ""}
    <div class="card"><div class="tbl"><table><thead><tr><th>Group</th><th class="r">Customers</th><th style="width:28%">Share who left</th><th class="r">High-risk now</th><th class="r">Revenue at risk</th></tr></thead><tbody>
    ${segs.map((s) => `<tr ${dim === "contract_type" ? `class="row" data-seg="${esc(s.segment)}"` : ""}><td><b>${esc(label(s.segment))}</b></td><td class="r num">${num(s.customers)}</td>
      <td>${prob(s.lifetime_churn_rate, s.lifetime_churn_rate > 0.3 ? "High" : s.lifetime_churn_rate > 0.15 ? "Medium" : "Low")}</td>
      <td class="r num">${num(s.high_risk)}</td><td class="r num">${money(s.revenue_at_risk)}</td></tr>`).join("")}
    </tbody></table></div>${dim === "contract_type" ? '<p class="muted" style="margin-top:10px">Click a contract type to list its customers.</p>' : ""}</div>`;
  $("#dim").onchange = (e) => (location.hash = "#segments?dimension=" + e.target.value);
  $("#view tbody").onclick = (e) => { const tr = e.target.closest("tr[data-seg]"); if (tr) location.hash = "#customers?contract_type=" + tr.dataset.seg; };
}

/* ---------- Campaign planner ---------- */
async function campaign() {
  const V = { budget: 10000, offer_cost: 20, success_rate: 0.3, horizon_months: 12 };
  $("#view").innerHTML = `
    <div class="grid g12"><div class="card form3"><h2>${ic("sliders-horizontal")}Your assumptions</h2>
      <label><span>Budget: <b id="v-budget"></b></span><input type="range" id="budget" min="1000" max="100000" step="1000" value="${V.budget}"></label>
      <label><span>Cost of one retention offer: <b id="v-offer_cost"></b></span><input type="range" id="offer_cost" min="5" max="200" step="5" value="${V.offer_cost}"></label>
      <label><span>Share of contacted customers we keep: <b id="v-success_rate"></b></span><input type="range" id="success_rate" min="0.05" max="0.8" step="0.05" value="${V.success_rate}"></label>
      <label><span>Months of revenue we protect: <b id="v-horizon_months"></b></span><input type="range" id="horizon_months" min="3" max="36" step="3" value="${V.horizon_months}"></label>
      <p class="muted">The planner ranks customers by expected value and contacts as many as the budget allows.</p></div>
      <div id="out"></div></div>`;
  const fmt = { budget: money, offer_cost: money, success_rate: (v) => pct(v), horizon_months: (v) => v + " months" };

  async function calc() {
    for (const k in V) { V[k] = +$("#" + k).value; $("#v-" + k).textContent = fmt[k](V[k]); }
    const d = await api("/analytics/campaign?" + new URLSearchParams(V));
    const pts = d.gain_curve.map((g) => `${g.contacted_share * 560 + 20},${150 - g.churn_captured_share * 130}`).join(" ");
    $("#out").innerHTML = `
      <div class="grid g2" style="margin-bottom:16px">
        ${kpi("target", "", "Customers to contact", num(d.targeted_customers), `${pct(d.targeted_share, 1)} of active customers`)}
        ${kpi("banknote", "med", "Campaign cost", money(d.total_cost), "Offers sent to the customers above")}
        ${kpi("shield-check", "low", "Revenue we could save", money(d.expected_revenue_saved), `About ${num(Math.round(d.expected_customers_saved))} customers kept`)}
        ${kpi("badge-percent", d.net_value >= 0 ? "low" : "high", "Net value", money(d.net_value), `Return: ${d.roi.toFixed(1)}x the money spent`)}
      </div>
      <div class="card"><h2>${ic("activity")}Why start with the riskiest?</h2>
        <svg class="chart" viewBox="0 0 600 170"><line x1="20" y1="150" x2="580" y2="20" stroke="#d6d9e6" stroke-dasharray="4"/><polyline points="20,150 ${pts}" fill="none" stroke="#4f46e5" stroke-width="3" stroke-linejoin="round"/>
        <text x="20" y="166">Customers contacted &rarr;</text><text x="580" y="166" text-anchor="end">all</text></svg>
        <p class="muted">The purple line shows the share of leavers we reach. The dotted line is what random calling would achieve.</p></div>
      <div style="margin-top:16px" class="card"><h2>${ic("users")}Top customers in this campaign</h2><div class="tbl"><table><thead><tr><th>Customer</th><th>Chance of leaving</th><th class="r">Expected value</th><th>Next step</th></tr></thead><tbody>
      ${d.top_customers.slice(0, 8).map((c) => `<tr class="row" data-id="${c.customer_id}"><td><b>${esc(c.name)}</b></td><td>${prob(c.churn_probability, c.risk_level)}</td><td class="r num">${money(c.expected_value)}</td><td>${esc(c.recommended_action)}</td></tr>`).join("")}
      </tbody></table></div><div class="pager"><span></span><button class="btn primary" id="mk">${ic("circle-check")}Create ${num(d.targeted_customers)} follow-up tasks</button></div></div>`;
    $("#out tbody").onclick = (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) openDrawer(tr.dataset.id); };
    $("#mk").onclick = async () => {
      try { const r = await api("/actions/bulk", { method: "POST", body: { customer_ids: d.customer_ids, offer_cost: V.offer_cost } });
        toast(`${num(r.created)} tasks created (${num(r.skipped)} already had one)`); } catch (e) { toast(e.message); }
    };
  }
  const run = debounce(() => calc().catch((e) => toast(e.message)), 350);
  ["budget", "offer_cost", "success_rate", "horizon_months"].forEach((k) => ($("#" + k).oninput = run));
  await calc();
}

/* ---------- Action board ---------- */
async function actions() {
  const cols = [["open", "To do", "clock"], ["in_progress", "In progress", "play"], ["done", "Done", "circle-check"]];
  const [o, ...lists] = await Promise.all([api("/analytics/outcomes"), ...cols.map(([s]) => api(`/actions?status=${s}&per_page=12`))]);
  const btn = (id, label, patch, cls = "") => `<button class="btn sm ${cls}" data-id="${id}" data-patch='${JSON.stringify(patch)}'>${label}</button>`;
  const card = (a, status) => `<div class="task"><b class="who"><a href="#" data-cust="${a.customer_id}">${esc(a.customer_name)}</a></b><span>${esc(a.action)}</span>
    <span class="muted">${a.due_date ? "Due " + a.due_date + " · " : ""}Offer cost ${money(a.offer_cost)}</span><div class="row">
    ${status === "open" ? btn(a.id, "Start", { status: "in_progress" }) : ""}${status === "in_progress" ? btn(a.id, "Mark done", { status: "done" }, "primary") : ""}
    ${status === "done" && !a.outcome ? btn(a.id, "Customer kept", { outcome: "retained" }) + btn(a.id, "Customer lost", { outcome: "lost" }) : ""}
    ${a.outcome ? `<span class="badge ${a.outcome === "retained" ? "Low" : "High"}">${a.outcome === "retained" ? "Kept" : "Lost"}</span>` : ""}</div></div>`;
  $("#view").innerHTML = `
    <div class="insight">${ic("shield-check")}<p>So far <b>${num(o.retained)}</b> customers were kept and <b>${num(o.lost)}</b> lost${o.success_rate != null ? ` &mdash; a <b>${pct(o.success_rate)}</b> success rate` : ""}.
      Retained revenue: <b>${money(o.monthly_revenue_retained)} per month</b>, for an offer cost of ${money(o.total_offer_cost)}.</p></div>
    <div class="board">${cols.map(([s, label, icon], k) => `<div class="card col"><h2><span style="display:flex;gap:8px;align-items:center">${ic(icon)}${label}</span><span class="badge off">${num(lists[k].total)}</span></h2>
      ${lists[k].items.map((a) => card(a, s)).join("") || empty("circle-check", "Nothing here.")}
      ${lists[k].total > 12 ? `<p class="muted">Showing 12 of ${num(lists[k].total)}.</p>` : ""}</div>`).join("")}</div>`;
  $("#view").onclick = async (e) => {
    const c = e.target.closest("[data-cust]"); if (c) { e.preventDefault(); return openDrawer(c.dataset.cust); }
    const b = e.target.closest("[data-patch]"); if (!b) return;
    try { await api("/actions/" + b.dataset.id, { method: "PUT", body: JSON.parse(b.dataset.patch) }); actions(); } catch (err) { toast(err.message); }
  };
}

/* ---------- Import ---------- */
async function importPage() {
  const jobs = await api("/imports");
  const isAdmin = me?.role === "admin";
  $("#view").innerHTML = `
    ${isAdmin ? `<div class="card" style="margin-bottom:16px"><div class="drop" id="drop">${ic("upload")}<p><b>Drop a CSV file here</b> or click to choose one</p><p class="muted">Needs: name, email, monthly_charges, contract_type. Maximum 50 MB.</p></div>
      <input type="file" id="file" accept=".csv" hidden>
      <div class="bar" style="margin:14px 0 0"><label style="display:flex;gap:8px;align-items:center">If a customer already exists
        <select id="mode"><option value="skip">Skip it</option><option value="update">Update only the columns in my file</option></select></label>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="score" checked style="width:auto">Score new customers after import</label>
        <button class="btn" id="tpl">${ic("download")}Download template</button></div><div id="prog"></div></div>`
      : `<div class="insight">${ic("info")}<p>Only administrators can upload files. You can still see the import history below.</p></div>`}
    <div class="card"><h2>${ic("clock")}Import history</h2><div class="tbl"><table><thead><tr><th>File</th><th>Status</th><th class="r">Added</th><th class="r">Updated</th><th class="r">Rejected</th><th>When</th></tr></thead><tbody>
    ${jobs.map((j) => `<tr><td><b>${esc(j.filename)}</b></td><td><span class="badge ${j.status === "completed" ? "Low" : j.status === "failed" ? "High" : "Medium"}">${esc(j.status)}</span></td>
      <td class="r num">${num(j.created_count)}</td><td class="r num">${num(j.updated_count)}</td><td class="r num">${num(j.rejected_count)}</td><td>${esc((j.created_at || "").slice(0, 16).replace("T", " "))}</td></tr>`).join("")
      || `<tr><td colspan="6">${empty("upload", "No imports yet.")}</td></tr>`}</tbody></table></div></div>`;
  if (!isAdmin) return;
  const pick = () => $("#file").click(), drop = $("#drop");
  drop.onclick = pick;
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); }; drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); send(e.dataTransfer.files[0]); };
  $("#file").onchange = (e) => send(e.target.files[0]);
  $("#tpl").onclick = () => download("/imports/template.csv", "customers_template.csv").catch((e) => toast(e.message));

  async function send(file) {
    if (!file) return;
    const form = new FormData(); form.append("file", file); form.append("mode", $("#mode").value); form.append("score_after", $("#score").checked);
    try {
      let job = await api("/imports", { method: "POST", form });
      while (job.status === "running" || job.status === "pending" || job.status === "queued") {
        const p = job.total_rows ? job.processed_rows / job.total_rows : 0;
        $("#prog").innerHTML = `<p style="margin:14px 0 6px">${esc(job.phase || "working")}… ${pct(p)}</p>${meter(p)}`;
        await new Promise((r) => setTimeout(r, 1000)); job = await api("/imports/" + job.id);
      }
      toast(job.message || "Import finished"); importPage();
    } catch (e) { toast(e.message); }
  }
}

/* ---------- Model quality (plain English first, numbers second) ---------- */
async function model() {
  const m = await api("/model/info"), op = m.operating_point, h = m.held_out_metrics[m.algorithm] || {};
  const tiers = m.calibration?.risk_tiers || {};
  const fi = (m.feature_importance || []).slice(0, 8), fmax = Math.max(...fi.map((f) => f.importance), 0.01);
  $("#view").innerHTML = `
    ${op ? `<div class="insight">${ic("lightbulb")}<p>If we contact the <b>${pct(op.flagged_share)}</b> of customers marked <b>High risk</b>, we reach <b>${pct(op.recall)}</b> of everyone who would leave,
      and <b>${pct(op.precision)}</b> of those calls go to customers who really were about to leave. (Tested on ${num(m.n_test_rows)} customers the model had never seen.)</p></div>` : ""}
    <div class="grid g4">
      ${kpi("target", "", "Leavers we catch", op ? pct(op.recall) : "–", "Of all customers who left, share in the High group")}
      ${kpi("shield-check", "low", "Calls that hit", op ? pct(op.precision) : "–", "Of High-risk customers, share who really left")}
      ${kpi("activity", "", "Ranking quality (ROC-AUC)", (h.roc_auc || 0).toFixed(2), "0.5 is a coin flip, 1.0 is perfect")}
      ${kpi("brain", "", "Model", esc(nice(m.algorithm.replace(/_/g, " "))), `${esc(m.model_version)} · ${m.n_features} signals`)}
    </div>
    <div class="grid g2">
      <div class="card"><h2>${ic("layers")}Do the risk levels mean what they say?</h2><div class="tbl"><table><thead><tr><th>Level</th><th class="r">Customers</th><th class="r">Predicted</th><th class="r">Actually left</th></tr></thead><tbody>
        ${["High", "Medium", "Low"].map((l) => tiers[l] ? `<tr><td>${badge(l)}</td><td class="r num">${num(tiers[l].customers)}</td><td class="r num">${pct(tiers[l].mean_predicted)}</td><td class="r num">${pct(tiers[l].actual_churn_rate)}</td></tr>` : "").join("")}
        </tbody></table></div><p class="muted" style="margin-top:10px">&ldquo;Predicted&rdquo; and &ldquo;Actually left&rdquo; are close, so the percentages can be trusted as probabilities.</p></div>
      <div class="card"><h2>${ic("sparkles")}What drives churn most</h2>
        ${fi.map((f) => `<div class="hbar"><span class="name" title="${esc(f.feature)}">${esc(reasonText(f.feature.replace("_", "=")))}</span>${meter(f.importance / fmax, f.direction.startsWith("increases") ? "High" : "Low")}<span class="muted">${f.direction.startsWith("increases") ? "raises" : "lowers"}</span></div>`).join("")}</div>
    </div>
    <div class="card"><h2>${ic("chart-pie")}Models compared (held-out test data)</h2><div class="tbl"><table><thead><tr><th>Model</th><th class="r">Recall</th><th class="r">Precision</th><th class="r">F1</th><th class="r">ROC-AUC</th></tr></thead><tbody>
      ${Object.entries(m.held_out_metrics).map(([k, v]) => `<tr><td><b>${nice(k.replace(/_/g, " "))}</b> ${k === m.algorithm ? '<span class="badge Low">in use</span>' : ""}</td><td class="r num">${pct(v.recall, 1)}</td><td class="r num">${pct(v.precision, 1)}</td><td class="r num">${pct(v.f1, 1)}</td><td class="r num">${v.roc_auc.toFixed(3)}</td></tr>`).join("")}
      </tbody></table></div><p class="muted" style="margin-top:10px">Data: ${esc(m.data_source)} · trained ${esc((m.trained_at || "").slice(0, 10))}. These comparison rows use a 50% cut-off; the headline numbers above use the High-risk cut-off the app really applies.</p></div>`;
}

/* ---------- Customer drawer: details, reasons, what-if ---------- */
const CONTRACT = { "month-to-month": "Month-to-month", "one-year": "One year", "two-year": "Two year" };
const FEATURE_OF = { SeniorCitizen: "senior_citizen", Partner: "partner", Dependents: "dependents", PhoneService: "phone_service", MultipleLines: "multiple_lines",
  InternetService: "internet_service", OnlineSecurity: "online_security", OnlineBackup: "online_backup", DeviceProtection: "device_protection", TechSupport: "tech_support",
  StreamingTV: "streaming_tv", StreamingMovies: "streaming_movies", PaperlessBilling: "paperless_billing", PaymentMethod: "payment_method" };
const reasonText = (f) => f.replace("tenure (short)", "Short time as a customer").replace("tenure (long)", "Long time as a customer")
  .replace("MonthlyCharges (high)", "High monthly bill").replace("MonthlyCharges (low)", "Low monthly bill").replace(/([a-z])([A-Z])/g, "$1 $2").replace("=", ": ");

function closeDrawer() { $("#drawer").hidden = true; }
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

async function openDrawer(id) {
  const dr = $("#drawer"); dr.hidden = false; dr.onclick = (e) => { if (e.target === dr) closeDrawer(); };
  dr.innerHTML = `<div class="panel">${skeleton()}</div>`;
  try {
    const [c, p] = await Promise.all([api("/customers/" + id), api(`/predictions?customer_id=${id}&per_page=1`)]);
    const pr = p.items[0], lvl = pr?.risk_level;
    const kv = (k, v) => `<div><span>${k}</span><b>${esc(v ?? "–")}</b></div>`;
    dr.innerHTML = `<div class="panel">
      <div class="head"><div class="avatar">${esc(c.name.split(" ").map((w) => w[0]).slice(0, 2).join(""))}</div><div><h2>${esc(c.name)}</h2><span class="muted">${esc(c.email)}</span></div>
        <button class="btn sm x" id="x" aria-label="Close">${ic("x")}</button></div>
      ${!c.is_active ? `<div class="insight">${ic("info")}<p>This customer left on <b>${esc((c.churned_at || "").slice(0, 10))}</b>.</p></div>`
        : pr ? `<div class="gauge ${lvl}"><span class="big num">${pct(pr.churn_probability)}</span><div><b>chance of leaving</b><br>${badge(lvl)}</div></div>
          <div class="sec">${ic("lightbulb")}Why the model thinks so</div>
          ${pr.key_factors.map((f) => `<div class="reason ${f.impact > 0 ? "up" : "down"}">${ic(f.impact > 0 ? "arrow-up-right" : "arrow-down-right")}<span>${esc(reasonText(f.feature))} <span class="muted">&mdash; ${f.impact > 0 ? "raises" : "lowers"} risk</span></span></div>`).join("")}
          <div class="sec">${ic("phone")}Suggested next step</div><div class="insight" style="margin:0"><p style="flex:1">${esc(pr.recommended_action)}</p><button class="btn primary sm" id="task">Create task</button></div>`
        : `<div class="insight">${ic("info")}<p style="flex:1">This customer has not been scored yet.</p><button class="btn primary sm" id="score">Score now</button></div>`}
      <div class="sec">${ic("user")}Profile</div>
      <div class="kv">${kv("Contract", CONTRACT[c.contract_type])}${kv("Tenure", c.tenure_months + " months")}${kv("Monthly bill", money(c.monthly_charges, 2))}${kv("Total paid", money(c.total_charges, 2))}
        ${kv("Internet", c.internet_service)}${kv("Payment", c.payment_method)}${kv("Tech support", c.tech_support)}${kv("Customer since", c.signup_date)}</div>
      ${c.is_active ? `<div class="sec">${ic("sliders-horizontal")}What if&hellip;? <span class="muted" style="font-weight:400">(nothing is saved)</span></div>
        <div class="form3"><label><span>Months as customer: <b id="w-t">${c.tenure_months}</b></span><input type="range" id="wt" min="0" max="72" value="${Math.min(72, c.tenure_months)}"></label>
        <label><span>Monthly bill: <b id="w-m">${money(c.monthly_charges)}</b></span><input type="range" id="wm" min="18" max="120" value="${Math.round(Math.min(120, Math.max(18, c.monthly_charges)))}"></label>
        <label>Contract<select id="wc">${Object.entries(CONTRACT).map(([k, v]) => `<option value="${k}" ${k === c.contract_type ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        <div class="gauge Low" id="wr" style="margin:0"><span class="big num">–</span><div class="muted">new chance of leaving</div></div></div>` : ""}</div>`;
    $("#x").onclick = closeDrawer;
    if ($("#score")) $("#score").onclick = async () => { try { await api("/predict", { method: "POST", body: { customer_id: +id } }); openDrawer(id); } catch (e) { toast(e.message); } };
    if ($("#task")) $("#task").onclick = async () => { try { await api("/actions", { method: "POST", body: { customer_id: +id, action: pr.recommended_action, prediction_id: pr.id } }); toast("Task created"); } catch (e) { toast(e.message); } };
    if (c.is_active) whatIf(c, pr);
  } catch (e) { dr.innerHTML = `<div class="panel">${empty("triangle-alert", esc(e.message))}<p style="text-align:center"><button class="btn" id="x">Close</button></p></div>`; $("#x").onclick = closeDrawer; }
}

function whatIf(c, pr) {
  const run = debounce(async () => {
    $("#w-t").textContent = $("#wt").value; $("#w-m").textContent = money(+$("#wm").value);
    const f = { tenure: +$("#wt").value, MonthlyCharges: +$("#wm").value, Contract: CONTRACT[$("#wc").value] };
    for (const [k, col] of Object.entries(FEATURE_OF)) if (c[col] != null) f[k] = c[col];
    try {
      const r = await api("/predict", { method: "POST", body: { features: f } });
      const was = pr ? ` (now ${pct(pr.churn_probability)})` : "";
      $("#wr").className = "gauge " + r.risk_level;
      $("#wr").innerHTML = `<span class="big num">${pct(r.churn_probability)}</span><div><b>new chance of leaving</b><span class="muted">${was}</span><br>${badge(r.risk_level)}</div>`;
    } catch (e) { toast(e.message); }
  }, 250);
  ["wt", "wm", "wc"].forEach((k) => ($("#" + k).oninput = run));
  run();
}

/* Ctrl+K (or Cmd+K): jump to the customer search from anywhere */
document.addEventListener("keydown", (e) => {
  if (!((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") || $("#app").hidden) return;
  e.preventDefault(); closeDrawer();
  if (!location.hash.startsWith("#customers")) location.hash = "#customers";
  let tries = 0; (function focus() { const q = $("#q"); if (q) return q.focus(); if (++tries < 40) setTimeout(focus, 100); })();
});

/* ---------- guided tour ---------- */
const STEPS = [
  ["overview", "Start here", "These cards answer: how many customers are at risk, and how much money is that? The table lists who to call first."],
  ["customers", "Every record", "Search, filter and page through all customers. Click any row to open the details."],
  ["segments", "Find the pattern", "See which groups leave the most, such as month-to-month contracts."],
  ["campaign", "Plan the money", "Move the sliders to see the cost and the revenue a retention campaign could save."],
  ["actions", "Track the work", "Turn at-risk customers into tasks and record whether each customer was kept."],
  ["model", "Can we trust it?", "A plain-English check of how accurate the predictions are."],
];
function tour(i = 0) {
  const t = $("#tour"); if (i >= STEPS.length) { t.hidden = true; return; }
  const [page, title, text] = STEPS[i]; location.hash = "#" + page; t.hidden = false;
  t.innerHTML = `<span class="badge Low">Step ${i + 1} of ${STEPS.length}</span><h3 style="margin-top:10px">${title}</h3><p class="muted" style="margin-top:4px">${text}</p>
    <div class="row"><button class="btn ghost sm" id="skip">Skip tour</button><button class="btn primary sm" id="nx">${i + 1 === STEPS.length ? "Finish" : "Next"}</button></div>`;
  $("#skip").onclick = () => (t.hidden = true); $("#nx").onclick = () => tour(i + 1);
}
$("#tourBtn").onclick = () => tour(0);

/* ---------- start ---------- */
async function start() {
  try { me = await api("/auth/me"); } catch (e) { return logout(); }
  $("#login").hidden = true; $("#app").hidden = false; $("#who").textContent = "Sign out (" + me.email.split("@")[0] + ")";
  route();
}
$("#login").hidden = !!token;
if (token) start();
