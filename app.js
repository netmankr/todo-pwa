const APP_VERSION = "v13";
const APP_DATE = "2026-12-08";

const KEY = "todos-v1";
const LABEL_KEY = "labels-v1";
const UI_KEY = "ui-v1";
const TRASH_KEY = "trash-v1";
const TRASH_DAYS = 30;
const DEFAULT_LABELS = [
  { id: "pill", icon: "💊", name: "알약" },
  { id: "dev", icon: "💻", name: "개발" },
  { id: "promise", icon: "🤞", name: "약속" },
  { id: "shop", icon: "🛒", name: "장보기" },
  { id: "workout", icon: "🏃", name: "운동" },
  { id: "study", icon: "📚", name: "공부" },
];
const PRIO = [
  { v: 0, name: "없음" },
  { v: 1, name: "낮음" },
  { v: 2, name: "보통" },
  { v: 3, name: "높음" },
];
const DOW = ["일", "월", "화", "수", "목", "금", "토"];

/* ---------- 유틸 ---------- */
const $ = (id) => document.getElementById(id);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text; // textContent만 사용: XSS 방지
  return e;
}
const load = (k, d) => {
  try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; }
};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = (o) => JSON.parse(JSON.stringify(o));

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const parseYmd = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const localDT = (d) => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const parseDT = (s) => {
  const [dp, tp] = String(s).split("T");
  const [y, m, d] = dp.split("-").map(Number);
  const [hh, mm] = tp.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0);
};
const dayDiff = (s) => Math.round((parseYmd(s) - parseYmd(todayStr())) / 864e5);

/* ---------- 데이터 ---------- */
// 예전 버전에서 저장한 할 일(필드가 부족한 것)도 그대로 읽을 수 있게 기본값을 채운다.
function normalize(t) {
  return {
    id: t.id ?? uid(),
    text: String(t.text ?? ""),
    done: !!t.done,
    label: t.label ?? null,
    tags: Array.isArray(t.tags) ? t.tags.map(String) : [],
    priority: [0, 1, 2, 3].includes(+t.priority) ? +t.priority : 0,
    due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || "") ? t.due : null,
    checklist: Array.isArray(t.checklist)
      ? t.checklist.map((c) => ({ id: c.id ?? uid(), text: String(c.text ?? ""), done: !!c.done }))
      : [],
    remind: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t.remind || "") ? t.remind : null,
    notified: !!t.notified,
    createdAt: Number.isFinite(+t.createdAt) ? +t.createdAt : (Number.isFinite(+t.id) ? Math.floor(+t.id) : Date.now()),
  };
}

let todos = load(KEY, []).map(normalize);
let labels = load(LABEL_KEY, null) || DEFAULT_LABELS;
const ui = Object.assign({ view: "list", sort: "manual" }, load(UI_KEY, {}));
if (!["manual", "prio", "due"].includes(ui.sort)) ui.sort = "manual";

let filter = "all";
let query = "";
let activeTag = null; // 소문자
const nowD = new Date();
let cal = { y: nowD.getFullYear(), m: nowD.getMonth() };
let calSel = todayStr();
const expanded = new Set(); // 체크리스트를 펼친 할 일 id
let shownOrder = [];        // 목록에 그려진 순서 (순서 이동에 사용)
let reorderId = null;       // 길게 눌러 순서를 바꾸는 중인 할 일 id
const LONG_PRESS_MS = 500;

let trash = load(TRASH_KEY, []).map((t) => ({ ...normalize(t), deletedAt: Number.isFinite(+t.deletedAt) ? +t.deletedAt : Date.now() }));

const save = () => localStorage.setItem(KEY, JSON.stringify(todos));
const saveTrash = () => localStorage.setItem(TRASH_KEY, JSON.stringify(trash));

// 보관 기간이 지난 항목은 자동으로 비운다
(function purgeOldTrash() {
  const cutoff = Date.now() - TRASH_DAYS * 864e5;
  const kept = trash.filter((t) => t.deletedAt > cutoff);
  if (kept.length !== trash.length) { trash = kept; saveTrash(); }
})();

// 삭제는 모두 휴지통으로 보낸다 (되돌리기 가능)
function moveToTrash(ids) {
  const set = new Set(ids.map(String));
  const moved = todos.filter((t) => set.has(String(t.id)));
  if (!moved.length) return [];
  todos = todos.filter((t) => !set.has(String(t.id)));
  const now = Date.now();
  for (const t of moved) trash.unshift({ ...t, deletedAt: now });
  save(); saveTrash();
  return moved;
}

function restoreFromTrash(ids) {
  const set = new Set(ids.map(String));
  const back = trash.filter((t) => set.has(String(t.id)));
  if (!back.length) return 0;
  trash = trash.filter((t) => !set.has(String(t.id)));
  const have = new Set(todos.map((t) => String(t.id)));
  for (const t of back) {
    const { deletedAt, ...rest } = t;
    if (!have.has(String(t.id))) todos.push(rest);
  }
  save(); saveTrash();
  return back.length;
}

function deleteWithUndo(ids, label) {
  const moved = moveToTrash(ids);
  if (!moved.length) return;
  render();
  const movedIds = moved.map((t) => t.id);
  const name = moved[0].text.length > 18 ? moved[0].text.slice(0, 18) + "…" : moved[0].text;
  toast(label || `“${name}” 삭제함`, "되돌리기", () => {
    restoreFromTrash(movedIds);
    render();
    toast("되돌렸어요");
  });
}
const saveLabels = () => localStorage.setItem(LABEL_KEY, JSON.stringify(labels));
const saveUi = () => localStorage.setItem(UI_KEY, JSON.stringify(ui));
const labelOf = (id) => labels.find((l) => l.id === id);

