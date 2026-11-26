/* Who Runs New York: one tool. The flow chart drives a sticky map + agency card.
   Mount: <div class="wrny" data-src="data.json"> ... see index.html for the markup. Needs d3 v7. */
(function(){
const R = document.querySelector(".wrny");
if (!R || !window.d3) return;
const vw = () => document.documentElement.style.setProperty("--wrny-vw", document.documentElement.clientWidth + "px");
vw(); addEventListener("resize", vw);
const fmt = d3.format(",");
const usd = v => v >= 1e9 ? "$" + (v/1e9).toFixed(1) + "B" : v >= 1e6 ? "$" + Math.round(v/1e6) + "M" : "$" + fmt(Math.round(v));
const CH = [-74.0059, 40.7127]; // City Hall
const ALIAS = {DHS: "HRA"}; // DHS projects roll up to DSS
const narrow = () => matchMedia("(max-width:1060px)").matches;
let D, byShort = {}, leadOf = {}, pinned = null; // pinned = {nodes, lead?}

function haversine(a, b){const R=6371000,r=Math.PI/180,dl=(b[1]-a[1])*r,dn=(b[0]-a[0])*r,x=Math.sin(dl/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(x))}
function acroSet(nodes){ const s = new Set(nodes.map(n => n.cpdb).filter(Boolean)); return p => s.has(ALIAS[p[2]] || p[2]); }

Promise.all([fetch(R.dataset.src || "data.json").then(r => r.json()), document.fonts.ready]).then(([d]) => {
  D = d;
  D.leads.unshift({key: "mayor", name: "Reports Straight to the Mayor", short: "Straight to Mayor"});
  D.leads.forEach(l => leadOf[l.key] = l);
  D.nodes.forEach(n => { byShort[n.short] = n; n.mapped = 0; });
  D.points.forEach(p => { const a = ALIAS[p[2]] || p[2]; D.nodes.forEach(n => { if (n.cpdb === a) n.mapped++; }); });
  notes(); flow(); outer(); map();
  select(byShort["Parks"], false);
});

function notes(){
  const sup = D.nodes.filter(n => n.rel === "supervises");
  const T = d3.sum(sup, n => n.headcount || 0);
  const fdm = d3.sum(sup.filter(n => n.parent === "fdm"), n => n.headcount || 0);
  const hqs = D.nodes.filter(n => n.hq && n.kind !== "outer");
  const near = hqs.filter(n => haversine([n.hq.lon, n.hq.lat], CH) <= 800).length;
  const mapped = D.points.length;
  document.getElementById("wrny-notes").innerHTML =
    `<p class="note">${fmt(T)} full-time workers report up to the mayor. ${Math.round(100*fdm/T)}% sit under one person, the First Deputy Mayor, because that post covers police and schools.</p>
     <p class="note">${near} of ${hqs.length} city headquarters sit within a 10-minute walk of City Hall. The work happens everywhere else.</p>
     <p class="note">Only ${fmt(mapped)} of 12,929 capital projects have a location (${Math.round(100*mapped/12929)}%). Agencies that build for others, like DDC, show up as the builder.</p>`;
}

/* ---------- flow chart ---------- */
function flow(){
  const svg = d3.select("#wrny-flow");
  const W = 900, x0 = 8, x1 = 260, x2 = 530, bw = 14, gap = 10, minSlot = 24;
  const groups = D.leads.map(l => {
    const kids = D.nodes.filter(n => n.rel === "supervises" && n.parent === l.key);
    const paid = kids.filter(n => n.headcount).sort((a,b) => b.headcount - a.headcount);
    const unpaid = kids.filter(n => !n.headcount);
    return {l, kids, paid, unpaid, hc: d3.sum(paid, n => n.headcount)};
  });
  const T = d3.sum(groups, g => g.hc);
  const k = 620 / T;
  let y = 10; const rows = [];
  groups.forEach(g => {
    g.paid.forEach(n => { const h = n.headcount * k; rows.push({n, g, y, h}); y += Math.max(h, minSlot - 4) + 4; });
    if (g.unpaid.length) { rows.push({g, offices: g.unpaid, y, h: 0}); y += minSlot + 4; }
    y += gap;
  });
  const H = y + 10;
  let ly = 10;
  groups.forEach(g => {
    const mine = rows.filter(r => r.g === g);
    const top = mine[0].y, bot = mine[mine.length-1].y + Math.max(mine[mine.length-1].h, 18);
    g.h = Math.max(g.hc * k, 3);
    g.y = Math.max(ly, (top + bot)/2 - g.h/2);
    ly = g.y + Math.max(g.h, 34) + 8;
  });
  const my = (H - T*k)/2;
  svg.attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).style("max-width","100%").style("height","auto").style("min-width","720px");
  const link = (xa, ya, xb, yb, h) => { const m = (xa+xb)/2; return `M${xa},${ya}C${m},${ya} ${m},${yb} ${xb},${yb}L${xb},${yb+h}C${m},${yb+h} ${m},${ya+h} ${xa},${ya+h}Z`; };
  let mcur = my;
  const bands = svg.append("g");
  groups.forEach(g => { const h = g.hc*k; if (h > 0) bands.append("path").attr("class","band").attr("data-lead", g.l.key).attr("data-up", 1).attr("d", link(x0+bw, mcur, x1, g.y, h)); mcur += h; });
  groups.forEach(g => { let c = g.y; rows.filter(r => r.g === g && r.n).forEach(r => { bands.append("path").attr("class","band").attr("data-lead", g.l.key).attr("data-short", r.n.short).attr("d", link(x1+bw, c, x2, r.y, r.h)); c += r.h; }); });
  svg.append("rect").attr("class","nodebar").attr("x",x0).attr("y",my).attr("width",bw).attr("height",T*k);
  svg.append("text").attr("x",x0+bw+8).attr("y",my-30).attr("class","leadlbl").text("Mayor");
  svg.append("text").attr("x",x0+bw+8).attr("y",my-10).attr("class","num").text(fmt(T) + " people");
  const act = f => function(e){ if (e.type === "click" || e.key === "Enter" || e.key === " "){ e.preventDefault(); f(); } };
  groups.forEach(g => {
    const gg = svg.append("g").attr("class","row").attr("tabindex",0).attr("data-lead", g.l.key)
      .on("mouseenter", () => { hot(g.l.key); preview(g.kids); }).on("mouseleave", unpreview)
      .on("click keydown", act(() => selectLead(g.l.key)));
    gg.append("rect").attr("class","nodebar").attr("x",x1).attr("y",g.y).attr("width",bw).attr("height",Math.max(g.h,3));
    gg.append("text").attr("class","leadlbl lbl").attr("x",x1+bw+8).attr("y",g.y+14).text(g.l.short);
    gg.append("text").attr("class","num").attr("x",x1+bw+8).attr("y",g.y+32).text(g.hc ? fmt(g.hc) : "offices only");
  });
  rows.forEach(r => {
    const gg = svg.append("g").attr("class","row").attr("tabindex",0);
    if (r.n){
      const cy = r.y + Math.max(r.h,16)/2 + 6;
      gg.attr("data-short", r.n.short).on("click keydown", act(() => select(r.n)))
        .on("mouseenter", () => { hot(r.g.l.key, r.n.short); preview([r.n]); }).on("mouseleave", unpreview);
      gg.append("rect").attr("class","nodebar").attr("x",x2).attr("y",r.y).attr("width",bw).attr("height",Math.max(r.h,1.5));
      const lbl = gg.append("text").attr("class","lbl").attr("x",x2+bw+10).attr("y",cy).text(r.n.short);
      // map hint: ◆ + how many of its projects are on the map
      if (r.n.hq || r.n.mapped) gg.append("text").attr("class","pin").attr("x",x2+bw+26+lbl.node().getComputedTextLength()).attr("y",cy).text(r.n.mapped ? "◆ " + r.n.mapped : "◆");
      gg.append("text").attr("class","num").attr("x",W-8).attr("text-anchor","end").attr("y",cy).text(fmt(r.n.headcount));
    } else {
      const hasNew = r.offices.some(o => o.kind === "new");
      const first = r.offices.find(o => o.kind === "new") || r.offices[0];
      gg.attr("data-short", first.short).on("click keydown", act(() => select(first)))
        .on("mouseenter", () => hot(r.g.l.key)).on("mouseleave", unpreview);
      gg.append("rect").attr("class","offtick").attr("x",x2).attr("y",r.y).attr("width",bw).attr("height",16);
      gg.append("text").attr("class","lbl").attr("x",x2+bw+10).attr("y",r.y+13).style("fill", hasNew ? "var(--blue)" : null)
        .text(`${r.offices.length} office${r.offices.length>1?"s":""}${hasNew ? " · 1 new" : ""}`);
      gg.append("text").attr("class","num").attr("x",W-8).attr("text-anchor","end").attr("y",r.y+13).text("no own payroll");
    }
  });
}
// light up one deputy mayor's bands; with a short, the single agency band too
function hot(key, short){
  d3.selectAll("#wrny-flow .band")
    .classed("dim", function(){ return key && this.dataset.lead !== key; })
    .classed("hot", function(){ return key && this.dataset.lead === key && (!short || this.dataset.short === short || this.dataset.up); });
}
function markPinned(){
  const p = pinned || {};
  const shorts = new Set(p.lead ? [] : (p.nodes || []).map(n => n.short));
  const n = !p.lead && p.nodes && p.nodes[0];
  d3.selectAll("#wrny-flow .band")
    .classed("sel", function(){ return p.lead ? this.dataset.lead === p.lead : shorts.has(this.dataset.short); })
    .classed("path", function(){ return !p.lead && n && this.dataset.up && this.dataset.lead === n.parent && n.kind !== "outer"; });
  document.querySelectorAll("#wrny-flow .row").forEach(r => r.classList.toggle("sel", p.lead ? r.dataset.lead === p.lead : shorts.has(r.dataset.short)));
  R.querySelectorAll(".obtn").forEach(b => b.classList.toggle("sel", shorts.has(b.dataset.short)));
}

function outer(){
  const el = document.getElementById("wrny-outer");
  const groups = d3.group(D.nodes.filter(n => n.kind === "outer"), n => n.group);
  for (const [g, list] of groups){
    const div = document.createElement("div"); div.className = "ogroup";
    div.innerHTML = `<h4>${g}</h4>`;
    list.forEach(n => {
      const b = document.createElement("button"); b.className = "obtn"; b.dataset.short = n.short;
      b.innerHTML = `${n.short}<span>${n.headcount ? fmt(n.headcount) : n.parent ? "liaison" : ""}</span>`;
      b.onclick = () => select(n);
      b.onmouseenter = () => preview([n]); b.onmouseleave = unpreview;
      div.appendChild(b);
    });
    el.appendChild(div);
  }
}

/* ---------- map: one svg, zooms between all five boroughs and the blocks round City Hall ---------- */
const MW = 640, MH = 600;
let proj, gz, gl, K = {k:1, x:0, y:0}, zoomed = false, rHQ;
const scr = ll => { const [x,y] = proj(ll); return [x*K.k + K.x, y*K.k + K.y]; };
function map(){
  proj = d3.geoMercator().fitExtent([[8,8],[MW-8,MH-8]], D.boroughs);
  const path = d3.geoPath(proj);
  const svg = d3.select("#wrny-city").attr("viewBox", `0 0 ${MW} ${MH}`);
  svg.append("defs").append("clipPath").attr("id","wrny-clipm").append("rect").attr("width",MW).attr("height",MH);
  const root = svg.append("g").attr("clip-path","url(#wrny-clipm)");
  gz = root.append("g");
  gz.append("g").selectAll("path").data(D.boroughs.features).join("path").attr("class","boro").attr("d", path);
  gz.append("path").attr("class","ring").style("opacity",0).attr("d", path(d3.geoCircle().center(CH).radius(800/111320)()));
  gz.append("g").selectAll("circle").data(D.points).join("circle").attr("class","pt")
    .attr("r", 2.2).attr("cx", p => proj(p)[0]).attr("cy", p => proj(p)[1]);
  const hqs = D.nodes.filter(n => n.hq).sort((a,b) => (b.headcount||0) - (a.headcount||0));
  rHQ = d3.scaleSqrt().domain([0, 140000]).range([3, 26]);
  gz.append("g").selectAll("rect").data(hqs).join("rect").attr("class", n => "hq" + (n.kind === "outer" ? " outerhq" : ""))
    .each(function(n){ const [x,y] = proj([n.hq.lon,n.hq.lat]); this.dataset.x = x; this.dataset.y = y; })
    .on("click", (e,n) => select(n))
    .on("mouseenter", (e,n) => { if (n.kind !== "outer") hot(n.parent, n.short); labels([n]); })
    .on("mouseleave", unpreview);
  sizeHQ(gz.selectAll(".hq"));
  gl = root.append("g");
  d3.select(R).selectAll(".seg").on("click", function(){ setZoom(this.dataset.z === "1"); });
}
function sizeHQ(sel){
  sel.attr("width", n => 2*rHQ(n.headcount||0)/K.k).attr("height", n => 2*rHQ(n.headcount||0)/K.k)
     .attr("x", n => proj([n.hq.lon,n.hq.lat])[0] - rHQ(n.headcount||0)/K.k)
     .attr("y", n => proj([n.hq.lon,n.hq.lat])[1] - rHQ(n.headcount||0)/K.k);
}
function setZoom(z){
  zoomed = z;
  R.querySelectorAll(".seg").forEach(b => b.setAttribute("aria-pressed", (b.dataset.z === "1") === z));
  if (z){
    const [a, b] = [proj([CH[0]-.0115, CH[1]+.0080]), proj([CH[0]+.0095, CH[1]-.0080])];
    const k = Math.min(MW/(b[0]-a[0]), MH/(b[1]-a[1]));
    K = {k, x: MW/2 - k*(a[0]+b[0])/2, y: MH/2 - k*(a[1]+b[1])/2};
  } else K = {k:1, x:0, y:0};
  gl.selectAll("*").remove();
  const t = d3.transition().duration(matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 650);
  gz.transition(t).attr("transform", `translate(${K.x},${K.y}) scale(${K.k})`);
  gz.selectAll(".pt").transition(t).attr("r", function(){ return (this.classList.contains("on") ? 3.4 : 2.2)/K.k; });
  sizeHQ(gz.selectAll(".hq").transition(t));
  gz.select(".ring").style("opacity", z ? 1 : 0);
  t.on("end", () => labels());
}
// labels layer is drawn in screen space; font size is set so text renders at 16px whatever size the map is drawn
function labels(extra){
  gl.selectAll("*").remove();
  const box = document.getElementById("wrny-city").getBoundingClientRect();
  const u = box.width ? Math.max(MW/box.width, MH/box.height) : 1; // viewBox units per screen px
  const fs = 16*u, taken = [];
  const put = (x, y, txt, cls, anchor = "start") => {
    const w = txt.length*fs*.56, x0 = anchor === "end" ? x - w : x, r = [x0, y - fs, x0 + w, y + 4*u];
    if (taken.some(t => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1])) return false;
    if (r[0] < 0 || r[2] > MW || r[1] < 0 || r[3] > MH) return false;
    taken.push(r);
    gl.append("text").attr("class", cls).attr("x", x).attr("y", y).attr("text-anchor", anchor)
      .style("font-size", fs + "px").style("stroke-width", 4*u + "px").text(txt);
    return true;
  };
  const sel = (extra || (pinned && !pinned.lead ? pinned.nodes : [])).filter(n => n.hq);
  // selected agency first, so it always wins a label
  sel.slice(0, 1).forEach(n => {
    const [x, y] = scr([n.hq.lon, n.hq.lat]);
    put(x + 12*u, y - 10*u, n.short + " HQ", "hqlbl selbl") || put(x - 12*u, y - 10*u, n.short + " HQ", "hqlbl selbl", "end");
  });
  if (zoomed){
    const [cx, cy] = scr(CH);
    put(cx, cy + 22*u, "★ City Hall", "hqlbl mono", "middle");
    const near = D.nodes.filter(n => n.hq && haversine([n.hq.lon,n.hq.lat], CH) < 1500);
    const groups = [...d3.group(near, n => n.hq.addr)].map(([addr, list]) => ({addr, list, tot: d3.sum(list, n => n.headcount||0) + list.length*1000}))
      .sort((a, b) => b.tot - a.tot);
    groups.forEach(({addr, list}) => {
      const [x, y] = scr([list[0].hq.lon, list[0].hq.lat]);
      const txt = list.length > 1 ? `${addr} · ${list.length}` : list[0].short;
      put(x + 10*u, y + 5*u, txt, "hqlbl") || put(x - 10*u, y + 5*u, txt, "hqlbl", "end");
    });
  }
}
function paintMap(nodes, lead){
  const on = nodes ? acroSet(nodes) : () => false;
  const shorts = new Set((nodes||[]).map(n => n.short));
  gz.selectAll(".pt").interrupt().classed("on", p => on(p)).classed("off", p => nodes && !on(p)).attr("r", p => (on(p) ? 3.4 : 2.2)/K.k);
  gz.selectAll(".hq").classed("on", n => shorts.has(n.short));
  gz.selectAll(".pt.on").raise(); gz.selectAll(".hq.on").raise();
  // one-line read-out under the map, so the chart and the map say the same thing
  const pts = nodes ? D.points.filter(on).length : 0;
  let t = "";
  if (nodes && nodes.length === 1 && !lead){
    const n = nodes[0];
    t = `${n.short}: ${n.hq ? "HQ at " + n.hq.addr : "no single HQ address"} · ${pts ? fmt(pts) + " mapped project" + (pts > 1 ? "s" : "") : "no mapped projects"}`;
  } else if (nodes){
    t = `${lead ? leadOf[lead].short : "Selection"}: ${nodes.filter(n => n.hq).length} HQs · ${fmt(pts)} mapped projects`;
  }
  document.getElementById("wrny-mapnote").textContent = t;
}
function preview(nodes){ paintMap(nodes); labels(nodes); }
function unpreview(){ hot(null); if (pinned){ paintMap(pinned.nodes, pinned.lead); labels(); } }

