const API_BASE = "http://localhost:3000";
const SESSION_KEY = "crudtask_session";

const STATUS_ORDER = ["pending", "in progress", "completed"];
const STATUS_LABELS = {
  pending: "Pending",
  "in progress": "In Progress",
  completed: "Completed",
};

const PRIORITY_DOT = {
  Low: "dot--green",
  Medium: "dot--orange",
  High: "dot--red",
};

const STATUS_BADGE = {
  pending: "badge--warn",
  "in progress": "badge--info",
  completed: "badge--ok",
};

const API_HEADERS = { "Content-Type": "application/json" };

const apiFetch = async (path, options = {}) => {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: API_HEADERS,
      ...options,
    });
  } catch (error) {
    throw new Error("NETWORK_ERROR");
  }
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || "API error");
  }
  return response.json();
};

const getSession = () => {
  const raw = localStorage.getItem(SESSION_KEY);
  return raw ? JSON.parse(raw) : null;
};

const setSession = (session) => {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
};

const clearSession = () => {
  localStorage.removeItem(SESSION_KEY);
};

const guardRoute = ({ role }) => {
  const session = getSession();
  if (!session) {
    window.location.href = "index.html";
    return;
  }
  if (role && session.role !== role) {
    window.location.href = session.role === "admin" ? "dashboard.html" : "my-tasks.html";
  }
};

const guardPublic = () => {
  const session = getSession();
  if (!session) return;
  window.location.href = session.role === "admin" ? "dashboard.html" : "my-tasks.html";
};

const bindLogout = () => {
  document.querySelectorAll("[data-logout]").forEach((el) => {
    el.addEventListener("click", (event) => {
      event.preventDefault();
      clearSession();
      window.location.href = "index.html";
    });
  });
};

const parseForm = (form) => {
  const data = new FormData(form);
  return Object.fromEntries(data.entries());
};

const normalizeStatus = (status) => {
  const lowered = String(status || "").toLowerCase();
  if (STATUS_ORDER.includes(lowered)) return lowered;
  return "pending";
};

const nextStatus = (current) => {
  const idx = STATUS_ORDER.indexOf(normalizeStatus(current));
  return STATUS_ORDER[(idx + 1) % STATUS_ORDER.length];
};

const loadUsersMap = async () => {
  const users = await apiFetch("/users");
  return users.reduce((map, user) => {
    map[user.id] = user;
    return map;
  }, {});
};