/* ---------- 검색 / 필터 / 정렬 ---------- */
function matchesQuery(t) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const lab = labelOf(t.label);
  const hay = [t.text, lab ? lab.name : "", ...t.tags.map((g) => "#" + g), ...t.checklist.map((c) => c.text)]
    .join("\n").toLowerCase();
  return q.split(/\s+/).every((tok) => hay.includes(tok));
}

function visible() {
  return todos.filter((t) =>
    (filter === "all" || (filter === "done") === t.done) &&
    (!activeTag || t.tags.some((g) => g.toLowerCase() === activeTag)) &&
    matchesQuery(t));
}

const SORTS = {
  manual: null, // 직접 정렬: todos 배열 순서를 그대로 쓴다
  prio: (a, b) => b.priority - a.priority || b.createdAt - a.createdAt,
  due: (a, b) => {
    const x = a.due || "9999-99-99", y = b.due || "9999-99-99";
    return x < y ? -1 : x > y ? 1 : b.priority - a.priority || b.createdAt - a.createdAt;
  },
};

function tagCounts() {
  const m = new Map();
  for (const t of todos) for (const g of t.tags) {
    const k = g.toLowerCase();
    const e = m.get(k) || { key: k, name: g, n: 0 };
    e.n++; m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

/* ---------- 목록 항목 ---------- */
function dueInfo(t) {
  const d = dayDiff(t.due);
  let text;
  if (d === 0) text = "오늘";
  else if (d === 1) text = "내일";
  else if (d === -1) text = "어제";
  else if (d < 0) text = `${-d}일 지남`;
  else { const p = parseYmd(t.due); text = `${p.getMonth() + 1}/${p.getDate()}`; }
  return { text, overdue: d < 0 && !t.done, today: d === 0 };
}

function itemEl(t) {
  const li = el("li", "todo" + (t.done ? " done" : ""));
  li.dataset.id = t.id;
  const row = el("div", "row");

  const cb = el("input");
  cb.type = "checkbox";
  cb.checked = t.done;
  cb.setAttribute("aria-label", "완료");
  cb.onchange = () => { t.done = cb.checked; save(); render(); };

  const lab = labelOf(t.label);
  const badge = el("button", "badge" + (lab ? "" : " none"), lab ? lab.icon : "＋");
  badge.type = "button";
  badge.title = lab ? lab.name : "라벨 없음";
  badge.setAttribute("aria-label", "라벨 변경");
  badge.disabled = t.done; // 완료된 할 일은 라벨 변경 불가
  badge.onclick = (e) => { e.stopPropagation(); if (!t.done) openPicker(badge, t); };

  const main = el("div", "main");
  main.onclick = () => { if (lpFired) { lpFired = false; return; } openEditor(t); };
  main.append(el("div", "text", t.text));

  const meta = el("div", "meta");
  if (t.priority > 0) meta.append(el("span", `pill p${t.priority}`, PRIO[t.priority].name));
  if (t.due) {
    const di = dueInfo(t);
    meta.append(el("span", "pill due" + (di.overdue ? " over" : di.today ? " today" : ""), `📅 ${di.text}`));
  }
  if (t.remind) {
    const at = parseDT(t.remind);
    const past = at.getTime() <= Date.now();
    const sameDay = ymd(at) === todayStr();
    const when = sameDay ? `${pad(at.getHours())}:${pad(at.getMinutes())}`
      : `${at.getMonth() + 1}/${at.getDate()} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
    meta.append(el("span", "pill bell" + (past && !t.done ? " over" : ""), `🔔 ${when}`));
  }
  if (t.checklist.length) {
    const done = t.checklist.filter((c) => c.done).length;
    const prog = el("button", "pill prog", `☑ ${done}/${t.checklist.length} ${expanded.has(t.id) ? "▴" : "▾"}`);
    prog.type = "button";
    prog.onclick = (e) => {
      e.stopPropagation();
      expanded.has(t.id) ? expanded.delete(t.id) : expanded.add(t.id);
      render();
    };
    meta.append(prog);
  }
  for (const g of t.tags) {
    const tg = el("button", "pill tag", "#" + g);
    tg.type = "button";
    tg.onclick = (e) => { e.stopPropagation(); activeTag = g.toLowerCase(); render(); };
    meta.append(tg);
  }
  if (meta.children.length) main.append(meta);

  const moving = String(reorderId) === String(t.id);
  if (moving) {
    li.classList.add("moving");
    main.onclick = exitReorder; // 이동 중에는 수정 화면을 열지 않는다
    const bar = el("div", "movebar");
    const idx = shownOrder.findIndex((x) => String(x.id) === String(t.id));
    const up = el("button", "mv", "▲");
    up.type = "button"; up.setAttribute("aria-label", "위로 이동");
    up.disabled = idx <= 0;
    up.onclick = (e) => { e.stopPropagation(); moveItem(t.id, -1); };
    const down = el("button", "mv", "▼");
    down.type = "button"; down.setAttribute("aria-label", "아래로 이동");
    down.disabled = idx < 0 || idx >= shownOrder.length - 1;
    down.onclick = (e) => { e.stopPropagation(); moveItem(t.id, 1); };
    const ok = el("button", "mv ok", "완료");
    ok.type = "button";
    ok.onclick = (e) => { e.stopPropagation(); exitReorder(); };
    bar.append(up, down, ok);
    row.append(cb, badge, main, bar);
  } else {
    const del = el("button", "del", "✕");
    del.type = "button";
    del.setAttribute("aria-label", "삭제");
    del.onclick = () => deleteWithUndo([t.id]);
    row.append(cb, badge, main, del);
  }
  li.append(row);
  attachLongPress(li, t);

  if (t.checklist.length && expanded.has(t.id)) {
    const sub = el("ul", "sub");
    for (const c of t.checklist) {
      const s = el("li", c.done ? "done" : "");
      const rd = el("input", "rd");
      rd.type = "checkbox";
      rd.checked = c.done;
      rd.setAttribute("aria-label", "체크 항목 완료");
      rd.onchange = () => { c.done = rd.checked; save(); render(); };
      s.append(rd, el("span", "", c.text));
      sub.append(s);
    }
    li.append(sub);
  }
  return li;
}

/* ---------- 순서 바꾸기 (길게 누르기) ---------- */
function exitReorder() {
  if (reorderId === null) return;
  reorderId = null;
  render();
}

function moveItem(id, dir) {
  const i = shownOrder.findIndex((x) => String(x.id) === String(id));
  const j = i + dir;
  if (i < 0 || j < 0 || j >= shownOrder.length) return;
  // 화면에 보이는 이웃과 자리를 맞바꾼다 (검색·필터 중에도 자연스럽게 동작)
  const a = todos.indexOf(shownOrder[i]);
  const b = todos.indexOf(shownOrder[j]);
  if (a < 0 || b < 0) return;
  [todos[a], todos[b]] = [todos[b], todos[a]];
  save();
  render();
  const liEl = document.querySelector("li.todo.moving");
  if (liEl) liEl.scrollIntoView({ block: "nearest" });
}

let lpTimer = null, lpFrom = null, lpFired = false;
function cancelLongPress() { clearTimeout(lpTimer); lpTimer = null; lpFrom = null; }

function attachLongPress(li, t) {
  li.addEventListener("contextmenu", (e) => e.preventDefault());
  li.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, input, select, a")) return; // 버튼·체크박스는 제외
    lpFired = false;
    lpFrom = { x: e.clientX, y: e.clientY };
    clearTimeout(lpTimer);
    lpTimer = setTimeout(() => {
      lpFired = true;
      cancelLongPress();
      if (ui.view !== "list") {
        toast("목록 화면에서 순서를 바꿀 수 있어요", "목록 보기", () => {
          ui.view = "list"; ui.sort = "manual"; saveUi();
          reorderId = t.id;
          render();
        });
        return;
      }
      if (ui.sort !== "manual") {
        toast("‘직접 정렬’일 때 순서를 바꿀 수 있어요", "바꾸기", () => {
          ui.sort = "manual"; saveUi();
          reorderId = t.id;
          render();
        });
        return;
      }
      reorderId = t.id;
      if (navigator.vibrate) navigator.vibrate(15);
      render();
    }, LONG_PRESS_MS);
  });
  li.addEventListener("pointermove", (e) => {
    if (!lpFrom) return;
    if (Math.abs(e.clientX - lpFrom.x) > 10 || Math.abs(e.clientY - lpFrom.y) > 10) cancelLongPress();
  });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) li.addEventListener(ev, cancelLongPress);
}

// 바깥을 누르면 이동 모드를 끝낸다
document.addEventListener("pointerdown", (e) => {
  if (reorderId !== null && !e.target.closest("li.todo.moving")) exitReorder();
}, true);

/* ---------- 화면 렌더링 ---------- */
function renderTagbar() {
  const bar = $("tagbar");
  const tags = tagCounts();
  if (activeTag && !tags.some((x) => x.key === activeTag)) activeTag = null;
  bar.hidden = tags.length === 0;
  bar.innerHTML = "";
  for (const x of tags) {
    const b = el("button", "chip" + (activeTag === x.key ? " on" : ""), `#${x.name}`);
    b.type = "button";
    b.onclick = () => { activeTag = activeTag === x.key ? null : x.key; render(); };
    bar.append(b);
  }
}

function renderList(items) {
  const list = $("list");
  list.innerHTML = "";
  const ordered = SORTS[ui.sort] ? [...items].sort(SORTS[ui.sort]) : items;
  shownOrder = ordered;
  for (const t of ordered) list.append(itemEl(t));
  const empty = $("empty");
  empty.hidden = items.length > 0;
  empty.textContent = todos.length === 0
    ? "아직 할 일이 없어요. 아래 ＋ 버튼으로 추가해 보세요"
    : "조건에 맞는 할 일이 없어요";
}

function renderCal(items) {
  const byDate = new Map();
  for (const t of items) if (t.due) {
    if (!byDate.has(t.due)) byDate.set(t.due, []);
    byDate.get(t.due).push(t);
  }
  $("calTitle").textContent = `${cal.y}년 ${cal.m + 1}월`;
  const grid = $("calGrid");
  grid.innerHTML = "";
  DOW.forEach((d, i) => grid.append(el("div", "dow" + (i === 0 ? " sun" : i === 6 ? " sat" : ""), d)));

  const startDow = new Date(cal.y, cal.m, 1).getDay();
  const days = new Date(cal.y, cal.m + 1, 0).getDate();
  for (let i = 0; i < startDow; i++) grid.append(el("div", "blank"));
  const today = todayStr();
  for (let d = 1; d <= days; d++) {
    const key = `${cal.y}-${pad(cal.m + 1)}-${pad(d)}`;
    const dayTodos = byDate.get(key) || [];
    const b = el("button", "day" + (key === today ? " today" : "") + (key === calSel ? " sel" : ""));
    b.type = "button";
    b.dataset.date = key;
    b.append(el("span", "num", String(d)));
    const dots = el("span", "dots");
    for (const t of [...dayTodos].sort(SORTS.prio).slice(0, 3)) dots.append(el("i", `dot p${t.priority}` + (t.done ? " done" : "")));
    b.append(dots);
    b.setAttribute("aria-label", `${cal.m + 1}월 ${d}일, 할 일 ${dayTodos.length}개`);
    b.onclick = () => { calSel = key; render(); };
    grid.append(b);
  }

  const sel = parseYmd(calSel);
  const dayItems = byDate.get(calSel) || [];
  $("calDayTitle").textContent = `${sel.getMonth() + 1}월 ${sel.getDate()}일 (${DOW[sel.getDay()]}) · ${dayItems.length}개`;
  const cl = $("calList");
  cl.innerHTML = "";
  for (const t of [...dayItems].sort(SORTS.prio)) cl.append(itemEl(t));
  $("calEmpty").hidden = dayItems.length > 0;
}

function render() {
  closePicker();
  document.querySelectorAll("#viewSeg button").forEach((b) => b.classList.toggle("active", b.dataset.view === ui.view));
  document.querySelectorAll("#filters button").forEach((b) => b.classList.toggle("active", b.dataset.filter === filter));
  $("listView").hidden = ui.view !== "list";
  $("calView").hidden = ui.view !== "cal";
  $("sort").hidden = ui.view !== "list";
  $("sort").value = ui.sort;
  renderTagbar();
  const items = visible();
  if (ui.view === "list") renderList(items); else renderCal(items);
  const left = todos.filter((t) => !t.done).length;
  $("count").textContent = `남은 할 일 ${left}개`;
  $("about").innerHTML = "";
  for (const line of [
    `할 일 ${APP_VERSION} · ${APP_DATE} 업데이트`,
    `전체 ${todos.length} · 진행 ${left} · 완료 ${todos.length - left} · 라벨 ${labels.length} · 태그 ${tagCounts().length} · 휴지통 ${trash.length}`,
    "데이터는 이 기기의 브라우저에만 저장됩니다",
  ]) $("about").append(el("div", "", line));
  const row = el("div");
  const pp = el("a", "", "개인정보처리방침");
  pp.href = "privacy.html";
  row.append(pp);
  $("about").append(row);
}

/* ---------- 라벨 선택 창 (목록의 아이콘) ---------- */
const picker = $("picker");
function closePicker() { picker.hidden = true; }
function openPicker(anchor, todo) {
  picker.innerHTML = "";
  const choose = (id) => { todo.label = id; save(); closePicker(); render(); };
  for (const l of labels) {
    const b = el("button", "chip" + (todo.label === l.id ? " on" : ""), `${l.icon} ${l.name}`);
    b.type = "button";
    b.onclick = () => choose(l.id);
    picker.append(b);
  }
  const none = el("button", "chip none" + (!todo.label ? " on" : ""), "라벨 없음");
  none.type = "button";
  none.onclick = () => choose(null);
  picker.append(none);

  picker.hidden = false;
  const r = anchor.getBoundingClientRect();
  const w = picker.offsetWidth, h = picker.offsetHeight;
  let top = r.top - h - 8;           // 아이콘 바로 위
  if (top < 8) top = r.bottom + 8;   // 공간이 없으면 아래
  const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
  picker.style.top = top + "px";
  picker.style.left = left + "px";
}
document.addEventListener("pointerdown", (e) => {
  if (!picker.hidden && !picker.contains(e.target) && !e.target.classList.contains("badge")) closePicker();
});
window.addEventListener("scroll", closePicker, true);
window.addEventListener("resize", closePicker);

/* ---------- 등록 / 수정 화면 ---------- */
let draft = null;
let editingId = null;

function blankDraft(preset = {}) {
  return { text: "", done: false, label: null, tags: [], priority: 0, due: preset.due || null, checklist: [], remind: null, notified: false };
}

function openEditor(todo, preset) {
  editingId = todo ? todo.id : null;
  draft = todo ? clone(todo) : blankDraft(preset);
  editingLabels = false; marked.clear();
  $("newLabel").hidden = true;
  $("edHeading").textContent = todo ? "할 일 수정" : "새 할 일";
  $("edDelete").hidden = !todo;
  $("edText").value = draft.text;
  $("edDue").value = draft.due || "";
  $("edRemind").value = draft.remind || "";
  updateRemindHint();
  $("edTagInput").value = "";
  renderLabels(); renderPrio(); renderEdTags(); renderEdChecks();
  $("editor").hidden = false;
  document.body.classList.add("noscroll");
  $("editor").querySelector(".ed-body").scrollTop = 0;
  if (!todo) $("edText").focus();
}

function closeEditor() {
  $("editor").hidden = true;
  document.body.classList.remove("noscroll");
  draft = null; editingId = null;
}

function saveEditor() {
  commitTagInput();
  draft.text = $("edText").value.trim();
  if (!draft.text) { $("edText").focus(); $("edText").classList.add("err"); return; }
  draft.checklist = draft.checklist.filter((c) => c.text.trim()).map((c) => ({ ...c, text: c.text.trim() }));
  const hadRemind = draft.remind;
  if (editingId != null) {
    const i = todos.findIndex((x) => x.id === editingId);
    if (i >= 0) {
      if (todos[i].remind !== draft.remind) draft.notified = false; // 시간을 바꾸면 다시 알린다
      todos[i] = normalize({ ...todos[i], ...draft, id: editingId });
    }
  } else {
    todos.unshift(normalize({ ...draft, id: uid(), createdAt: Date.now() }));
  }
  save();
  closeEditor();
  render();
  if (hadRemind) askNotifyPermission();
  scheduleReminders();
}

$("edText").addEventListener("input", () => $("edText").classList.remove("err"));
$("edText").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("edAddCheck").focus(); } });
$("edSave").onclick = saveEditor;
$("edCancel").onclick = closeEditor;
$("edDelete").onclick = () => {
  const id = editingId;
  closeEditor();
  deleteWithUndo([id]);
};
$("fab").onclick = () => openEditor(null, { due: ui.view === "cal" ? calSel : null });