/* ---------- selection, shared by chart and map ---------- */
function select(n, scroll = true){
  pinned = {nodes: [n]};
  markPinned(); hot(null); paintMap([n]); labels(); card(n);
  if (scroll && narrow()) R.querySelector(".panel").scrollIntoView({behavior: "smooth", block: "start"});
}
function selectLead(key){
  const nodes = D.nodes.filter(n => n.parent === key && n.rel === "supervises");
  pinned = {nodes, lead: key};
  markPinned(); hot(null); paintMap(nodes, key); labels();
  const pts = D.points.filter(acroSet(nodes));
  card({name: leadOf[key].name, short: leadOf[key].short, lead: true, kids: nodes,
        hc: d3.sum(nodes, n => n.headcount||0), pts: pts.length, usd: d3.sum(nodes, n => n.capital ? n.capital.usd : 0)});
  if (narrow()) R.querySelector(".panel").scrollIntoView({behavior: "smooth", block: "start"});
}
function card(n){
  const el = document.getElementById("wrny-card");
  if (n.lead){
    const big = n.kids.filter(k => k.headcount).sort((a,b) => b.headcount - a.headcount).slice(0, 4).map(k => k.short).join(", ");
    el.innerHTML = `<div class="crumb">Mayor › ${n.short}</div><h3>${n.name}</h3>
      <dl><dt>Oversees</dt><dd>${n.kids.length} agencies + offices</dd><dt>Biggest</dt><dd>${big || "offices only"}</dd><dt>People</dt><dd>${fmt(n.hc)}</dd>
      <dt>Builds</dt><dd>${n.usd ? usd(n.usd) + " planned" : "none in plan"}</dd></dl>
      <p class="src">Pink on the map = every project these agencies manage. Click one agency in the chart for its own card.</p>`;
    return;
  }
  const lead = n.parent ? leadOf[n.parent] : null;
  const chain = n.kind === "outer"
    ? (lead ? `Outside › liaises with ${lead.short}` : "Outside › answers to voters or the state")
    : `Mayor › ${lead ? lead.short : ""} › ${n.short}`;
  const tag = n.kind === "new" ? `<span class="chip blue">New 2026</span> ` : n.kind === "outer" ? `<span class="chip ghost">Not run by the mayor</span> ` : "";
  el.innerHTML = `<div class="crumb">${chain}</div>${tag}<h3 style="margin-top:8px">${n.name}</h3>
    ${n.mission ? `<p class="mission">${n.mission}</p>` : `<p class="mission" style="color:var(--ink-soft)">Mission line to come from the agency's own description.</p>`}
    <dl>
      <dt>People</dt><dd>${n.headcount ? fmt(n.headcount) + " full-time" : n.kind === "outer" ? "not on city payroll file" : "inside Mayor's Office payroll"}</dd>
      <dt>HQ</dt><dd>${n.hq ? n.hq.addr + ", " + n.hq.zip : "no single address"}</dd>
      <dt>Builds</dt><dd>${n.capital ? `${fmt(n.capital.projects)} projects · ${usd(n.capital.usd)} planned` : "no capital projects as manager"}</dd>
    </dl>
    <p class="src">Mission line is a draft. People = FY2025 payroll. Builds = FY2026 Adopted capital plan, as managing agency.</p>`;
}

})();
