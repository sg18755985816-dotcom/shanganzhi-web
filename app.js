"use strict";
/* 上岸志网页版 — 复刻 iOS 版（专项训练 / 套卷 / 架构师 / 错题本）
API 默认同源相对路径（部署时由 nginx 反代 /api 到后端 8080）。
本地测试可在设置里把服务器地址改成 http://124.70.89.149:8080
（注意：后端未返回 CORS 头，跨源直连会被浏览器拦截，需同源反代）。 */
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const esc = s => String(s?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const LETTERS = "ABCDEFGH";

/* ---------- 设置 ---------- */
const settings = {
get server() { return (localStorage.getItem("saz_server") || "").replace(/\/+$/,"");},
set server(v) { v? localStorage.setItem("saz_server", v.replace(/\/+$/,"")): localStorage.removeItem("saz_server");},
get theme() { return localStorage.getItem("saz_theme") || "system";},
set theme(v) { localStorage.setItem("saz_theme", v); applyTheme();},
get font() { return localStorage.getItem("saz_font") || "medium";},
set font(v) { localStorage.setItem("saz_font", v); applyFont();},
get autoNext() { return localStorage.getItem("saz_auto_next") === "1";},
set autoNext(v) { localStorage.setItem("saz_auto_next", v? "1": "0");},
get paperRecite() { return localStorage.getItem("saz_paper_recite") === "1";},
set paperRecite(v) { localStorage.setItem("saz_paper_recite", v? "1": "0");},
};
function applyTheme(){
const t = settings.theme;
const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
document.documentElement.dataset.theme = dark? "dark": "light";
}
function applyFont(){
const map = {small:[15,14], medium:[16.5,15.5], large:[18.5,17]};
const [b,a] = map[settings.font] || map.medium;
document.documentElement.style.setProperty("--font", b+"px");
document.documentElement.style.setProperty("--analysis", a+"px");
}
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", applyTheme);

/* ---------- API ---------- */
class ApiError extends Error { constructor(msg, status){ super(msg); this.status = status;}}
async function api(path, opts={}){
const url = settings.server + path;
let res;
try {
res = await fetch(url, {
method: opts.method || "GET",
credentials: "include",
headers: opts.body? {"Content-Type":"application/json; charset=utf-8"}: undefined,
body: opts.body? JSON.stringify(opts.body): undefined,
});
} catch(e) {
throw new ApiError("无法连接服务器：" + e.message + "（跨源直连时后端无 CORS 头，请同源部署或在设置中检查服务器地址）");
}
if (res.status === 401) { showLock(); throw new ApiError("服务器已开启访问口令，请先解锁", 401);}
const data = await res.json().catch(() => ({}));
if (!res.ok) throw new ApiError(data.error || ("请求失败 (HTTP " + res.status + ")"), res.status);
return data;
}
function qs(params){
const u = new URLSearchParams();
for (const [k,v] of Object.entries(params)) if (v!== undefined && v!== null && v!== "") u.set(k, v);
const s = u.toString(); return s? "?" + s: "";
}
function resolveImageURL(path){
const t = String(path || "").trim();
if (!t) return "";
if (/^https?:\/\//i.test(t)) return t;
const base = settings.server;
return base + (t.startsWith("/")? t: "/" + t);
}

/* ---------- 富文本渲染（对应 iOS ExplanationParser.parseRichBlocks） ---------- */
function renderRich(raw){
const text = String(raw?? "").trim();
if (!text) return "";
const looksHtml = /<(p|img|br|div|span|strong|b|sub|sup|ul|ol|li)\b/i.test(text);
if (!looksHtml) {
return text.split(/\n\s*\n/).map(para => {
const lines = para.split("\n").map(l => l.trim()).filter(Boolean);
if (!lines.length) return "";
if (lines.every(l => /^[-*•]\s/.test(l)))
return "<ul>" + lines.map(l => "<li>" + inlineMd(l.replace(/^[-*•]\s/,"")) + "</li>").join("") + "</ul>";
return "<p>" + lines.map(inlineMd).join("<br>") + "</p>";
}).join("");
}
const doc = new DOMParser().parseFromString(text, "text/html");
const allowed = new Set(["P","BR","DIV","SPAN","STRONG","B","SUB","SUP","UL","OL","LI","IMG","EM","I","U"]);
const walk = node => {
let out = "";
for (const child of node.childNodes) {
if (child.nodeType === 3) { out += esc(child.textContent); continue;}
if (child.nodeType!== 1) continue;
const tag = child.tagName;
if (tag === "IMG") {
const src = child.getAttribute("src") || "";
const isTex = (child.getAttribute("flag") || "") === "tex";
out += `<img class="${isTex? "tex": "zoomable"}" src="${esc(resolveImageURL(src))}" alt="" loading="lazy">`;
} else if (tag === "BR") out += "<br>";
else if (allowed.has(tag)) out += `<${tag.toLowerCase()}>${walk(child)}</${tag.toLowerCase()}>`;
else out += walk(child);
}
return out;
};
return walk(doc.body);
}
function inlineMd(s){
return esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}
function singleImageSrc(raw){
const t = String(raw?? "").trim();
const m = t.match(/^<img\b([^>]*)\/?>$/i) || t.match(/^<p>\s*<img\b([^>]*)\/?>\s*<\/p>$/i);
if (!m) return null;
const src = m[1].match(/src\s*=\s*["']([^"']+)["']/i);
return src? src[1]: null;
}

/* ---------- 解析结构化（对应 ExplanationParser.parse） ---------- */
function parseExplanation(analysis, shortcut, pitfalls){
const out = {fastest:"", model:"", official:"", steps:[], mother:"", features:"", pitfalls:[]};
const sc = String(shortcut || "").trim();
if (sc) {
const parts = sc.split("\u3010审题模型\u3011");
out.fastest = parts[0].replace(/⚡/g,"").trim();
if (parts.length > 1) out.model = parts.slice(1).join(" ").trim();
}
const pf = String(pitfalls || "").trim();
if (pf) out.pitfalls = pf.split("\n").map(l => l.trim().replace(/^[-*•·]\s*/,"")).filter(Boolean);
const text = String(analysis || "").trim();
if (!text) return out;
const structured = text.includes("\u3010分步推理\u3011") || text.includes("\u3010母题归纳\u3011") || text.includes("**最快解法**");
if (!structured) { out.official = text; return out;}
const stripQuote = s => s.split("\n").map(l => l.trim().replace(/^>\s?/,"")).filter(Boolean).join("\n");
const official = []; let section = "official";
for (const rawChunk of text.replace(/\r\n/g,"\n").split("\n\n")) {
const chunk = rawChunk.trim(); if (!chunk) continue;
if (chunk.startsWith("\u3010分步推理\u3011")) {
section = "steps";
const body = chunk.replace("\u3010分步推理\u3011","").trim();
for (const rawLine of body.split("\n")) {
const line = rawLine.trim(); if (!line) continue;
const m = line.match(/^\d+[.、．]\s*(?:第\s*\d+\s*步[：:]\s*)?(.*)$/);
if (m) out.steps.push(m[1]);
else if (out.steps.length) out.steps[out.steps.length-1] += "\n" + line;
else out.steps.push(line);
}
continue;
}
if (chunk.startsWith("**最快解法**")) {
if (!out.fastest) out.fastest = chunk.replace("**最快解法**","").replace(/^[：:⚡\s]+/,"").trim();
section = "official"; continue;
}
if (chunk.startsWith("\u3010母题归纳\u3011")) { section = "mother"; out.mother = stripQuote(chunk.replace("\u3010母题归纳\u3011","")); continue;}
if (chunk.startsWith("**同类特征**")) { section = "features"; out.features = chunk.replace("**同类特征**","").replace(/^[：:\s]+/,"").trim(); continue;}
if (section === "mother") out.mother = out.mother? out.mother + "\n" + stripQuote(chunk): stripQuote(chunk);
else if (section === "features") out.features = out.features? out.features + "\n" + chunk: chunk;
else official.push(chunk);
}
out.official = official.join("\n\n");
return out;
}
function analysisHTML(q){
const p = parseExplanation(q.analysis, q.shortcut, q.pitfalls);
const cards = [];
if (p.fastest) cards.push(`<div class="ana-card fast"><h4>⚡ 最快解法</h4><div class="rich">${renderRich(p.fastest)}</div></div>`);
if (p.model) cards.push(`<div class="ana-card model"><h4>🧭 审题模型</h4><div class="rich">${renderRich(p.model)}</div></div>`);
if (p.official) cards.push(`<div class="ana-card"><h4>📖 官方解析</h4><div class="rich">${renderRich(p.official)}</div></div>`);
if (p.steps.length) cards.push(`<div class="ana-card"><h4>🪜 分步推理（${p.steps.length} 步）</h4><ol>${p.steps.map(s=>`<li><div class="rich">${renderRich(s)}</div></li>`).join("")}</ol></div>`);
if (p.mother) cards.push(`<div class="ana-card mother"><h4>🌱 母题归纳</h4><div class="rich">${renderRich(p.mother)}</div></div>`);
if (p.features) cards.push(`<div class="ana-card"><h4>🔍 同类特征</h4><div class="rich">${renderRich(p.features)}</div></div>`);
if (p.pitfalls.length) cards.push(`<div class="ana-card pitfall"><h4>⚠️ 易错避坑点</h4><ul>${p.pitfalls.map(s=>`<li><div class="rich">${renderRich(s)}</div></li>`).join("")}</ul></div>`);
if (!cards.length) cards.push(`<div class="ana-card"><h4>📖 解析</h4><p class="muted">暂无解析</p></div>`);
return `<div class="analysis">${cards.join("")}</div>`;
}

/* ---------- 通用 UI ---------- */
let toastTimer = null;
function toast(msg){
const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden");
clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add("hidden"), 2400);
}
function loadingHTML(text="加载中…"){ return `<div class="empty"><div class="spinner" style="margin:0 auto 12px"></div>${esc(text)}</div>`;}
function errorHTML(err, retryId){
return `<div class="card error-box"><div style="font-size:36px">📡</div><p><strong>加载失败</strong></p><p class="muted small">${esc(err.message || err)}</p><button class="btn primary" id="${retryId}">重试</button></div>`;
}
function openModal(html){
$("#modal-root").innerHTML = `<div class="modal-back" id="modal-back"><div class="modal">${html}</div></div>`;
$("#modal-back").addEventListener("click", e => { if (e.target.id === "modal-back") closeModal();});
return $(".modal");
}
function closeModal(){ $("#modal-root").innerHTML = "";}
function fmtTime(sec){
sec = Math.max(0, Math.floor(sec));
return String(Math.floor(sec/60)).padStart(2,"0") + ":" + String(sec%60).padStart(2,"0");
}
function shortPaperName(raw){
let s = String(raw || "");
for (const d of ["公务员录用考试","公务员考试","录用公务员考试","面向社会招录公务员考试","《行测》试题","《行测》题","（网友回忆版）","网友回忆版","（）"])
s = s.split(d).join("");
return s.replace(/（/g," ").replace(/）/g,"").trim();
}
function questionSource(q){
if (q.paper) return shortPaperName(q.paper);
return q.source || "历年真题";
}
function isBookmarked(q){ return q.in_mistakes?? (q.mistake && q.mistake.wrong_count!= null);}
document.addEventListener("click", e => {
const img = e.target.closest?.("img.zoomable");
if (img) { $("#zoom-img").src = img.src; $("#zoom").classList.remove("hidden");}
});
$("#zoom-close").addEventListener("click", () => $("#zoom").classList.add("hidden"));
$("#zoom").addEventListener("click", e => { if (e.target.id === "zoom") e.target.classList.add("hidden");});

/* ---------- 题目渲染 ---------- */
function optionsHTML(q, selected, revealed, disabled){
  const srcs = q.options.length >= 2 ? q.options.map(singleImageSrc) : [];
  const allImg = srcs.length && srcs.every(Boolean);
  const item = (opt, idx) => {
    const letter = LETTERS[idx];
    let cls = "opt";
    if (revealed && letter === q.answer) cls += " correct";
    else if (revealed && letter === selected) cls += " wrong";
    else if (!revealed && letter === selected) cls += " selected";
    const mark = revealed && letter === q.answer ? '<span class="mark">✓</span>'
               : revealed && letter === selected ? '<span class="mark">✕</span>' : "";
    const body = allImg
      ? `<span class="grow"><img class="zoomable" src="${esc(resolveImageURL(srcs[idx]))}" alt="选项${letter}" style="max-width:100%;max-height:150px;background:#fff;border-radius:8px"></span>`
      : `<span class="grow rich">${renderRich(opt)}</span>`;
    return `<button class="${cls}" data-letter="${letter}" ${disabled ? "disabled" : ""}><span class="badge-letter">${letter}</span>${body}${mark}</button>`;
  };
  return `<div class="options ${allImg ? "grid" : ""}">${q.options.map(item).join("")}</div>`;
}
function questionBodyHTML(q, selected, revealed, disabled, materialOpen){
  const meta = [q.module, q.subtopic, questionSource(q), q.year ? q.year + "年" : "", q.region]
    .filter(Boolean).map(x => `<span class="pill">${esc(x)}</span>`).join("");
  const material = q.material ? `
    <div class="material">
      <button class="toggle" data-action="toggle-material">${materialOpen ? "收起材料 ▴" : "展开材料 ▾"}</button>
      ${materialOpen ? `<div class="rich" style="margin-top:8px">${renderRich(q.material)}</div>` : ""}
    </div>` : "";
  return `
    <div class="q-meta">${meta}${q.recommended_sec ? `<span class="pill primary">建议 ${q.recommended_sec}s</span>` : ""}</div>
    ${material}
    <div class="stem rich">${renderRich(q.stem)}</div>
    ${optionsHTML(q, selected, revealed, disabled)}
    ${revealed ? analysisHTML(q) : ""}`;
}

/* ---------- 刷题会话（专项/架构师共用，对应 DrillSessionView） ---------- */
const MODES = {
  instant:{label:"精练模式", sub:"选完立刻出解析，错题自动入本"},
  recite:{label:"背题模式", sub:"直接展示答案与全套解析，高效刷考点"},
  mock:{label:"限时模考", sub:"做完全组统一交卷，对照参考用时"},
};
let sessionTimer = null;
function stopSessionTimer(){ if (sessionTimer) { clearInterval(sessionTimer); sessionTimer = null; } }

function startSession(config, questions, onExit){
  const S = {
    config, questions, idx:0, answers:{}, times:{}, flagged:new Set(),
    bookmarked:new Set(questions.filter(isBookmarked).map(q => q.id)),
    submitted:false, recite:config.mode === "recite",
    qStart:Date.now(), totalStart:Date.now(), materialOpen:true,
  };
  const main = $("#main");
  $("#tabbar").classList.add("hidden");
  const revealedFor = q => S.recite || S.submitted || (config.mode === "instant" && S.answers[q.id]);
  function recordTime(){
    const q = S.questions[S.idx]; if (!q) return;
    S.times[q.id] = (S.times[q.id] || 0) + Math.round((Date.now() - S.qStart) / 1000);
    S.qStart = Date.now();
  }
  function render(){
    const q = S.questions[S.idx];
    const revealed = revealedFor(q);
    const sel = S.answers[q.id];
    const answered = Object.keys(S.answers).length;
    main.innerHTML = `
    <div class="session-top">
      <button class="icon-btn" id="s-exit" aria-label="返回">‹</button>
      <div class="title ellipsis">${esc(config.target.title)}<div class="small muted">${MODES[config.mode].label} · ${S.idx+1} / ${S.questions.length} · 已答 ${answered}</div></div>
      <span class="timer" id="s-timer">00:00</span>
      <button class="icon-btn" id="s-flag" aria-label="标记">${S.flagged.has(q.id) ? "🚩" : "⚑"}</button>
      <button class="icon-btn" id="s-bookmark" aria-label="收藏">${S.bookmarked.has(q.id) ? "🔖" : "🏷️"}</button>
    </div>
    <div class="progress" style="margin-bottom:12px"><i style="width:${(S.idx+1)/S.questions.length*100}%"></i></div>
    <div class="card" id="s-card">
      ${revealed && sel ? `<p class="verdict ${sel === q.answer ? "ok" : "bad"}">${sel === q.answer ? "✓ 回答正确" : "✕ 答错 · 已入错题本"}<span class="small muted">（你选了 ${sel}，正确答案 ${q.answer}）</span></p>` : ""}
      ${questionBodyHTML(q, sel, revealed, S.recite || S.submitted || (config.mode === "instant" && !!sel), S.materialOpen)}
      ${!revealed && config.mode !== "mock" ? `<button class="link-btn" id="s-reveal">不会，直接看解析</button>` : ""}
    </div>
    <div class="session-nav">
      <button class="btn" id="s-prev" ${S.idx === 0 ? "disabled" : ""}>上一题</button>
      <button class="btn" id="s-sheet">答题卡</button>
      ${S.idx < S.questions.length - 1
        ? `<button class="btn primary" id="s-next">下一题</button>`
        : `<button class="btn primary" id="s-finish">${S.submitted ? "查看报告" : "交卷结算"}</button>`}
    </div>
    ${S.idx === S.questions.length - 1 && !S.submitted ? "" : `<button class="btn block" id="s-finish2" style="background:var(--surface)">${S.submitted ? "查看报告" : "交卷并查看结算报告"}</button>`}`;
    window.scrollTo(0,0);
    const tick = () => {
      const el = $("#s-timer"); if (!el) return;
      const elapsed = Math.round((Date.now() - S.qStart) / 1000) + (S.times[q.id] || 0);
      el.textContent = fmtTime(elapsed);
      el.classList.toggle("over", !!q.recommended_sec && elapsed > q.recommended_sec);
    };
    stopSessionTimer(); tick(); sessionTimer = setInterval(tick, 1000);
    $("#s-exit").onclick = () => { recordTime(); stopSessionTimer(); $("#tabbar").classList.remove("hidden"); onExit(); };
    $("#s-flag").onclick = () => { S.flagged.has(q.id) ? S.flagged.delete(q.id) : S.flagged.add(q.id); render(); };
    $("#s-bookmark").onclick = async () => {
      try {
        if (S.bookmarked.has(q.id)) { await api(`/api/mistakes/${q.id}`, {method:"DELETE"}); S.bookmarked.delete(q.id); toast("已移出错题本"); }
        else { await api(`/api/mistakes/${q.id}`, {method:"POST", body:{note:"专项训练收藏"}}); S.bookmarked.add(q.id); toast("已收藏到错题本"); }
        render();
      } catch(e){ toast(e.message); }
    };
    $$("#s-card .opt").forEach(btn => btn.onclick = () => select(btn.dataset.letter));
    const tg = $("[data-action=toggle-material]"); if (tg) tg.onclick = () => { S.materialOpen = !S.materialOpen; render(); };
    const rv = $("#s-reveal"); if (rv) rv.onclick = () => { S.recite = true; render(); };
    const prev = $("#s-prev"); if (prev) prev.onclick = () => { recordTime(); S.idx--; S.materialOpen = true; render(); };
    const next = $("#s-next"); if (next) next.onclick = () => { recordTime(); S.idx++; S.materialOpen = true; render(); };
    $("#s-sheet").onclick = showSheet;
    const fin = $("#s-finish"), fin2 = $("#s-finish2");
    if (fin) fin.onclick = finish;
    if (fin2) fin2.onclick = finish;
  }
  async function select(letter){
    const q = S.questions[S.idx];
    if (S.recite || S.submitted) return;
    if (config.mode === "instant" && S.answers[q.id]) return;
    S.answers[q.id] = letter;
    if (navigator.vibrate) navigator.vibrate(letter === q.answer ? 15 : [30,40,30]);
    if (config.mode === "instant") {
      recordTime();
      try { await api("/api/practice/submit", {method:"POST", body:{question_id:q.id, selected:letter, time_spent_sec:S.times[q.id]||0, mode:"practice"}}); }
      catch(e){ toast("提交失败：" + e.message); }
      if (letter !== q.answer) S.bookmarked.add(q.id);
      render();
      if (letter === q.answer && settings.autoNext && S.idx < S.questions.length - 1)
        setTimeout(() => { S.idx++; S.materialOpen = true; render(); }, 900);
    } else render();
  }
  function showSheet(){
    const cells = S.questions.map((q,i) => {
      const sel = S.answers[q.id];
      let cls = sel ? "done" : "";
      if (S.submitted || (config.mode === "instant" && sel)) cls = sel === q.answer ? "ok" : (sel ? "bad" : "");
      return `<button class="${cls} ${i === S.idx ? "current" : ""}" data-i="${i}">${i+1}${S.flagged.has(q.id) ? '<span class="flag">🚩</span>' : ""}</button>`;
    }).join("");
    const m = openModal(`<div class="modal-head"><h2>答题卡</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
      <p class="muted small">点击题号跳转${S.submitted || config.mode === "instant" ? "回看解析" : ""}</p>
      <div class="sheet-grid">${cells}</div>`);
    $$(".sheet-grid button", m).forEach(b => b.onclick = () => { recordTime(); S.idx = +b.dataset.i; S.materialOpen = true; closeModal(); render(); });
  }
  async function finish(){
    recordTime();
    if (config.mode === "mock" && !S.submitted) {
      const batch = S.questions.filter(q => S.answers[q.id]).map(q => ({
        question_id:q.id, selected:S.answers[q.id], time_spent_sec:S.times[q.id]||0, mode:"mock"}));
      if (batch.length) {
        try { await api("/api/practice/submit", {method:"POST", body:{attempts:batch}}); }
        catch(e){ toast("交卷提交失败：" + e.message); }
      }
      S.questions.forEach(q => { if (S.answers[q.id] && S.answers[q.id] !== q.answer) S.bookmarked.add(q.id); });
    }
    S.submitted = true;
    showSummary();
  }
  function showSummary(){
    stopSessionTimer();
    const answeredQs = S.questions.filter(q => S.answers[q.id]);
    const correct = answeredQs.filter(q => S.answers[q.id] === q.answer).length;
    const acc = answeredQs.length ? Math.round(correct / answeredQs.length * 100) : 0;
    const totalSec = Object.values(S.times).reduce((a,b) => a+b, 0);
    const recSec = S.questions.reduce((a,q) => a + (q.recommended_sec || config.target.recommendedSec || 60), 0);
    const wrong = S.questions.filter(q => S.answers[q.id] && S.answers[q.id] !== q.answer);
    main.innerHTML = `
    <div class="stack">
      <div class="card summary"><h2>结算报告</h2><p class="muted">${esc(config.target.title)} · ${MODES[config.mode].label}</p>
        <div class="stat-grid">
          <div class="stat"><b>${acc}%</b><span>本组正确率</span></div>
          <div class="stat"><b>${correct}/${S.questions.length}</b><span>答对题数</span></div>
          <div class="stat"><b>${fmtTime(totalSec)}</b><span>总耗时</span></div>
          <div class="stat"><b>${fmtTime(recSec)}</b><span>参考用时</span></div>
        </div></div>
      ${wrong.length ? `<div class="card"><h3 style="margin-top:0">错题回顾（${wrong.length}）</h3>
        ${wrong.map(q => `<button class="leaf-row" data-review="${q.id}"><span class="grow ellipsis">${esc(q.stem.replace(/<[^>]+>/g,"").slice(0,60))}</span><span class="pill seal">你选 ${S.answers[q.id]} · 正确 ${q.answer}</span></button>`).join("")}</div>`
        : `<div class="card empty"><div class="big">🎉</div>本组没有错题，漂亮！</div>`}
      <button class="btn primary block" id="sum-again">再来一组（跳过已刷题）</button>
      <button class="btn block" id="sum-back">返回</button>
    </div>`;
    window.scrollTo(0,0);
    $$("[data-review]").forEach(b => b.onclick = () => {
      S.idx = S.questions.findIndex(q => q.id === +b.dataset.review); S.materialOpen = true; render();
    });
    $("#sum-back").onclick = () => { $("#tabbar").classList.remove("hidden"); onExit(); };
    $("#sum-again").onclick = async () => {
      const btn = $("#sum-again"); btn.disabled = true; btn.textContent = "正在抽取下一组…";
      try {
        const nextCfg = {...config, excludeIds:S.questions.map(q => q.id)};
        const res = await fetchDrill(nextCfg);
        if (!res.questions.length) { toast("该考点下已没有更多新题啦"); btn.disabled = false; btn.textContent = "再来一组（跳过已刷题）"; return; }
        startSession(nextCfg, res.questions, onExit);
      } catch(e){ toast(e.message); btn.disabled = false; btn.textContent = "再来一组（跳过已刷题）"; }
    };
  }
  render();
}
async function fetchDrill(config){
  const t = config.target;
  const params = {limit:config.limit, exam_track:t.examTrack || "xingce"};
  if (config.sourceType && config.sourceType !== "all") params.source_type = config.sourceType;
  if (t.module && t.module !== "全部") params.module = t.module;
  if (t.subtopicPrefix) params.subtopic_prefix = t.subtopicPrefix;
  if (t.subtopicTerms?.length) params.subtopic_terms = t.subtopicTerms.join(",");
  if (config.region && config.region !== "全部") params.region = config.region;
  if (config.year && config.year !== "全部") params.year = config.year;
  if (config.keyword?.trim()) params.keyword = config.keyword.trim();
  if (config.sourceFilter === "unattemptedFirst") params.unattempted = "1";
  if (config.sourceFilter === "onlyUnattempted") params.unattempted = "only";
  if (config.sourceFilter === "onlyWrong") params.only_wrong = "1";
  if (config.order === "sequential") { params.random = "0"; params.order = "sequential"; }
  if (config.order === "random") { params.random = "1"; params.order = "random"; }
  if (config.order === "newest") { params.random = "0"; params.order = "newest"; }
  if (config.excludeIds?.length) params.exclude_ids = config.excludeIds.slice(0,150).join(",");
  return api("/api/questions" + qs(params));
}

/* ---------- 组卷配置弹窗（对应 DrillConfigSheet） ---------- */
function openDrillConfig(target, regions, years, onExit){
  const cfg = {
    target, mode:"instant", limit:15,
    sourceFilter:target.initialSourceFilter || "unattemptedFirst",
    order:target.initialOrder || "random",
    sourceType:target.initialSourceType || "all",
    region:"全部", year:"全部", keyword:target.initialKeyword || "", excludeIds:[],
  };
  const isArch = target.examTrack === "ruankao_architect";
  const seg = (name, options, cols) => `<div class="seg ${cols}" data-seg="${name}">${
    options.map(([v,label,sub]) => `<button data-v="${v}" class="${cfg[name] === v ? "active" : ""}"><b>${label}</b>${sub ? `<small>${sub}</small>` : ""}</button>`).join("")}</div>`;
  const m = openModal(`
    <div class="modal-head"><div><h2>${esc(target.title)}</h2>
    <p class="muted small" style="margin:0">题库 ${target.availableCount} 题${target.wrongCount ? ` · 当前错题 ${target.wrongCount} 道` : ""} · 建议 ${target.recommendedSec || 60}s/题</p></div>
    <button class="icon-btn" onclick="closeModal()">✕</button></div>
    <h3>刷题模式</h3>
    ${seg("mode", Object.entries(MODES).map(([v,x]) => [v,x.label,x.sub]), "")}
    <h3>本组题量</h3>
    ${seg("limit", [5,10,15,20,30,50].map(n => [String(n), n + "题"]), "cols3 center")}
    <h3>抽题范围</h3>
    ${seg("sourceFilter", [["unattemptedFirst","未做优先"],["onlyUnattempted","仅刷未做"],["onlyWrong","只刷错题"],["all","全部混合"]], "cols2 center")}
    <h3>出题顺序</h3>
    ${seg("order", [["random","随机打乱"],["sequential","顺序刷题"],["newest","最新真题"]], "cols3 center")}
    ${isArch ? `<h3>题源范围</h3>${seg("sourceType", [["all","全部题源"],["real","历年真题"],["mock","2026模拟"]], "cols3 center")}` : ""}
    <h3>${isArch ? "按年份 / 关键词细筛" : "按考区 / 年份 / 关键词细筛"}</h3>
    <div class="field-row">
      ${isArch ? "" : `<div><label class="flabel">考区/省份</label><select id="cfg-region"><option>全部</option>${(regions||[]).map(r=>`<option value="${esc(r.region)}">${esc(r.region)} (${r.count})</option>`).join("")}</select></div>`}
      <div><label class="flabel">年份</label><select id="cfg-year"><option>全部</option>${(years||[]).map(y=>`<option value="${esc(y.year)}">${esc(y.year)} 年 (${y.count})</option>`).join("")}</select></div>
    </div>
    <div style="margin-top:10px"><label class="flabel">关键词</label><input id="cfg-keyword" placeholder="题干关键词（可选）" value="${esc(cfg.keyword)}"></div>
    <p id="cfg-error" class="error-text hidden"></p>
    <button class="btn primary block" id="cfg-start">开始刷题</button>`);
  $$("[data-seg]", m).forEach(group => {
    const name = group.dataset.seg;
    $$("button", group).forEach(b => b.onclick = () => {
      cfg[name] = name === "limit" ? +b.dataset.v : b.dataset.v;
      $$("button", group).forEach(x => x.classList.toggle("active", x === b));
    });
  });
  $("#cfg-start", m).onclick = async () => {
    const regionEl = $("#cfg-region", m);
    if (regionEl) cfg.region = regionEl.value;
    cfg.year = $("#cfg-year", m).value;
    cfg.keyword = $("#cfg-keyword", m).value;
    const btn = $("#cfg-start", m); btn.disabled = true; btn.textContent = "正在组题…";
    try {
      const res = await fetchDrill(cfg);
      if (!res.questions.length) throw new Error("当前筛选下没有题目，换个范围试试");
      closeModal();
      startSession(cfg, res.questions, onExit);
    } catch(e) {
      const err = $("#cfg-error", m); err.textContent = e.message; err.classList.remove("hidden");
      btn.disabled = false; btn.textContent = "开始刷题";
    }
  };
}

/* ---------- 专项训练首页 ---------- */
const state = {tab:"special", special:null, architect:null, papers:null, due:0};
function setTitle(t, sub){ $("#page-title").textContent = t; $("#page-subtitle").textContent = sub || "上岸志 · 网页版"; }
function updateDueBadge(){
  const b = $("#due-badge");
  b.textContent = state.due > 99 ? "99+" : state.due;
  b.classList.toggle("hidden", !state.due);
}
async function viewSpecial(){
  setTitle("专项训练");
  const main = $("#main");
  if (!state.special) main.innerHTML = loadingHTML("正在加载专项考点树…");
  try {
    state.special = await api("/api/special/tree");
    state.due = state.special.summary.due_mistakes; updateDueBadge();
  } catch(e) {
    main.innerHTML = errorHTML(e, "retry-special");
    $("#retry-special").onclick = viewSpecial; return;
  }
  const d = state.special, s = d.summary;
  const weakest = d.modules.filter(m => m.attempted > 0).sort((a,b) => (a.accuracy ?? 101) - (b.accuracy ?? 101))[0];
  main.innerHTML = `<div class="stack">
    <div class="card summary"><h2>行测专项训练</h2><p class="muted" style="margin:0">三级考点知识树 · 精细组卷</p>
      <div class="stat-grid">
        <div class="stat"><b>${s.today_done}</b><span>今日刷题</span></div>
        <div class="stat"><b>${s.total_attempted}/${s.total_questions}</b><span>累计已刷</span></div>
        <div class="stat"><b>${s.overall_accuracy ?? "--"}%</b><span>总正确率</span></div>
        <div class="stat"><b>${s.due_mistakes}</b><span>今日到期错题</span></div>
      </div></div>
    <div class="searchbar"><input id="special-search" placeholder="搜索考点，或输入关键词按题干刷题"></div>
    <div id="special-search-action"></div>
    <button class="card paper-row" id="special-all"><span class="module-icon">▦</span>
      <span class="grow"><strong>全模块混合专项</strong><br><span class="muted small">六大模块混合抽题 · 共 ${s.total_questions} 题</span></span><span>›</span></button>
    ${weakest ? `<button class="card paper-row" id="special-weak"><span class="module-icon">🎯</span>
      <span class="grow"><strong>${esc(weakest.short)} · 薄弱攻坚</strong><br><span class="muted small">正确率 ${weakest.accuracy ?? "--"}% · 已做 ${weakest.attempted}/${weakest.total}</span></span><span>›</span></button>` : ""}
    <div id="module-list" class="stack"></div>
  </div>`;
  const expandedModules = new Set(["言语理解与表达","判断推理","资料分析"]);
  const expandedCats = new Set();
  const targetFor = (title, module, prefix, terms, count, wrong, rec) =>
    ({title, module, subtopicPrefix:prefix, subtopicTerms:terms || [], availableCount:count, wrongCount:wrong, recommendedSec:rec, examTrack:"xingce"});
  function renderModules(keyword){
    const kw = keyword.trim();
    const list = $("#module-list");
    let any = false;
    list.innerHTML = d.modules.map(mod => {
      const cats = mod.categories.map(cat => ({
        cat, leaves: cat.children.filter(l => !kw || l.name.includes(kw) || cat.name.includes(kw) || mod.name.includes(kw))
      })).filter(x => !kw || x.leaves.length || x.cat.name.includes(kw) || mod.name.includes(kw));
      if (kw && !cats.length) return "";
      any = true;
      const open = kw ? true : expandedModules.has(mod.name);
      return `<div class="card">
        <button class="module-head" data-mod="${esc(mod.name)}">
          <span class="module-icon">${esc(mod.short.slice(0,2))}</span>
          <span class="grow"><strong>${esc(mod.name)}</strong>
            <span class="muted small" style="display:block">已做 ${mod.attempted}/${mod.total} 题 · 正确率 ${mod.accuracy ?? "--"}%${mod.avg_sec ? ` · 均速 ${mod.avg_sec}s` : ""}${mod.wrong_active ? ` · 错 ${mod.wrong_active}` : ""}</span>
            <span class="progress"><i style="width:${mod.total ? mod.attempted/mod.total*100 : 0}%"></i></span></span>
          <span>${open ? "▾" : "›"}</span></button>
        ${open ? cats.map(({cat, leaves}) => {
          const catOpen = kw ? true : expandedCats.has(cat.id);
          return `<button class="cat-row" data-cat="${esc(cat.id)}">
              <span class="grow"><strong>${esc(cat.name)}</strong>
              <span class="muted small" style="display:block">已做 ${cat.attempted}/${cat.total} 题 · 正确率 ${cat.accuracy ?? "--"}% · ${cat.children.length} 个细分考点</span></span>
              <span class="pill primary" data-cat-drill="${esc(cat.id)}">刷本类</span><span>${catOpen ? "▾" : "›"}</span></button>
            ${catOpen ? leaves.map(leaf => `<button class="leaf-row" data-leaf="${esc(leaf.id)}">
              <span class="grow">${esc(leaf.name)}<span class="muted small" style="display:block">已做 ${leaf.attempted}/${leaf.total} · 正确率 ${leaf.accuracy ?? "--"}%${leaf.wrong_active ? ` · 错 ${leaf.wrong_active}` : ""}</span></span><span>›</span></button>`).join("") : ""}`;
        }).join("") : ""}
      </div>`;
    }).join("") || `<div class="card empty"><div class="big">🔍</div>未找到匹配考点</div>`;
    $$("[data-mod]", list).forEach(b => b.onclick = () => {
      expandedModules.has(b.dataset.mod) ? expandedModules.delete(b.dataset.mod) : expandedModules.add(b.dataset.mod);
      renderModules(kw);
    });
    $$("[data-cat]", list).forEach(b => b.onclick = e => {
      if (e.target.dataset.catDrill) return;
      expandedCats.has(b.dataset.cat) ? expandedCats.delete(b.dataset.cat) : expandedCats.add(b.dataset.cat);
      renderModules(kw);
    });
    $$("[data-cat-drill]", list).forEach(el => el.onclick = e => {
      e.stopPropagation();
      for (const mod of d.modules) for (const cat of mod.categories)
        if (cat.id === el.dataset.catDrill)
          openDrillConfig(targetFor(`${mod.short} · ${cat.name}`, mod.name, cat.subtopic_prefix, cat.subtopic_terms, cat.total, cat.wrong_active, mod.recommended_sec), d.regions, d.years, viewSpecial);
    });
    $$("[data-leaf]", list).forEach(b => b.onclick = () => {
      for (const mod of d.modules) for (const cat of mod.categories) for (const leaf of cat.children)
        if (leaf.id === b.dataset.leaf)
          openDrillConfig(targetFor(`${cat.name} · ${leaf.name}`, mod.name, leaf.subtopic_prefix, leaf.subtopic_terms, leaf.total, leaf.wrong_active, mod.recommended_sec), d.regions, d.years, viewSpecial);
    });
  }
  renderModules("");
  $("#special-all").onclick = () =>
    openDrillConfig(targetFor("全模块混合专项", null, null, [], s.total_questions, s.active_mistakes, 60), d.regions, d.years, viewSpecial);
  const weakBtn = $("#special-weak");
  if (weakBtn) weakBtn.onclick = () =>
    openDrillConfig(targetFor(`${weakest.short} · 薄弱攻坚`, weakest.name, null, [], weakest.total, weakest.wrong_active, weakest.recommended_sec), d.regions, d.years, viewSpecial);
  $("#special-search").addEventListener("input", e => {
    const kw = e.target.value;
    renderModules(kw);
    $("#special-search-action").innerHTML = kw.trim()
      ? `<button class="card paper-row" id="kw-drill"><span class="module-icon">⌕</span><span class="grow"><strong>按关键词刷「${esc(kw.trim())}」</strong><br><span class="muted small">在全部题干中搜索</span></span><span>›</span></button>` : "";
    const kd = $("#kw-drill");
    if (kd) kd.onclick = () => {
      const t = targetFor(`关键词：${kw.trim()}`, null, null, [], s.total_questions, 0, 60);
      t.initialKeyword = kw.trim();
      openDrillConfig(t, d.regions, d.years, viewSpecial);
    };
  });
}

/* ---------- 架构师 ---------- */
async function viewArchitect(){
  setTitle("系统架构师", "软考高级 · 系统架构设计师");
  const main = $("#main");
  if (!state.architect) main.innerHTML = loadingHTML("正在加载架构师题库…");
  try { state.architect = await api("/api/architect/chapters"); }
  catch(e){ main.innerHTML = errorHTML(e, "retry-arch"); $("#retry-arch").onclick = viewArchitect; return; }
  const d = state.architect, s = d.summary;
  let sourceType = "all";
  main.innerHTML = `<div class="stack">
    <div class="card summary"><h2>系统架构设计师</h2><p class="muted" style="margin:0">13 章考点 · 真题与模拟</p>
      <div class="stat-grid">
        <div class="stat"><b>${s.today_done}</b><span>今日刷题</span></div>
        <div class="stat"><b>${s.total_attempted}/${s.total_questions}</b><span>累计已刷</span></div>
        <div class="stat"><b>${s.overall_accuracy ?? "--"}%</b><span>总正确率</span></div>
        <div class="stat"><b>${s.due_mistakes}</b><span>今日到期错题</span></div>
      </div></div>
    <div class="chip-row" id="arch-source">
      <button class="chip active" data-v="all">全部 ${s.total_questions}</button>
      <button class="chip" data-v="real">历年真题 ${s.real_count}</button>
      <button class="chip" data-v="mock">2026模拟 ${s.mock_count}</button>
    </div>
    <div class="searchbar"><input id="arch-search" placeholder="搜索章节或考点"></div>
    <div id="arch-search-action"></div>
    <button class="card paper-row" id="arch-all"><span class="module-icon">⬢</span>
      <span class="grow"><strong>全章节随机刷</strong><br><span class="muted small">13 章混合抽题</span></span><span>›</span></button>
    ${s.active_mistakes ? `<button class="card paper-row" id="arch-wrong"><span class="module-icon">↺</span>
      <span class="grow"><strong>系统架构师 · 错题攻坚</strong><br><span class="muted small">当前错题 ${s.active_mistakes} 道</span></span><span>›</span></button>` : ""}
    <div id="chapter-list" class="stack"></div>
  </div>`;
  const expanded = new Set();
  const countFor = ch => sourceType === "real" ? ch.real_count : sourceType === "mock" ? ch.mock_count : ch.total;
  const mkTarget = (title, module, prefix, terms, count, wrong, rec) => {
    const t = {title, module, subtopicPrefix:prefix, subtopicTerms:terms || [], availableCount:count,
      wrongCount:wrong, recommendedSec:rec, examTrack:"ruankao_architect", initialSourceType:sourceType};
    return t;
  };
  function renderChapters(keyword){
    const kw = keyword.trim();
    const list = $("#chapter-list");
    list.innerHTML = d.chapters.map(ch => {
      const subs = ch.subtopics.filter(x => !kw || x.name.includes(kw) || ch.name.includes(kw) || ch.full_name.includes(kw));
      if (kw && !subs.length) return "";
      const open = kw ? true : expanded.has(ch.id);
      return `<div class="card">
        <button class="module-head" data-ch="${esc(ch.id)}">
          <span class="module-icon">${esc(ch.code || String(ch.order).padStart(2,"0"))}</span>
          <span class="grow"><strong>${esc(ch.full_name)}</strong>
          <span class="muted small" style="display:block">${esc(ch.subtitle || "")} · 已做 ${ch.attempted}/${countFor(ch)} 题 · 正确率 ${ch.accuracy ?? "--"}%${ch.wrong_active ? ` · 错 ${ch.wrong_active}` : ""}</span>
          <span class="progress"><i style="width:${countFor(ch) ? ch.attempted/countFor(ch)*100 : 0}%"></i></span></span>
          <span>${open ? "▾" : "›"}</span></button>
        ${open ? `<button class="cat-row" data-ch-drill="${esc(ch.id)}"><span class="grow"><strong>刷本章</strong>
            <span class="muted small" style="display:block">${ch.subtopics.length} 个细分考点 · 共 ${countFor(ch)} 题</span></span><span>›</span></button>` +
          subs.map(sub => `<button class="leaf-row" data-sub="${esc(sub.id)}">
            <span class="grow">${esc(sub.name)}<span class="muted small" style="display:block">已做 ${sub.attempted}/${sub.total} · 正确率 ${sub.accuracy ?? "--"}%${sub.wrong_active ? ` · 错 ${sub.wrong_active}` : ""}</span></span><span>›</span></button>`).join("") : ""}
      </div>`;
    }).join("") || `<div class="card empty"><div class="big">🔍</div>未匹配到章节名称</div>`;
    $$("[data-ch]", list).forEach(b => b.onclick = () => {
      expanded.has(b.dataset.ch) ? expanded.delete(b.dataset.ch) : expanded.add(b.dataset.ch);
      renderChapters(kw);
    });
    $$("[data-ch-drill]", list).forEach(b => b.onclick = () => {
      const ch = d.chapters.find(c => c.id === b.dataset.chDrill);
      openDrillConfig(mkTarget(ch.full_name, ch.full_name, null, [], countFor(ch), ch.wrong_active, ch.recommended_sec), null, d.years, viewArchitect);
    });
    $$("[data-sub]", list).forEach(b => b.onclick = () => {
      for (const ch of d.chapters) for (const sub of ch.subtopics)
        if (sub.id === b.dataset.sub)
          openDrillConfig(mkTarget(`${ch.code} · ${sub.name}`, ch.full_name, sub.name, [], sub.total, sub.wrong_active, ch.recommended_sec), null, d.years, viewArchitect);
    });
  }
  renderChapters("");
  $$("#arch-source .chip").forEach(c => c.onclick = () => {
    sourceType = c.dataset.v;
    $$("#arch-source .chip").forEach(x => x.classList.toggle("active", x === c));
    renderChapters($("#arch-search").value);
  });
  $("#arch-all").onclick = () =>
    openDrillConfig(mkTarget("系统架构师 · 全章节综合", null, null, [], s.total_questions, s.active_mistakes, 60), null, d.years, viewArchitect);
  const aw = $("#arch-wrong");
  if (aw) aw.onclick = () => {
    const t = mkTarget("系统架构师 · 错题攻坚", null, null, [], s.active_mistakes, s.active_mistakes, 60);
    t.initialSourceFilter = "onlyWrong";
    openDrillConfig(t, null, d.years, viewArchitect);
  };
  $("#arch-search").addEventListener("input", e => {
    const kw = e.target.value;
    renderChapters(kw);
    $("#arch-search-action").innerHTML = kw.trim()
      ? `<button class="card paper-row" id="arch-kw"><span class="module-icon">⌕</span><span class="grow"><strong>按关键词刷「${esc(kw.trim())}」</strong></span><span>›</span></button>` : "";
    const kd = $("#arch-kw");
    if (kd) kd.onclick = () => {
      const t = mkTarget(`架构师关键词：${kw.trim()}`, null, null, [], s.total_questions, 0, 60);
      t.initialKeyword = kw.trim();
      openDrillConfig(t, null, d.years, viewArchitect);
    };
  });
}

/* ---------- 套卷列表 ---------- */
async function viewPapers(){
  setTitle("历年套卷");
  const main = $("#main");
  if (!state.papers) main.innerHTML = loadingHTML("正在加载历年套卷…");
  try { state.papers = (await api("/api/papers")).papers; }
  catch(e){ main.innerHTML = errorHTML(e, "retry-papers"); $("#retry-papers").onclick = viewPapers; return; }
  const papers = state.papers;
  const years = [...new Set(papers.map(p => p.year).filter(y => /^\d{4}$/.test(y)))].sort().reverse();
  const recent = papers.filter(p => p.last_at).sort((a,b) => b.last_at.localeCompare(a.last_at))[0];
  main.innerHTML = `<div class="stack">
    ${recent ? `<button class="card summary paper-row" id="paper-continue" style="text-align:left">
      <span class="grow"><strong>继续上次</strong><br><span style="opacity:.85">${esc(shortPaperName(recent.name))} · 已做 ${recent.touched}/${recent.total}</span></span><span>›</span></button>` : ""}
    <div class="searchbar"><input id="paper-search" placeholder="搜索试卷（年份 / 地区 / 名称）"></div>
    <div class="chip-row" id="paper-years">
      <button class="chip active" data-y="全部">全部年份</button>
      ${years.map(y => `<button class="chip" data-y="${y}">${y}</button>`).join("")}
      <button class="chip" id="paper-complete">只看完整卷</button>
    </div>
    <p class="muted small" id="paper-count" style="margin:0"></p>
    <div id="paper-list" class="stack"></div>
  </div>`;
  let year = "全部", onlyComplete = false, kw = "";
  function render(){
    const filtered = papers.filter(p =>
      (year === "全部" || p.year === year) &&
      (!onlyComplete || p.complete) &&
      (!kw || p.name.includes(kw) || p.region.includes(kw) || p.year.includes(kw)));
    $("#paper-count").textContent = `共 ${filtered.length} 套真题卷`;
    $("#paper-list").innerHTML = filtered.slice(0, 200).map(p => {
      const acc = p.answered ? Math.round(p.correct / p.answered * 100) : null;
      return `<div class="card"><button class="paper-row" data-paper="${esc(p.name)}">
        <span class="module-icon">▤</span>
        <span class="grow"><strong>${esc(shortPaperName(p.name))}</strong>
        <span class="muted small" style="display:block">${p.total} 题${p.complete ? " · 完整卷" : ""}${p.touched ? ` · 已做 ${p.touched}/${p.total}` : ""}${acc !== null ? ` · 正确率 ${acc}%` : ""}</span>
        ${p.touched ? `<span class="progress"><i style="width:${p.touched/p.total*100}%"></i></span>` : ""}</span>
        <span>›</span></button></div>`;
    }).join("") || `<div class="card empty">没有匹配的试卷</div>`;
    $$("[data-paper]").forEach(b => b.onclick = () => viewPaperSession(b.dataset.paper));
  }
  render();
  $$("#paper-years .chip[data-y]").forEach(c => c.onclick = () => {
    year = c.dataset.y;
    $$("#paper-years .chip[data-y]").forEach(x => x.classList.toggle("active", x === c));
    render();
  });
  $("#paper-complete").onclick = e => { onlyComplete = !onlyComplete; e.target.classList.toggle("active", onlyComplete); render(); };
  $("#paper-search").addEventListener("input", e => { kw = e.target.value.trim(); render(); });
  const cont = $("#paper-continue");
  if (cont) cont.onclick = () => viewPaperSession(recent.name);
}

/* ---------- 套卷会话 ---------- */
async function viewPaperSession(name){
  const main = $("#main");
  $("#tabbar").classList.add("hidden");
  main.innerHTML = loadingHTML("正在打开套卷…");
  let detail;
  try { detail = await api("/api/papers/detail" + qs({name})); }
  catch(e){
    main.innerHTML = errorHTML(e, "retry-paper");
    $("#retry-paper").onclick = () => viewPaperSession(name);
    return;
  }
  const questions = detail.questions;
  const progress = {};
  for (const [k,v] of Object.entries(detail.progress || {})) progress[+k] = v;
  const bookmarked = new Set(questions.filter(isBookmarked).map(q => q.id));
  let idx = Math.max(0, questions.findIndex(q => !progress[q.id]));
  if (idx < 0) idx = 0;
  let recite = settings.paperRecite;
  let materialOpen = true, qStart = Date.now();
  const modules = [...new Set(questions.map(q => q.module).filter(Boolean))];
  function render(){
    const q = questions[idx];
    const prog = progress[q.id];
    const sel = prog?.selected;
    const revealed = recite || !!prog;
    const touched = Object.keys(progress).length;
    const answered = Object.values(progress).filter(p => p.selected).length;
    const correct = Object.values(progress).filter(p => p.is_correct).length;
    main.innerHTML = `
    <div class="session-top">
      <button class="icon-btn" id="p-exit" aria-label="返回">‹</button>
      <div class="title ellipsis">${esc(shortPaperName(name))}
        <div class="small muted">第 ${idx+1} / ${questions.length} 题 · 已做 ${touched}/${questions.length}${answered ? ` · 正确率 ${Math.round(correct/answered*100)}%` : ""}</div></div>
      <button class="chip ${recite ? "active" : ""}" id="p-recite">${recite ? "背题中" : "背题"}</button>
      <button class="icon-btn" id="p-bookmark" aria-label="收藏">${bookmarked.has(q.id) ? "🔖" : "🏷️"}</button>
    </div>
    <div class="chip-row" style="margin-bottom:10px">${modules.map(m =>
      `<button class="chip" data-module-jump="${esc(m)}">${esc(m)}</button>`).join("")}</div>
    <div class="progress" style="margin-bottom:12px"><i style="width:${touched/questions.length*100}%"></i></div>
    <div class="card" id="p-card">
      ${revealed && sel ? `<p class="verdict ${sel === q.answer ? "ok" : "bad"}">${sel === q.answer ? "✓ 回答正确" : "✕ 答错 · 已入错题本"}<span class="small muted">（你选了 ${sel}，正确答案 ${q.answer}）</span></p>` : ""}
      ${questionBodyHTML(q, sel, revealed, !!prog || recite, materialOpen)}
      ${!revealed ? `<button class="link-btn" id="p-reveal">直接看解析</button>` : ""}
    </div>
    <div class="session-nav">
      <button class="btn" id="p-prev" ${idx === 0 ? "disabled" : ""}>上一题</button>
      <button class="btn" id="p-sheet">整卷答题卡</button>
      <button class="btn primary" id="p-next" ${idx >= questions.length-1 ? "disabled" : ""}>下一题</button>
    </div>
    <button class="btn danger block" id="p-reset">清空本卷重做</button>`;
    window.scrollTo(0,0);
    qStart = Date.now();
    $("#p-exit").onclick = () => { $("#tabbar").classList.remove("hidden"); state.papers = null; viewPapers(); };
    $("#p-recite").onclick = () => { recite = !recite; settings.paperRecite = recite; render(); };
    $$("[data-module-jump]").forEach(b => b.onclick = () => {
      const i = questions.findIndex(x => x.module === b.dataset.moduleJump);
      if (i >= 0) { idx = i; materialOpen = true; render(); }
    });
    $("#p-bookmark").onclick = async () => {
      try {
        if (bookmarked.has(q.id)) { await api(`/api/mistakes/${q.id}`, {method:"DELETE"}); bookmarked.delete(q.id); toast("已移出错题本"); }
        else { await api(`/api/mistakes/${q.id}`, {method:"POST", body:{note:"套卷刷题收藏"}}); bookmarked.add(q.id); toast("已收藏到错题本"); }
        render();
      } catch(e){ toast(e.message); }
    };
    $$("#p-card .opt").forEach(btn => btn.onclick = async () => {
      if (progress[q.id] || recite) return;
      const letter = btn.dataset.letter;
      const sec = Math.round((Date.now() - qStart) / 1000);
      progress[q.id] = {selected:letter, is_correct:letter === q.answer, revealed:true};
      if (letter !== q.answer) bookmarked.add(q.id);
      render();
      try { await api("/api/practice/submit", {method:"POST", body:{question_id:q.id, selected:letter, time_spent_sec:sec, mode:"practice", paper:name}}); }
      catch(e){ toast("提交失败：" + e.message); }
    });
    const tg = $("[data-action=toggle-material]"); if (tg) tg.onclick = () => { materialOpen = !materialOpen; render(); };
    const rv = $("#p-reveal");
    if (rv) rv.onclick = async () => {
      progress[q.id] = {selected:"", is_correct:false, revealed:true};
      render();
      try { await api("/api/papers/progress", {method:"POST", body:{paper:name, question_id:q.id}}); }
      catch(e){ toast(e.message); }
    };
    const prev = $("#p-prev"); if (prev) prev.onclick = () => { idx--; materialOpen = true; render(); };
    const next = $("#p-next"); if (next) next.onclick = () => { idx++; materialOpen = true; render(); };
    $("#p-sheet").onclick = () => {
      const cells = questions.map((qq,i) => {
        const p = progress[qq.id];
        const cls = p?.selected ? (p.is_correct ? "ok" : "bad") : (p ? "done" : "");
        return `<button class="${cls} ${i === idx ? "current" : ""}" data-i="${i}">${i+1}</button>`;
      }).join("");
      const m = openModal(`<div class="modal-head"><h2>整卷答题卡</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
        <p class="muted small">点击题号回看解析 · 已做 ${touched}/${questions.length}</p>
        <div class="sheet-grid">${cells}</div>`);
      $$(".sheet-grid button", m).forEach(b => b.onclick = () => { idx = +b.dataset.i; materialOpen = true; closeModal(); render(); });
    };
    $("#p-reset").onclick = async () => {
      if (!confirm("清空本卷进度？已记录的作答进度将被清除。")) return;
      try {
        await api("/api/papers/progress" + qs({name}), {method:"DELETE"});
        for (const k of Object.keys(progress)) delete progress[k];
        idx = 0; toast("已清空本卷进度"); render();
      } catch(e){ toast(e.message); }
    };
  }
  render();
}

/* ---------- 错题本 ---------- */
const XINGCE_MODULES = ["全部","言语理解与表达","判断推理","资料分析","数量关系","政治理论","常识判断"];
const ARCH_MODULES = ["全部","第01章 计算机系统基础","第02章 计算机网络","第03章 数据库系统","第04章 软件工程与建模","第05章 系统架构设计核心","第06章 架构评估与演进","第07章 信息安全与保密","第08章 信息化与企业架构","第09章 项目管理与运筹数学","第10章 嵌入式与实时系统","第11章 新兴技术与云原生","第12章 知识产权与标准法规","第13章 专业英语"];
const ERROR_REASONS = ["审题不清","公式遗忘","概念混淆","粗心算错","时间不够","逻辑误判"];
const STAGE_LABELS = ["第1轮 (+1天)","第2轮 (+2天)","第3轮 (+4天)","第4轮 (+7天)","第5轮 (+15天)","第6轮 (+30天)","已彻底掌握"];
async function viewMistakes(){
  setTitle("错题本", "艾宾浩斯遗忘曲线复习");
  const main = $("#main");
  let track = "xingce", filter = "due", module = "全部";
  let redoSel = {}, redoRevealed = new Set();
  main.innerHTML = `<div class="stack">
    <div class="seg cols2 center" id="m-track">
      <button data-v="xingce" class="active"><b>行测错题</b></button>
      <button data-v="ruankao_architect"><b>架构师错题</b></button>
    </div>
    <div class="chip-row" id="m-filter"></div>
    <div class="chip-row" id="m-modules"></div>
    <div id="m-list" class="stack">${loadingHTML("正在加载错题本…")}</div>
  </div>`;
  const filters = [["due","今日到期"],["active","复习中"],["mastered","已掌握"],["all","全部"]];
  function renderChips(summary){
    const counts = summary ? {due:summary.due, active:summary.active, mastered:summary.mastered, all:summary.active + summary.mastered} : {};
    $("#m-filter").innerHTML = filters.map(([v,label]) =>
      `<button class="chip ${filter === v ? "active" : ""}" data-f="${v}">${label}${counts[v] !== undefined ? ` (${counts[v]})` : ""}</button>`).join("");
    $$("#m-filter .chip").forEach(c => c.onclick = () => { filter = c.dataset.f; load(); });
    const mods = track === "xingce" ? XINGCE_MODULES : ARCH_MODULES;
    $("#m-modules").innerHTML = mods.map(m =>
      `<button class="chip ${module === m ? "active" : ""}" data-m="${esc(m)}">${esc(m)}</button>`).join("");
    $$("#m-modules .chip").forEach(c => c.onclick = () => { module = c.dataset.m; load(); });
  }
  async function load(){
    renderChips(null);
    $("#m-list").innerHTML = loadingHTML("正在加载错题本…");
    let res;
    try {
      const params = {filter, exam_track:track};
      if (module !== "全部") params.module = module;
      res = await api("/api/mistakes" + qs(params));
    } catch(e){
      $("#m-list").innerHTML = errorHTML(e, "retry-mistakes");
      $("#retry-mistakes").onclick = load; return;
    }
    renderChips(res.summary);
    if (track === "xingce") { state.due = res.summary.due; updateDueBadge(); }
    const list = $("#m-list");
    if (!res.mistakes.length) {
      list.innerHTML = `<div class="card empty"><div class="big">🏅</div>
        <p><strong>${filter === "due" ? "今日到期错题已清零" : "当前筛选暂无错题"}</strong></p>
        <p class="small">在专项训练、套卷或架构师中答错或收藏的题目，会自动按艾宾浩斯曲线同步到这里。</p></div>`;
      return;
    }
    list.innerHTML = res.mistakes.map(q => mistakeCard(q)).join("");
    bindCards(res.mistakes);
  }
  function mistakeCard(q){
    const m = q.mistake || {};
    const stageIdx = Math.min(Math.max(0, m.stage || 0), STAGE_LABELS.length - 1);
    const revealed = redoRevealed.has(q.id);
    const sel = redoSel[q.id];
    return `<div class="card" data-card="${q.id}">
      <div class="q-meta">
        <span class="pill ${m.mastered ? "jade" : "amber"}">${m.mastered ? "已彻底掌握" : STAGE_LABELS[stageIdx]}</span>
        <span class="pill seal">错 ${m.wrong_count ?? 1} 次</span>
        ${m.next_review_date ? `<span class="pill">下次复习 ${esc(m.next_review_date)}</span>` : ""}
        ${m.error_reason ? `<span class="pill primary">错因：${esc(m.error_reason)}</span>` : ""}
        <span style="flex:1"></span>
        <button class="icon-btn" data-del="${q.id}" aria-label="移除">🗑️</button>
      </div>
      ${revealed
        ? questionBodyHTML(q, sel, true, true, true)
        : `<div class="q-meta">${[q.module, q.subtopic].filter(Boolean).map(x=>`<span class="pill">${esc(x)}</span>`).join("")}</div>
           ${q.material ? `<div class="material"><div class="rich">${renderRich(q.material)}</div></div>` : ""}
           <div class="stem rich">${renderRich(q.stem)}</div>
           ${optionsHTML(q, sel, false, false)}
           <button class="link-btn" data-reveal="${q.id}">不会，直接看解析</button>`}
      ${m.note ? `<p class="small" style="background:var(--surface2);border-radius:10px;padding:10px 12px">📝 复盘笔记：${esc(m.note)}</p>` : ""}
      <div class="review-btns">
        <button class="r-remember" data-review="remember" data-id="${q.id}">已记住 · 下一轮</button>
        <button class="r-fuzzy" data-review="fuzzy" data-id="${q.id}">有点模糊</button>
        <button class="r-forgot" data-review="forgot" data-id="${q.id}">仍不会 · 重置</button>
        <button class="r-mastered" data-review="mastered" data-id="${q.id}">彻底斩题</button>
      </div>
      <button class="btn block" data-note="${q.id}" style="margin-top:10px">✏️ 错因标签与复盘笔记</button>
    </div>`;
  }
  function bindCards(mistakes){
    const byId = Object.fromEntries(mistakes.map(q => [q.id, q]));
    $$("#m-list [data-card]").forEach(card => {
      const q = byId[+card.dataset.card];
      $$(".opt", card).forEach(btn => btn.onclick = () => {
        if (redoRevealed.has(q.id)) return;
        redoSel[q.id] = btn.dataset.letter;
        redoRevealed.add(q.id);
        loadKeepScroll(mistakes);
      });
    });
    $$("#m-list [data-reveal]").forEach(b => b.onclick = () => { redoRevealed.add(+b.dataset.reveal); loadKeepScroll(mistakes); });
    $$("#m-list [data-del]").forEach(b => b.onclick = async () => {
      if (!confirm("把这道题移出错题本？")) return;
      try { await api(`/api/mistakes/${b.dataset.del}`, {method:"DELETE"}); toast("已移出错题本"); load(); }
      catch(e){ toast(e.message); }
    });
    $$("#m-list [data-review]").forEach(b => b.onclick = async () => {
      try {
        const res = await api(`/api/mistakes/${b.dataset.id}/review`, {method:"POST", body:{rating:b.dataset.review}});
        if (b.dataset.review === "mastered") toast("已标记为彻底掌握！");
        else if (res.next_review_date) toast(`下次复习：${res.next_review_date}${res.next_interval_days ? `（+${res.next_interval_days}天）` : ""}`);
        else toast("已记录复习");
        delete redoSel[b.dataset.id]; redoRevealed.delete(+b.dataset.id);
        load();
      } catch(e){ toast(e.message); }
    });
    $$("#m-list [data-note]").forEach(b => b.onclick = () => openNoteEditor(byId[+b.dataset.note], load));
  }
  function loadKeepScroll(mistakes){
    const y = window.scrollY;
    $("#m-list").innerHTML = mistakes.map(q => mistakeCard(q)).join("");
    bindCards(mistakes);
    window.scrollTo(0, y);
  }
  $$("#m-track button").forEach(b => b.onclick = () => {
    track = b.dataset.v; module = "全部"; redoSel = {}; redoRevealed = new Set();
    $$("#m-track button").forEach(x => x.classList.toggle("active", x === b));
    load();
  });
  load();
}
function openNoteEditor(q, onSaved){
  let reason = q.mistake?.error_reason || "";
  const m = openModal(`
    <div class="modal-head"><h2>错题复盘笔记</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
    <h3>错因标签</h3>
    <div class="chip-row" style="flex-wrap:wrap">${ERROR_REASONS.map(r =>
      `<button class="chip ${reason === r ? "active" : ""}" data-reason="${r}">${r}</button>`).join("")}</div>
    <h3>个人复盘笔记</h3>
    <textarea id="note-text" rows="4" placeholder="添加错因标签或个人避坑笔记">${esc(q.mistake?.note || "")}</textarea>
    <button class="btn primary block" id="note-save">保存</button>`);
  $$("[data-reason]", m).forEach(c => c.onclick = () => {
    reason = reason === c.dataset.reason ? "" : c.dataset.reason;
    $$("[data-reason]", m).forEach(x => x.classList.toggle("active", x.dataset.reason === reason));
  });
  $("#note-save", m).onclick = async () => {
    try {
      await api(`/api/mistakes/${q.id}/note`, {method:"PUT", body:{error_reason:reason, note:$("#note-text", m).value}});
      toast("复盘笔记已保存"); closeModal(); onSaved();
    } catch(e){ toast(e.message); }
  };
}

/* ---------- 设置 ---------- */
function openSettings(){
  const m = openModal(`
    <div class="modal-head"><h2>设置</h2><button class="icon-btn" onclick="closeModal()">✕</button></div>
    <h3>后端服务器</h3>
    <label class="flabel">服务器地址（留空 = 同源，部署推荐）</label>
    <input id="set-server" placeholder="同源（相对路径 /api）" value="${esc(settings.server)}">
    <p class="muted small">本地测试可填 http://124.70.89.149:8080，但后端无 CORS 头，跨源会被浏览器拦截；正式部署请同源反代。</p>
    <button class="btn block" id="set-test">保存并测试连接</button>
    <p id="set-test-result" class="small"></p>
    <h3>外观主题</h3>
    <div class="seg cols3 center" data-seg="theme">
      ${[["system","跟随系统"],["light","宣纸浅色"],["dark","夜读深色"]].map(([v,l]) =>
        `<button data-v="${v}" class="${settings.theme === v ? "active" : ""}"><b>${l}</b></button>`).join("")}
    </div>
    <h3>题目字号</h3>
    <div class="seg cols3 center" data-seg="font">
      ${[["small","偏小"],["medium","标准"],["large","偏大"]].map(([v,l]) =>
        `<button data-v="${v}" class="${settings.font === v ? "active" : ""}"><b>${l}</b></button>`).join("")}
    </div>
    <h3>阅读与做题体验</h3>
    <div class="switch-row"><span>精练答对后自动跳下一题</span><input type="checkbox" id="set-auto" style="width:auto" ${settings.autoNext ? "checked" : ""}></div>
    <div class="switch-row"><span>套卷默认背题模式</span><input type="checkbox" id="set-recite" style="width:auto" ${settings.paperRecite ? "checked" : ""}></div>
    <h3>关于上岸志网页版</h3>
    <p class="muted small">版本 1.0.0（网页版）· 数据与 iOS 版共用同一后端，进度、错题实时同步。手机浏览器菜单里选「添加到主屏幕」即可当 App 用。</p>`);
  $$("[data-seg]", m).forEach(group => {
    const name = group.dataset.seg;
    $$("button", group).forEach(b => b.onclick = () => {
      settings[name] = b.dataset.v;
      $$("button", group).forEach(x => x.classList.toggle("active", x === b));
    });
  });
  $("#set-auto", m).onchange = e => settings.autoNext = e.target.checked;
  $("#set-recite", m).onchange = e => settings.paperRecite = e.target.checked;
  $("#set-test", m).onclick = async () => {
    settings.server = $("#set-server", m).value.trim();
    const out = $("#set-test-result", m);
    out.textContent = "正在测试连接…";
    const t0 = Date.now();
    try {
      const h = await api("/api/health");
      out.innerHTML = `<span style="color:var(--jade);font-weight:700">连接成功（${Date.now()-t0}ms · 题库 ${h.questions ?? "?"} 题）</span>`;
      state.special = state.architect = state.papers = null;
    } catch(e){ out.innerHTML = `<span class="error-text">${esc(e.message)}</span>`; }
  };
}
$("#settings-btn").addEventListener("click", openSettings);
$("#lock-settings").addEventListener("click", openSettings);

/* ---------- 登录门与路由 ---------- */
function showLock(){
  $("#boot").classList.add("hidden");
  $("#app").classList.add("hidden");
  $("#lock").classList.remove("hidden");
}
function showApp(){
  $("#boot").classList.add("hidden");
  $("#lock").classList.add("hidden");
  $("#app").classList.remove("hidden");
  switchTab(state.tab);
}
$("#lock-form").addEventListener("submit", async e => {
  e.preventDefault();
  const pw = $("#lock-password").value;
  const err = $("#lock-error");
  try {
    await api("/api/auth/login", {method:"POST", body:{password:pw}});
    $("#lock-password").value = "";
    err.classList.add("hidden");
    showApp();
  } catch(ex){
    err.textContent = ex.message; err.classList.remove("hidden");
  }
});
const VIEWS = {special:viewSpecial, papers:viewPapers, architect:viewArchitect, mistakes:viewMistakes};
function switchTab(tab){
  state.tab = tab;
  stopSessionTimer();
  $("#tabbar").classList.remove("hidden");
  $$("#tabbar button").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  VIEWS[tab]();
}
$$("#tabbar button").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));

applyTheme(); applyFont();
(async function init(){
  // 支持 ?api=http://host:port 本地测试覆盖
  const apiParam = new URLSearchParams(location.search).get("api");
  if (apiParam) settings.server = apiParam;
  try {
    const st = await api("/api/auth/status");
    if (st.password_enabled && !st.authorized) { showLock(); return; }
  } catch(e) {
    if (e.status === 401) return; // showLock 已由 api() 触发
    // 连不上也先进 App，各页会显示重试（与 iOS 版行为一致）
  }
  showApp();
})();
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