/* 중요도 */
function renderPrio() {
  const box = $("edPrio");
  box.innerHTML = "";
  for (const p of PRIO) {
    const b = el("button", `chip prio-chip p${p.v}` + (draft.priority === p.v ? " on" : ""), p.name);
    b.type = "button";
    b.onclick = () => { draft.priority = p.v; renderPrio(); };
    box.append(b);
  }
}

/* 마감일 */
$("edDue").addEventListener("change", () => { draft.due = $("edDue").value || null; });
document.querySelectorAll("[data-due]").forEach((b) => {
  b.onclick = () => {
    const k = b.dataset.due;
    const d = new Date();
    if (k === "tomorrow") d.setDate(d.getDate() + 1);
    draft.due = k === "" ? null : ymd(d);
    $("edDue").value = draft.due || "";
  $("edRemind").value = draft.remind || "";
  updateRemindHint();
  };
});

/* 태그 */
function addTag(raw) {
  const name = raw.replace(/^#+/, "").trim().replace(/\s+/g, "-").slice(0, 20);
  if (!name) return;
  if (draft.tags.some((g) => g.toLowerCase() === name.toLowerCase())) return;
  draft.tags.push(name);
}
function commitTagInput() {
  const inp = $("edTagInput");
  inp.value.split(/[,\s]+/).forEach(addTag);
  inp.value = "";
  renderEdTags();
}
function renderEdTags() {
  const box = $("edTags");
  box.innerHTML = "";
  draft.tags.forEach((g, i) => {
    const b = el("button", "chip on tagx", `#${g} ✕`);
    b.type = "button";
    b.onclick = () => { draft.tags.splice(i, 1); renderEdTags(); };
    box.append(b);
  });
  const sug = $("edTagSug");
  sug.innerHTML = "";
  const have = new Set(draft.tags.map((g) => g.toLowerCase()));
  for (const x of tagCounts().filter((x) => !have.has(x.key)).slice(0, 8)) {
    const b = el("button", "chip", `#${x.name}`);
    b.type = "button";
    b.onclick = () => { addTag(x.name); renderEdTags(); };
    sug.append(b);
  }
}
$("edTagInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === ",") { e.preventDefault(); commitTagInput(); }
});
$("edTagInput").addEventListener("input", () => {
  if (/[,\s]$/.test($("edTagInput").value)) commitTagInput();
});
$("edTagInput").addEventListener("blur", commitTagInput);