const listTasks = async (params = {}) => {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/tasks${query ? `?${query}` : ""}`);
};

const createTask = async (task) => apiFetch("/tasks", { method: "POST", body: JSON.stringify(task) });

const updateTask = async (id, task) =>
  apiFetch(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(task) });

const deleteTask = async (id) => apiFetch(`/tasks/${id}`, { method: "DELETE" });

const initLogin = () => {
  guardPublic();
  const form = document.querySelector(".form");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const { email, password } = parseForm(form);
    if (!email || !password) {
      alert("Completa todos los campos.");
      return;
    }
    try {
      const users = await apiFetch(
        `/users?email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}`
      );
      if (!users.length) {
        alert("Credenciales incorrectas.");
        return;
      }
      const user = users[0];
      setSession({
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      });
      window.location.href = user.role === "admin" ? "dashboard.html" : "my-tasks.html";
    } catch (error) {
      alert("No se pudo iniciar sesión.");
    }
  });
};

const initRegister = () => {
  guardPublic();
  const form = document.querySelector(".form");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = parseForm(form);
    const fullName = data["full-name"] || data.fullName || "";
    if (!fullName || !data.email || !data.password) {
      alert("Completa todos los campos.");
      return;
    }
    if (data.password !== data["confirm-password"]) {
      alert("Las contraseñas no coinciden.");
      return;
    }
    try {
      const existing = await apiFetch(`/users?email=${encodeURIComponent(data.email)}`);
      if (existing.length) {
        alert("El correo ya está registrado.");
        return;
      }
      const newUser = await apiFetch("/users", {
        method: "POST",
        body: JSON.stringify({
          fullName,
          email: data.email,
          password: data.password,
          role: "user",
        }),
      });
      setSession({
        id: newUser.id,
        fullName: newUser.fullName,
        email: newUser.email,
        role: newUser.role,
      });
      window.location.href = "my-tasks.html";
    } catch (error) {
      alert("No se pudo registrar.");
    }
  });
};

const renderUserTasks = (tasks, container) => {
  const header = container.querySelector(".table__row--head");
  container.querySelectorAll(".table__row:not(.table__row--head)").forEach((row) => row.remove());

  tasks.forEach((task) => {
    const row = document.createElement("div");
    row.className = "table__row table__row--tasks";
    row.innerHTML = `
      <div><input class="checkbox" type="checkbox" /></div>
      <div>
        <a class="task-link" href="create-task.html?id=${task.id}">
          <div class="task-name">${task.title}</div>
        </a>
        <div class="task-meta">ID: #${task.id} • ${task.dueDate || "No date"}</div>
      </div>
      <div><span class="pill">${task.category || "General"}</span></div>
      <div><span class="dot ${PRIORITY_DOT[task.priority] || "dot--orange"}"></span> ${
      task.priority || "Medium"
    }</div>
      <div>
        <span class="badge ${STATUS_BADGE[task.status] || "badge--warn"}" data-status="${
      task.status
    }" data-task-id="${task.id}">${STATUS_LABELS[task.status] || "Pending"}</span>
        <button class="table-action" data-delete="${task.id}" aria-label="Delete">🗑</button>
      </div>
    `;
    container.appendChild(row);
  });
};

const initMyTasks = async () => {
  guardRoute({ role: "user" });
  bindLogout();
  const session = getSession();
  const table = document.querySelector(".table--tasks");
  if (!table || !session) return;

  const updateUserStats = (tasks) => {
    const total = tasks.length;
    const inProgress = tasks.filter((task) => task.status === "in progress").length;
    const completed = tasks.filter((task) => task.status === "completed").length;
    const pending = tasks.filter((task) => task.status === "pending").length;
    const values = document.querySelectorAll(".stat-card__value");
    if (values[0]) values[0].textContent = total;
    if (values[1]) values[1].textContent = inProgress;
    if (values[2]) values[2].textContent = completed;
    if (values[3]) values[3].textContent = pending;
  };

  const loadTasks = async () => {
    try {
      const tasks = await listTasks({ userId: session.id });
      renderUserTasks(tasks, table);
      updateUserStats(tasks);
    } catch (error) {
      alert("No se pudieron cargar las tareas.");
    }
  };

  await loadTasks();

  table.addEventListener("click", async (event) => {
    const badge = event.target.closest("[data-status]");
    if (!badge) return;
    const taskId = badge.getAttribute("data-task-id");
    const current = badge.getAttribute("data-status");
    const newStatus = nextStatus(current);
    try {
      await updateTask(taskId, { status: newStatus });
      badge.setAttribute("data-status", newStatus);
      badge.className = `badge ${STATUS_BADGE[newStatus] || "badge--warn"}`;
      badge.textContent = STATUS_LABELS[newStatus];
    } catch (error) {
      alert("No se pudo actualizar el estado.");
    }
  });

  table.addEventListener("click", async (event) => {
    const deleteButton = event.target.closest("[data-delete]");
    if (!deleteButton) return;
    const taskId = deleteButton.getAttribute("data-delete");
    if (!confirm("¿Eliminar esta tarea?")) return;
    try {
      await deleteTask(taskId);
      await loadTasks();
    } catch (error) {
      alert("No se pudo eliminar la tarea.");
    }
  });
};

const initCreateTask = async () => {
  guardRoute({ role: "user" });
  bindLogout();
  const session = getSession();
  const form = document.querySelector(".form-grid");
  if (!form || !session) return;

  const params = new URLSearchParams(window.location.search);
  const taskId = params.get("id");
  const titleEl = document.querySelector(".page-title");
  let existingTask = null;

  if (taskId) {
    try {
      const task = await apiFetch(`/tasks/${taskId}`);
      if (task.userId !== session.id) {
        window.location.href = "my-tasks.html";
        return;
      }
      existingTask = task;
      if (titleEl) titleEl.textContent = "Edit Task";
      const titleInput = form.querySelector('input[name="task-title"]');
      const dueInput = form.querySelector('input[name="due-date"]');
      if (titleInput) titleInput.value = task.title || "";
      if (dueInput) dueInput.value = task.dueDate || "";
      const selects = form.querySelectorAll("select");
      if (selects[0]) selects[0].value = task.category || "Mathematics";
      if (selects[1]) selects[1].value = task.priority || "Medium";
      if (selects[2])
        selects[2].value = STATUS_LABELS[task.status] ? STATUS_LABELS[task.status] : "Pending";
      const textarea = form.querySelector("textarea");
      if (textarea) textarea.value = task.description || "";
    } catch (error) {
      alert("No se pudo cargar la tarea.");
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = parseForm(form);
    const payload = {
      title: data["task-title"] || "",
      category: data.category || "General",
      priority: data.priority || "Medium",
      status: normalizeStatus(data.status || "pending"),
      dueDate: data["due-date"] || data.dueDate || "",
      description: data.description || "",
      userId: session.id,
      createdAt: existingTask?.createdAt || new Date().toISOString(),
    };
    if (!payload.title.trim()) {
      alert("El título es obligatorio.");
      return;
    }
    try {
      if (taskId) {
        await updateTask(taskId, payload);
      } else {
        await createTask(payload);
      }
      window.location.href = "my-tasks.html";
    } catch (error) {
      alert("No se pudo guardar la tarea.");
    }
  });
};

const renderAdminTasks = (tasks, usersMap, table) => {
  table.querySelectorAll(".table__row:not(.table__row--head)").forEach((row) => row.remove());
  tasks.forEach((task) => {
    const assignee = usersMap[task.userId]?.fullName || "Unknown";
    const row = document.createElement("div");
    row.className = "table__row";
    row.innerHTML = `
      <div>${task.title}</div>
      <div class="assignee">
        <span class="avatar">${assignee
          .split(" ")
          .slice(0, 2)
          .map((name) => name[0])
          .join("")}</span>
        ${assignee}
      </div>
      <div><span class="badge ${STATUS_BADGE[task.status] || "badge--warn"}" data-status="${
      task.status
    }" data-task-id="${task.id}">${STATUS_LABELS[task.status] || "Pending"}</span></div>
      <div><span class="dot ${PRIORITY_DOT[task.priority] || "dot--orange"}"></span> ${
      task.priority || "Medium"
    }</div>
      <div>${task.dueDate || "-"}</div>
      <div class="actions">
        <button class="table-action" data-edit="${task.id}" aria-label="Edit">✎</button>
        <button class="table-action" data-delete="${task.id}" aria-label="Delete">🗑</button>
      </div>
    `;
    table.appendChild(row);
  });
};

const updateAdminStats = (tasks) => {
  const total = tasks.length;
  const completed = tasks.filter((task) => task.status === "completed").length;
  const pending = tasks.filter((task) => task.status === "pending").length;
  const progress = total ? Math.round((completed / total) * 100) : 0;

  const statValues = document.querySelectorAll(".stat__value");
  if (statValues[0]) statValues[0].textContent = total;
  if (statValues[1]) statValues[1].textContent = completed;
  if (statValues[2]) statValues[2].textContent = pending;
  if (statValues[3]) statValues[3].textContent = `${progress}%`;
};

const renderAdminError = (table, message) => {
  table.querySelectorAll(".table__row:not(.table__row--head)").forEach((row) => row.remove());
  const row = document.createElement("div");
  row.className = "table__row";
  row.textContent = message;
  table.appendChild(row);
};

const initDashboard = async () => {
  guardRoute({ role: "admin" });
  bindLogout();
  const table = document.querySelector(".table");
  const tabs = document.querySelectorAll(".tabs .tab[data-filter]");
  if (!table) return;

  let allTasks = [];
  let usersMap = {};
  let activeFilter = "all";

  const renderFilteredTasks = () => {
    const filtered =
      activeFilter === "all"
        ? allTasks
        : allTasks.filter((task) => task.status === activeFilter);
    renderAdminTasks(filtered, usersMap, table);
  };

  const loadDashboard = async () => {
    try {
      const [tasks, users] = await Promise.all([listTasks(), loadUsersMap()]);
      allTasks = tasks;
      usersMap = users;
      updateAdminStats(tasks);
      renderFilteredTasks();
    } catch (error) {
      const message =
        error.message === "NETWORK_ERROR"
          ? "No se pudo conectar con JSON Server. Ejecuta: npx json-server --watch data/db.json --port 3000"
          : "No se pudieron cargar las tareas.";
      renderAdminError(table, message);
    }
  };

  await loadDashboard();

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((btn) => btn.classList.remove("tab--active"));
      tab.classList.add("tab--active");
      activeFilter = tab.getAttribute("data-filter") || "all";
      renderFilteredTasks();
    });
  });

  table.addEventListener("click", async (event) => {
    const statusBadge = event.target.closest("[data-status]");
    if (statusBadge) {
      const taskId = statusBadge.getAttribute("data-task-id");
      const current = statusBadge.getAttribute("data-status");
      const newStatus = nextStatus(current);
      try {
        await updateTask(taskId, { status: newStatus });
        await loadDashboard();
      } catch (error) {
        alert("No se pudo actualizar el estado.");
      }
      return;
    }

    const editButton = event.target.closest("[data-edit]");
    if (editButton) {
      const taskId = editButton.getAttribute("data-edit");
      const newTitle = prompt("Nuevo título de la tarea:");
      if (!newTitle) return;
      const newStatusInput = prompt("Estado: pending, in progress, completed");
      const newStatus = newStatusInput ? normalizeStatus(newStatusInput) : undefined;
      const newPriority = prompt("Prioridad: Low, Medium, High");
      const newDueDate = prompt("Nueva fecha (YYYY-MM-DD):");
      const updatePayload = {
        title: newTitle,
      };
      if (newStatus) updatePayload.status = newStatus;
      if (newPriority) updatePayload.priority = newPriority;
      if (newDueDate) updatePayload.dueDate = newDueDate;
      try {
        await updateTask(taskId, updatePayload);
        await loadDashboard();
      } catch (error) {
        alert("No se pudo editar la tarea.");
      }
      return;
    }

    const deleteButton = event.target.closest("[data-delete]");
    if (deleteButton) {
      const taskId = deleteButton.getAttribute("data-delete");
      if (!confirm("¿Eliminar esta tarea?")) return;
      try {
        await deleteTask(taskId);
        await loadDashboard();
      } catch (error) {
        alert("No se pudo eliminar la tarea.");
      }
    }
  });
};

const initProfile = () => {
  guardRoute({});
  bindLogout();
  const session = getSession();
  if (!session) return;
  document.querySelectorAll("[data-profile-name]").forEach((el) => {
    el.textContent = session.fullName;
  });
  document.querySelectorAll("[data-profile-email]").forEach((el) => {
    el.textContent = session.email;
  });
};

const setSessionUI = () => {
  const session = getSession();
  if (!session) return;
  document.querySelectorAll("[data-session-name]").forEach((el) => {
    el.textContent = session.fullName;
  });
};

const initView = () => {
  const view = document.body.getAttribute("data-view");
  setSessionUI();
  switch (view) {
    case "login":
      initLogin();
      break;
    case "register":
      initRegister();
      break;
    case "my-tasks":
      initMyTasks();
      break;
    case "create-task":
      initCreateTask();
      break;
    case "dashboard":
      initDashboard();
      break;
    case "profile":
      initProfile();
      break;
    default:
      break;
  }
};

document.addEventListener("DOMContentLoaded", initView);
