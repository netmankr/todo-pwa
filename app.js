const KEY = "todos-v1";
const LABEL_KEY = "labels-v1";
const DEFAULT_LABELS = [
  { id: "pill", icon: "💊", name: "알약" },
  { id: "dev", icon: "💻", name: "개발" },
  { id: "promise", icon: "🤞", name: "약속" },
  { id: "shop", icon: "🛒", name: "장보기" },
  { id: "workout", icon: "🏃", name: "운동" },
  { id: "study", icon: "📚", name: "공부" },
];

let todos = JSON.parse(localStorage.getItem(KEY) || "[]");
let labels = JSON.parse(localStorage.getItem(LABEL_KEY) || "null") || DEFAULT_LABELS;
let filter = "all";
let selected = null; // 새 할 일에 붙일 라벨 id

const $ = (id) => document.getElementById(id);
const save = () => localStorage.setItem(KEY, JSON.stringify(todos));
const saveLabels = () => localStorage.setItem(LABEL_KEY, JSON.stringify(labels));
const labelOf = (id) => labels.find((l) => l.id === id);

let editingLabels = false; // 라벨 편집(삭제) 모드
let confirmId = null;      // 삭제 확인 중인 라벨 id

function deleteLabel(id) {
  labels = labels.filter((l) => l.id !== id);
  for (const t of todos) if (t.label === id) t.label = null; // 이 라벨이 붙은 할 일은 라벨 없음으로
  if (selected === id) selected = null;
  confirmId = null;
  saveLabels(); save();
  renderLabels(); render();
}

function renderLabels() {
  const box = $("labels");
  box.innerHTML = "";
  for (const l of labels) {
    const b = document.createElement("button");
    b.type = "button";
    if (editingLabels) {
      const asking = confirmId === l.id;
      b.className = "chip del" + (asking ? " ask" : "");
      b.textContent = asking ? `정말 삭제? ${l.icon} ${l.name}` : `✕ ${l.icon} ${l.name}`;
      b.onclick = () => { if (asking) deleteLabel(l.id); else { confirmId = l.id; renderLabels(); } };
    } else {
      b.className = "chip" + (selected === l.id ? " on" : "");
      b.textContent = `${l.icon} ${l.name}`;
      b.onclick = () => { selected = selected === l.id ? null : l.id; renderLabels(); };
    }
    box.append(b);
  }
  if (!editingLabels) {
    const add = document.createElement("button");
    add.type = "button";
    add.className = "chip add";
    add.textContent = "+ 새 라벨";
    add.onclick = () => {
      const f = $("newLabel");
      f.hidden = !f.hidden;
      if (!f.hidden) $("nlIcon").focus();
    };
    box.append(add);
  }
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "chip edit";
  edit.textContent = editingLabels ? "완료" : "✎ 편집";
  edit.onclick = () => {
    editingLabels = !editingLabels; confirmId = null;
    $("newLabel").hidden = true;
    renderLabels();
  };
  box.append(edit);
}

const APP_VERSION = "v5";
$("ver").textContent = APP_VERSION;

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
  const b = document.createElement("button");
  b.type = "button"; b.textContent = e;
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
  selected = l.id;
  closeNewLabel();
  renderLabels();
};

// 목록 항목의 아이콘을 누르면 바로 위에 뜨는 라벨 선택 창
const picker = $("picker");
function closePicker() { picker.hidden = true; }
function openPicker(anchor, todo) {
  picker.innerHTML = "";
  const choose = (id) => { todo.label = id; save(); closePicker(); render(); };
  for (const l of labels) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip" + (todo.label === l.id ? " on" : "");
    b.textContent = `${l.icon} ${l.name}`;
    b.onclick = () => choose(l.id);
    picker.append(b);
  }
  const none = document.createElement("button");
  none.type = "button";
  none.className = "chip none" + (!todo.label ? " on" : "");
  none.textContent = "라벨 없음";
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
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePicker(); });
window.addEventListener("scroll", closePicker, true);
window.addEventListener("resize", closePicker);

function render() {
  closePicker();
  const list = $("list");
  list.innerHTML = "";
  const shown = todos.filter((t) =>
    filter === "all" ? true : filter === "done" ? t.done : !t.done);

  for (const t of shown) {
    const li = document.createElement("li");
    if (t.done) li.className = "done";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = t.done;
    cb.onchange = () => { t.done = cb.checked; save(); render(); };

    const lab = labelOf(t.label);
    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "badge" + (lab ? "" : " none");
    badge.textContent = lab ? lab.icon : "＋";
    badge.title = lab ? lab.name : "라벨 없음";
    badge.setAttribute("aria-label", "라벨 변경");
    badge.disabled = t.done; // 완료된 할 일은 라벨 변경 불가
    badge.onclick = (e) => { e.stopPropagation(); if (!t.done) openPicker(badge, t); };

    const span = document.createElement("span");
    span.className = "text";
    span.textContent = t.text; // textContent: XSS 방지
    span.ondblclick = () => {
      const inp = document.createElement("input");
      inp.className = "edit"; inp.value = t.text; inp.maxLength = 200;
      let done = false;
      const commit = (ok) => {
        if (done) return; done = true;
        if (ok && inp.value.trim()) { t.text = inp.value.trim(); save(); }
        render();
      };
      inp.onkeydown = (e) => { if (e.key === "Enter") commit(true); if (e.key === "Escape") commit(false); };
      inp.onblur = () => commit(true);
      span.replaceWith(inp); inp.focus(); inp.select();
    };

    const del = document.createElement("button");
    del.className = "del";
    del.textContent = "✕";
    del.setAttribute("aria-label", "삭제");
    del.onclick = () => { todos = todos.filter((x) => x.id !== t.id); save(); render(); };

    li.append(cb, badge, span, del);
    list.append(li);
  }

  $("empty").hidden = shown.length > 0;
  $("count").textContent = `남은 할 일 ${todos.filter((t) => !t.done).length}개`;
  document.querySelectorAll("#filters button").forEach((b) =>
    b.classList.toggle("active", b.dataset.filter === filter));
}

$("form").onsubmit = (e) => {
  e.preventDefault();
  const text = $("input").value.trim();
  if (!text) return;
  todos.unshift({ id: Date.now() + Math.random(), text, done: false, label: selected });
  $("input").value = "";
  save(); render();
};

$("filters").onclick = (e) => {
  if (e.target.dataset.filter) { filter = e.target.dataset.filter; render(); }
};

$("clear").onclick = () => { todos = todos.filter((t) => !t.done); save(); render(); };

renderLabels();
render();

if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  // 새 버전이 활성화되면 한 번만 자동 새로고침 (첫 설치 때는 제외)
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register("sw.js").then((reg) => {
    reg.update();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update(); });
  });
}