/* 체크리스트 */
function renderEdChecks(focusIdx) {
  const ul = $("edChecks");
  ul.innerHTML = "";
  draft.checklist.forEach((c, i) => {
    const li = el("li", "ckrow" + (c.done ? " done" : ""));
    const rd = el("input", "rd");
    rd.type = "checkbox";
    rd.checked = c.done;
    rd.setAttribute("aria-label", "체크");
    rd.onchange = () => { c.done = rd.checked; li.classList.toggle("done", c.done); };
    const inp = el("input", "ck-text");
    inp.type = "text";
    inp.value = c.text;
    inp.placeholder = "항목";
    inp.maxLength = 100;
    inp.addEventListener("input", () => { c.text = inp.value; });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (!inp.value.trim()) return;
        draft.checklist.splice(i + 1, 0, { id: uid(), text: "", done: false });
        renderEdChecks(i + 1);
      } else if (e.key === "Backspace" && inp.value === "") {
        e.preventDefault();
        draft.checklist.splice(i, 1);
        renderEdChecks(Math.max(0, i - 1));
      }
    });
    const x = el("button", "x", "✕");
    x.type = "button";
    x.setAttribute("aria-label", "항목 삭제");
    x.onclick = () => { draft.checklist.splice(i, 1); renderEdChecks(); };
    li.append(rd, inp, x);
    ul.append(li);
    if (i === focusIdx) inp.focus(); // 터치 직후 바로 포커스해야 모바일 키보드가 안정적으로 열린다
  });
}
$("edAddCheck").onclick = () => {
  draft.checklist.push({ id: uid(), text: "", done: false });
  renderEdChecks(draft.checklist.length - 1);
};

