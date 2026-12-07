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

function renderLabels() {
  const box = $("labels");
  box.innerHTML = "";
  for (const l of labels) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip" + (selected === l.id ? " on" : "");
    b.textContent = `${l.icon} ${l.name}`;
    b.onclick = () => { selected = selected === l.id ? null : l.id; renderLabels(); };
    box.append(b);
  }
  const add = document.createElement("button");
  add.type = "button";
  add.className = "chip add";
  add.textContent = "+ 새 라벨";
  add.onclick = () => {
    const icon = (prompt("라벨 아이콘 (이모지 1개)", "⭐") || "").trim();
    if (!icon) return;
    const name = (prompt("라벨 이름", "") || "").trim();
    if (!name) return;
    const l = { id: "c" + Date.now(), icon: [...icon][0], name: name.slice(0, 10) };
    labels.push(l); saveLabels();
    selected = l.id;
    renderLabels();
  };
  box.append(add);
}

function nextLabel(current) {
  // 라벨 없음 → 첫 라벨 → … → 마지막 라벨 → 라벨 없음
  const i = labels.findIndex((l) => l.id === current);
  return i + 1 < labels.length ? labels[i + 1].id : null;
}

function render() {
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
    badge.onclick = () => {
      t.label = t.label ? nextLabel(t.label) : labels[0]?.id ?? null;
      save(); render();
    };

    const span = document.createElement("span");
    span.className = "text";
    span.textContent = t.text; // textContent: XSS 방지
    span.ondblclick = () => {
      const next = prompt("수정", t.text);
      if (next && next.trim()) { t.text = next.trim(); save(); render(); }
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

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