/* 라벨 (등록 화면) */
let editingLabels = false; // 라벨 편집(삭제) 모드
const marked = new Set();  // 삭제하려고 선택한 라벨 id들

function deleteMarked() {
  const ids = new Set(marked);
  labels = labels.filter((l) => !ids.has(l.id));
  for (const t of todos) if (ids.has(t.label)) t.label = null; // 삭제된 라벨이 붙은 할 일은 라벨 없음으로
  if (draft && ids.has(draft.label)) draft.label = null;
  marked.clear();
  editingLabels = false;
  saveLabels(); save();
  renderLabels(); render();
}
function exitEdit() { editingLabels = false; marked.clear(); renderLabels(); }

function renderLabels() {
  const box = $("labels");
  box.innerHTML = "";
  for (const l of labels) {
    const b = el("button");
    b.type = "button";
    if (editingLabels) {
      const on = marked.has(l.id);
      b.className = "chip del" + (on ? " ask" : "");
      b.textContent = `${on ? "✔" : "✕"} ${l.icon} ${l.name}`;
      b.onclick = () => { on ? marked.delete(l.id) : marked.add(l.id); renderLabels(); };
    } else {
      b.className = "chip" + (draft && draft.label === l.id ? " on" : "");
      b.textContent = `${l.icon} ${l.name}`;
      b.onclick = () => { draft.label = draft.label === l.id ? null : l.id; renderLabels(); };
    }
    box.append(b);
  }
  if (!editingLabels) {
    const add = el("button", "chip add", "+ 새 라벨");
    add.type = "button";
    add.onclick = () => {
      const f = $("newLabel");
      f.hidden = !f.hidden;
      if (!f.hidden) $("nlIcon").focus();
    };
    box.append(add);
    const edit = el("button", "chip edit", "✎ 편집");
    edit.type = "button";
    edit.onclick = () => { $("newLabel").hidden = true; editingLabels = true; renderLabels(); };
    box.append(edit);
  } else {
    const n = marked.size;
    const act = el("button", "chip " + (n ? "delete-go" : "edit"), n ? `삭제 (${n})` : "완료");
    act.type = "button";
    act.id = "labelAction";
    act.onclick = () => (n ? deleteMarked() : exitEdit());
    box.append(act);
    if (n) {
      const cancel = el("button", "chip edit", "취소");
      cancel.type = "button";
      cancel.onclick = exitEdit;
      box.append(cancel);
    }
  }
}

const SUGGEST = ["⭐", "🎧", "🏠", "✈️", "🎮", "🍽️", "❤️", "📞", "💰", "🧹"];
const firstChar = (s) => {
  s = s.trim();
  if (!s) return "";
  if (window.Intl && Intl.Segmenter) {
    for (const x of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)) return x.segment;
  }
  return [...s][0];
};
for (const e of SUGGEST) {
  const b = el("button", "", e);
  b.type = "button";
  b.onclick = () => { $("nlIcon").value = e; $("nlName").focus(); };
  $("nlSuggest").append(b);
}
const closeNewLabel = () => { $("newLabel").hidden = true; $("nlIcon").value = ""; $("nlName").value = ""; };
$("nlCancel").onclick = closeNewLabel;
$("newLabel").onsubmit = (e) => {
  e.preventDefault();
  const icon = firstChar($("nlIcon").value);
  const name = $("nlName").value.trim();
  if (!icon || !name) { (icon ? $("nlName") : $("nlIcon")).focus(); return; }
  const l = { id: "c" + Date.now(), icon, name };
  labels.push(l); saveLabels();
  if (draft) draft.label = l.id;
  closeNewLabel();
  renderLabels();
};

/* ---------- 메인 화면 이벤트 ---------- */
$("viewSeg").onclick = (e) => {
  const v = e.target.dataset.view;
  if (v) { reorderId = null; ui.view = v; saveUi(); render(); }
};
$("filters").onclick = (e) => {
  if (e.target.dataset.filter) { filter = e.target.dataset.filter; render(); }
};
$("sort").onchange = () => { reorderId = null; ui.sort = $("sort").value; saveUi(); render(); };
$("search").addEventListener("input", () => { query = $("search").value; render(); });
$("clear").onclick = () => {
  const ids = todos.filter((t) => t.done).map((t) => t.id);
  if (!ids.length) { toast("완료된 할 일이 없어요"); return; }
  deleteWithUndo(ids, `완료한 ${ids.length}개를 삭제함`);
};
$("calPrev").onclick = () => { cal.m--; if (cal.m < 0) { cal.m = 11; cal.y--; } render(); };
$("calNext").onclick = () => { cal.m++; if (cal.m > 11) { cal.m = 0; cal.y++; } render(); };
$("calToday").onclick = () => { const d = new Date(); cal = { y: d.getFullYear(), m: d.getMonth() }; calSel = todayStr(); render(); };
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (reorderId !== null) exitReorder();
  else if (!$("confirmDlg").hidden) closeConfirm();
  else if (!$("trashDlg").hidden) closeTrash();
  else if (!$("importDlg").hidden) closeImport();
  else if (!$("editor").hidden) closeEditor();
  else closePicker();
});


/* ---------- 백업: 내보내기 / 가져오기 ---------- */
let toastTimer;
function toast(msg, actionLabel, onAction) {
  const t = $("toast");
  $("toastMsg").textContent = msg;
  const btn = $("toastAction");
  btn.hidden = !actionLabel;
  if (actionLabel) {
    btn.textContent = actionLabel;
    btn.onclick = () => { t.hidden = true; clearTimeout(toastTimer); onAction(); };
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, actionLabel ? 6000 : 2800);
}

function exportData() {
  const data = {
    app: "todo-pwa",
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    labels,
    todos,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = el("a");
  a.href = url;
  // 한글 파일명은 일부 브라우저에서 확장자까지 버려지므로 영문으로 둔다
  a.download = `todo-backup-${todayStr()}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast(`할 일 ${todos.length}개를 파일로 내보냈어요`);
}

let pendingImport = null;

function closeImport() {
  pendingImport = null;
  $("importDlg").hidden = true;
  document.body.classList.remove("noscroll");
}

function applyImport(mode) {
  if (!pendingImport) return;
  const { todos: inTodos, labels: inLabels } = pendingImport;
  let added = 0;
  if (mode === "replace") {
    todos = inTodos;
    labels = inLabels.length ? inLabels : DEFAULT_LABELS;
    added = inTodos.length;
  } else {
    const haveT = new Set(todos.map((t) => String(t.id)));
    for (const t of inTodos) if (!haveT.has(String(t.id))) { todos.push(t); added++; }
    const haveL = new Set(labels.map((l) => l.id));
    for (const l of inLabels) if (!haveL.has(l.id)) labels.push(l);
  }
  save(); saveLabels();
  closeImport();
  render();
  toast(mode === "replace" ? `${added}개로 모두 바꿨어요` : `새 할 일 ${added}개를 추가했어요`);
}

$("btnExport").onclick = exportData;
$("btnImport").onclick = () => $("fileImport").click();
$("fileImport").onchange = async () => {
  const f = $("fileImport").files[0];
  $("fileImport").value = ""; // 같은 파일을 다시 고를 수 있게 비운다
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data || !Array.isArray(data.todos)) throw new Error("형식 오류");
    const inTodos = data.todos.map(normalize).filter((t) => t.text);
    const inLabels = (Array.isArray(data.labels) ? data.labels : [])
      .filter((l) => l && typeof l.id === "string" && l.icon && l.name)
      .map((l) => ({ id: String(l.id), icon: String(l.icon).slice(0, 4), name: String(l.name).slice(0, 10) }));
    if (!inTodos.length && !inLabels.length) throw new Error("내용 없음");
    pendingImport = { todos: inTodos, labels: inLabels };
    const when = data.exportedAt ? new Date(data.exportedAt) : null;
    $("importInfo").textContent =
      `할 일 ${inTodos.length}개 · 라벨 ${inLabels.length}개` +
      (when && !isNaN(when) ? ` (${when.getFullYear()}.${when.getMonth() + 1}.${when.getDate()} 백업)` : "");
    $("importDlg").hidden = false;
    document.body.classList.add("noscroll");
  } catch {
    toast("이 파일은 할 일 백업 파일이 아니에요");
  }
};
$("impMerge").onclick = () => applyImport("merge");
$("impReplace").onclick = () => applyImport("replace");
$("impCancel").onclick = closeImport;


/* ---------- 공용 확인 대화상자 ---------- */
function askConfirm(title, body, okLabel, onOk) {
  $("cfTitle").textContent = title;
  $("cfBody").textContent = body;
  $("cfOk").textContent = okLabel;
  $("cfOk").onclick = () => { closeConfirm(); onOk(); };
  $("confirmDlg").hidden = false;
}
function closeConfirm() { $("confirmDlg").hidden = true; }
$("cfCancel").onclick = closeConfirm;

/* ---------- 휴지통 ---------- */
function agoText(ms) {
  const d = Math.floor((Date.now() - ms) / 864e5);
  if (d <= 0) return "오늘 삭제";
  if (d === 1) return "어제 삭제";
  return `${d}일 전 삭제`;
}

function renderTrash() {
  const ul = $("trList");
  ul.innerHTML = "";
  for (const t of trash) {
    const li = el("li", "trrow");
    const lab = labelOf(t.label);
    const main = el("div", "trmain");
    main.append(el("div", "text", (lab ? lab.icon + " " : "") + t.text));
    const left = Math.max(0, TRASH_DAYS - Math.floor((Date.now() - t.deletedAt) / 864e5));
    main.append(el("div", "trwhen", `${agoText(t.deletedAt)} · ${left}일 후 사라짐`));

    const rest = el("button", "trbtn", "복원");
    rest.type = "button";
    rest.onclick = () => {
      restoreFromTrash([t.id]);
      renderTrash(); render();
      toast("복원했어요");
    };
    const perm = el("button", "trbtn red", "완전 삭제");
    perm.type = "button";
    perm.onclick = () => askConfirm("완전 삭제", `“${t.text}”을(를) 완전히 지웁니다. 되돌릴 수 없습니다.`, "완전 삭제", () => {
      trash = trash.filter((x) => String(x.id) !== String(t.id));
      saveTrash(); renderTrash(); render();
      toast("완전히 지웠어요");
    });

    li.append(main, rest, perm);
    ul.append(li);
  }
  $("trNone").hidden = trash.length > 0;
  $("trRestoreAll").hidden = trash.length === 0;
  $("trEmpty").hidden = trash.length === 0;
}

function openTrash() {
  renderTrash();
  $("trashDlg").hidden = false;
  document.body.classList.add("noscroll");
}
function closeTrash() {
  $("trashDlg").hidden = true;
  document.body.classList.remove("noscroll");
}
$("btnTrash").onclick = openTrash;
$("trClose").onclick = closeTrash;
$("trRestoreAll").onclick = () => {
  const n = restoreFromTrash(trash.map((t) => t.id));
  renderTrash(); render();
  toast(`${n}개를 복원했어요`);
};
$("trEmpty").onclick = () => askConfirm("휴지통 비우기", `${trash.length}개를 완전히 지웁니다. 되돌릴 수 없습니다.`, "모두 완전 삭제", () => {
  trash = [];
  saveTrash(); renderTrash(); render();
  toast("휴지통을 비웠어요");
});


/* ---------- 알림 ---------- */
const canNotify = () => "Notification" in window;
const hasTriggers = () => canNotify() && "showTrigger" in Notification.prototype;
const remindAt = (t) => (t.remind ? parseDT(t.remind).getTime() : 0);
const needsAlarm = (t) => t.remind && !t.notified && !t.done;

async function askNotifyPermission() {
  if (!canNotify()) { toast("이 브라우저는 알림을 지원하지 않아요"); return false; }
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") {
    toast("알림이 꺼져 있어요. 브라우저 설정에서 허용해 주세요");
    return false;
  }
  const res = await Notification.requestPermission();
  if (res !== "granted") toast("알림을 허용하지 않아 소리가 울리지 않아요");
  return res === "granted";
}

async function showAlarm(t) {
  const body = t.due ? `마감 ${t.due}` : "알림 시간이 되었어요";
  const reg = navigator.serviceWorker ? await navigator.serviceWorker.ready.catch(() => null) : null;
  if (reg && Notification.permission === "granted") {
    await reg.showNotification(t.text, { body, tag: "todo-" + t.id, icon: "icons/icon-192.png", badge: "icons/icon-192.png", renotify: true });
  } else {
    toast(`🔔 ${t.text}`);
  }
}

const timers = new Map();
const MAX_DELAY = 2 ** 31 - 1;

// 앱이 열려 있는 동안의 예약 + 열었을 때 지난 알림 처리
async function scheduleReminders() {
  for (const id of timers.keys()) clearTimeout(timers.get(id));
  timers.clear();

  const now = Date.now();
  const missed = todos.filter((t) => needsAlarm(t) && remindAt(t) <= now);
  if (missed.length) {
    for (const t of missed) t.notified = true;
    save();
    for (const t of missed.slice(0, 3)) await showAlarm(t);
    toast(missed.length === 1 ? `🔔 지난 알림: ${missed[0].text}` : `🔔 지난 알림 ${missed.length}개`);
    render();
  }

  for (const t of todos.filter((x) => needsAlarm(x) && remindAt(x) > now)) {
    const delay = remindAt(t) - Date.now();
    if (delay > MAX_DELAY) continue;
    timers.set(t.id, setTimeout(async () => {
      const cur = todos.find((x) => String(x.id) === String(t.id));
      if (!cur || !needsAlarm(cur)) return;
      cur.notified = true; save();
      await showAlarm(cur);
      render();
    }, delay));
  }
}

// 화면으로 돌아올 때마다 지난 알림을 확인한다
document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleReminders(); });

/* 알림 입력 */
function updateRemindHint() {
  const h = $("remindHint");
  const on = !!$("edRemind").value;
  $("edIcs").hidden = !on;
  if (!on) { h.textContent = "알림을 쓰려면 시각을 정하세요"; return; }
  h.textContent = hasTriggers()
    ? "앱이 닫혀 있어도 알림이 울립니다"
    : "앱을 닫으면 울리지 않습니다. 아래 버튼으로 폰 캘린더에 등록하면 확실합니다";
}
$("edRemind").addEventListener("change", () => {
  draft.remind = $("edRemind").value || null;
  updateRemindHint();
});
document.querySelectorAll("[data-remind]").forEach((b) => {
  b.onclick = () => {
    const k = b.dataset.remind;
    let v = null;
    if (k === "1h") { const d = new Date(Date.now() + 36e5); d.setSeconds(0, 0); v = localDT(d); }
    else if (k === "due9") {
      const base = draft.due ? parseYmd(draft.due) : new Date();
      base.setHours(9, 0, 0, 0);
      v = localDT(base);
    }
    draft.remind = v;
    $("edRemind").value = v || "";
    updateRemindHint();
  };
});

/* 폰 캘린더(.ics)로 내보내기 — 구글·네이버·기본 캘린더 모두 가져올 수 있다 */
function icsFor(t) {
  const start = parseDT(t.remind);
  const end = new Date(start.getTime() + 30 * 60000);
  const z = (d) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const esc = (s) => String(s).replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//todo-pwa//KO", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:todo-${t.id}@todo-pwa`,
    `DTSTAMP:${z(new Date())}`,
    `DTSTART:${z(start)}`,
    `DTEND:${z(end)}`,
    `SUMMARY:${esc(t.text)}`,
    "BEGIN:VALARM", "TRIGGER:PT0M", "ACTION:DISPLAY", `DESCRIPTION:${esc(t.text)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

$("edIcs").onclick = () => {
  const text = $("edText").value.trim();
  if (!text) { $("edText").focus(); $("edText").classList.add("err"); return; }
  if (!$("edRemind").value) return;
  const blob = new Blob([icsFor({ id: editingId || "new", text, remind: $("edRemind").value })], { type: "text/calendar" });
  const url = URL.createObjectURL(blob);
  const a = el("a");
  a.href = url;
  a.download = "todo-alarm.ics";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast("캘린더 파일을 저장했어요. 열어서 추가하세요");
};

/* 홈 화면 바로가기(매니페스트 shortcuts) 처리 */
(function handleShortcut() {
  const q = new URLSearchParams(location.search);
  if (q.get("view") === "cal") { ui.view = "cal"; saveUi(); }
  if (q.has("new") || q.has("view")) history.replaceState(null, "", location.pathname);
  if (q.has("new")) setTimeout(() => openEditor(null), 0);
})();

render();
scheduleReminders();

/* ---------- PWA ---------- */
if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  // 새 버전이 활성화되면 한 번만 자동 새로고침 (첫 설치 때는 제외)
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !reloaded && $("editor").hidden) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register("sw.js").then((reg) => {
    reg.update();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update(); });
  });
}
