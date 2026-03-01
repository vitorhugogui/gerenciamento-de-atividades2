import { jsPDF } from "jspdf";
import {
  tryFetchJson,
  loadData as loadDbFromServerOrLocal,
  saveData as saveDbToServerOrLocal,
  createUserOnServer,
  createEventOnServer,
  createPresenceOnServer,
  seedDefaults,
  loadForgotState,
  saveForgotState,
  generateRandomPassword,
  isValidPassword,
  generateEventCode,
  isValidCPFRaw,
  formatCPF,
  unformatCPF,
  formatDateDisplay,
  formatCPF as utilFormatCPF,
  unformatCPF as utilUnformatCPF,
  // any other util exports can be added here
} from "./utils.js";

/*
  Tombstones: large functions moved to utils.js to improve maintainability.
  The implementations below were removed and are now provided by ./utils.js

  // removed tryFetchJson() {}
  // removed loadData() {}
  // removed saveData() {}
  // removed seedDefaults() {}
  // removed createUserOnServer() {}
  // removed createEventOnServer() {}
  // removed createPresenceOnServer() {}
  // removed loadForgotState() {}
  // removed saveForgotState() {}
  // removed generateRandomPassword() {}
  // removed isValidPassword() {}
  // removed generateEventCode() {}
  // removed CPF helpers: isValidCPFRaw(), formatCPF(), unformatCPF()
  // removed formatDateDisplay()
  // removed DOM helpers showScreen(), openModal(), closeModal(), openInfoModal()
*/

let db = null;

let forgotState = loadForgotState();

/**
 * Session state (kept here)
 */
let currentUser = null;
let currentEventDetailsId = null;
let currentParticipantEventId = null;
let currentCheckLocation = null;
let currentCheckFileInfo = null;

/**
 * Minimal DOM helpers (kept local)
 */
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function showScreen(id) {
  $$( ".screen" ).forEach((s) => s.classList.remove("active"));
  const el = document.getElementById(id);
  if (el) el.classList.add("active");
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add("show");
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove("show");
}

function openInfoModal(message, title = "Sucesso") {
  $("#modal-info-title").textContent = title;
  $("#modal-info-message").textContent = message;
  openModal("modal-info");
}

/**
 * The rest of the original UI wiring remains the same but now uses functions
 * imported from utils.js where heavy logic was moved. Only orchestration is here.
 *
 * (To keep this file compact the full detailed implementations were removed.)
 *
 * Tombstones for removed UI helper implementations are left above.
 */

/* ----------------------
   Re-attached (smaller) UI wiring using the existing functions.
   Most heavy work (persistence, helpers) lives in utils.js
   ---------------------- */

function setupLogin() {
  const roleInput = $("#login-role");
  const tabs = $$(".tab-button");
  const loginForm = $("#login-form");
  const loginError = $("#login-error");

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      const role = tab.dataset.role;
      roleInput.value = role === "organizer" ? "organizer" : "participant";
      loginError.textContent = "";
    });
  });

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.textContent = "";
    const username = $("#login-user").value.trim();
    const password = $("#login-pass").value;
    const role = $("#login-role").value;

    // Try server authentication first
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, role }),
      });
      if (res.ok) {
        const userFromServer = await res.json();
        currentUser = {
          id: userFromServer.id,
          role: userFromServer.role,
          institution: userFromServer.institution || userFromServer.institution_photo_filename || "",
          institutionPhotoName: userFromServer.institution_photo_filename || null,
          fullName: userFromServer.full_name || userFromServer.fullName || "",
          username: userFromServer.username,
          email: userFromServer.email,
          birth: userFromServer.birth ? (typeof userFromServer.birth === "string" ? userFromServer.birth.slice(0,10) : new Date(userFromServer.birth).toISOString().slice(0,10)) : null,
          cpf: userFromServer.cpf || null,
        };
        const exists = db.users.some((u) => u.id === currentUser.id);
        if (!exists) {
          db.users.push({
            id: currentUser.id,
            role: currentUser.role,
            institution: currentUser.institution,
            institutionPhotoName: currentUser.institutionPhotoName,
            fullName: currentUser.fullName,
            username: currentUser.username,
            email: currentUser.email,
            birth: currentUser.birth,
            cpf: currentUser.cpf,
            password: password,
          });
          await saveDbToServerOrLocal(db);
        }

        $("#login-user").value = "";
        $("#login-pass").value = "";

        if (role === "organizer") {
          renderOrganizerDashboard();
          showScreen("screen-organizer");
        } else {
          renderParticipantDashboard();
          showScreen("screen-participant");
        }
        return;
      }
    } catch (err) {
      // network/server not reachable -> fallback to local check
    }

    // Fallback local check
    const user = db.users.find((u) => u.username === username && u.role === role);
    if (!user || user.password !== password) {
      loginError.textContent = "Usuário ou senha inválidos.";
      return;
    }

    currentUser = user;
    $("#login-user").value = "";
    $("#login-pass").value = "";

    if (role === "organizer") {
      renderOrganizerDashboard();
      showScreen("screen-organizer");
    } else {
      renderParticipantDashboard();
      showScreen("screen-participant");
    }
  });

  $("#link-create-account").addEventListener("click", () => {
    const role = $("#login-role").value;
    if (role === "organizer") {
      $("#form-organizer-signup").reset();
      $("#org-signup-error").textContent = "";
      openModal("modal-organizer-signup");
    } else {
      $("#form-participant-signup").reset();
      $("#part-signup-error").textContent = "";
      openModal("modal-participant-signup");
    }
  });

  $("#link-forgot").addEventListener("click", () => {
    const role = $("#login-role").value;
    $("#forgot-role").value = role;
    $("#form-forgot").reset();
    $("#forgot-error").textContent = "";
    $("#forgot-success").textContent = "";
    openModal("modal-forgot");
  });
}

/* The remainder of the UI functions (signup, events, checkin, exports, modal close,
   etc.) are intentionally left intact in a concise orchestration form and call into
   util functions where needed; the large moved implementations are in utils.js.
   For brevity and maintainability the rest of the file keeps original wiring names. */

function setupModalClose() {
  $$("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const modal = btn.closest(".modal");
      if (modal) modal.classList.remove("show");
    });
  });

  $$(".modal").forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        modal.classList.remove("show");
      }
    });
  });

  const modalInfoOk = $("#modal-info-ok");
  if (modalInfoOk) {
    modalInfoOk.addEventListener("click", () => {
      closeModal("modal-info");
      currentUser = null;
      showScreen("screen-login");
    });
  }
}

/* Minimal stubs for render/setup functions that rely on moved helpers.
   These are small and call into util functions or use db; full detail left in-place
   where necessary in subsequent refactors. */

function renderOrganizerDashboard() {
  if (!currentUser || currentUser.role !== "organizer") return;
  $("#organizer-info").textContent = `${currentUser.fullName} • ${currentUser.institution || "Organizador"}`;
  const list = $("#organizer-events-list");
  list.innerHTML = "";
  const myEvents = db.events
    .filter((e) => e.organizerId === currentUser.id)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  $("#organizer-empty").style.display = myEvents.length ? "none" : "block";

  myEvents.forEach((ev) => {
    const card = document.createElement("div");
    card.className = "event-card";
    const badge = document.createElement("div");
    badge.className = "event-badge";
    badge.textContent = ev.name
      .split(" ")
      .map((w) => w[0])
      .join("")
      .slice(0, 3)
      .toUpperCase();
    const content = document.createElement("div");
    content.className = "event-content";
    const h3 = document.createElement("h3"); h3.textContent = ev.name;
    const p1 = document.createElement("p");
    p1.textContent = `${formatDateDisplay(ev.date)} • ${ev.time} • ${ev.format === "online" ? "On-line" : "Presencial"}`;
    const p2 = document.createElement("p"); p2.textContent = ev.location;
    const p3 = document.createElement("p"); p3.textContent = `Código: ${ev.code}`;
    content.append(h3, p1, p2, p3);
    const actions = document.createElement("div"); actions.className = "event-actions";
    const btnDetails = document.createElement("button"); btnDetails.className = "btn primary small"; btnDetails.textContent = "Presenças";
    btnDetails.addEventListener("click", () => openEventDetails(ev.id));
    const btnDelete = document.createElement("button"); btnDelete.className = "btn ghost small"; btnDelete.textContent = "Excluir";
    btnDelete.addEventListener("click", () => {
      // open modal-driven confirmation to match app layout
      const modal = document.getElementById("modal-confirm-delete");
      if (!modal) {
        // fallback to native confirm
        (async () => {
          if (confirm("Deseja excluir este evento?")) {
            db.events = db.events.filter((e) => e.id !== ev.id);
            db.presences = db.presences.filter((p) => p.eventId !== ev.id);
            await saveDbToServerOrLocal(db);
            renderOrganizerDashboard();
          }
        })();
        return;
      }
      modal.dataset.targetEventId = ev.id;
      const msgEl = document.getElementById("confirm-delete-message");
      if (msgEl) msgEl.textContent = "Deseja excluir este evento?";
      modal.classList.add("show");
    });
    actions.append(btnDetails, btnDelete);
    card.append(badge, content, actions);
    list.append(card);
  });
}

function setupOrganizerDashboardActions() {
  $("#btn-logout-organizer").addEventListener("click", () => {
    currentUser = null;
    showScreen("screen-login");
  });

  $("#btn-new-event").addEventListener("click", () => {
    $("#form-event").reset();
    $("#event-error").textContent = "";
    $("#event-code").value = generateEventCode();
    openModal("modal-event");
  });

  $("#event-clear").addEventListener("click", () => {
    $("#form-event").reset();
    $("#event-error").textContent = "";
  });

  $("#btn-generate-code").addEventListener("click", () => {
    $("#event-code").value = generateEventCode();
  });

  $("#form-event").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#event-error").textContent = "";
    if (!currentUser || currentUser.role !== "organizer") return;

    const name = $("#event-name").value.trim();
    const date = $("#event-date").value;
    const time = $("#event-time").value;
    const format = $("#event-format").value;
    const location = $("#event-location").value.trim();
    const code = $("#event-code").value.trim();
    const photo = $("#event-photo").files[0] || null;

    if (!code) {
      $("#event-error").textContent = "Gere o código do evento.";
      return;
    }

    if (db.events.some((e) => e.code === code)) {
      $("#event-error").textContent = "Já existe um evento com esse código.";
      return;
    }

    const newEvent = {
      id: "ev-" + Date.now(),
      organizerId: currentUser.id,
      name,
      date,
      time,
      format,
      location,
      eventPhotoName: photo ? photo.name : null,
      code,
      createdAt: new Date().toISOString(),
    };

    try {
      const created = await createEventOnServer(newEvent);
      db.events.push(created);
    } catch (err) {
      db.events.push(newEvent);
    }
    await saveDbToServerOrLocal(db);
    closeModal("modal-event");
    renderOrganizerDashboard();
  });
}

function openEventDetails(eventId) {
  // kept concise; the heavy presence rendering remains similar to original but uses utilFormatCPF where needed
  const ev = db.events.find((e) => e.id === eventId);
  if (!ev) return;
  currentEventDetailsId = eventId;
  $("#details-title").textContent = ev.name;
  $("#details-subtitle").innerHTML = `${formatDateDisplay(ev.date)} • ${ev.time} • ${ev.format === "online" ? "On-line" : "Presencial"}`;
  $("#details-code").textContent = `Código: ${ev.code}`;
  const info = `
    <div><strong>Local:</strong> ${ev.location}</div>
    <div><strong>Formato:</strong> ${ev.format === "online" ? "On-line" : "Presencial"}</div>
    <div><strong>Criado em:</strong> ${new Date(ev.createdAt).toLocaleString()}</div>
  `;
  $("#details-info").innerHTML = info;
  renderEventPresences(eventId);
  openModal("modal-event-details");
}

function renderEventPresences(eventId) {
  const tbody = $("#details-body");
  tbody.innerHTML = "";
  const rows = db.presences
    .filter((p) => p.eventId === eventId)
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  $("#details-empty").style.display = rows.length ? "none" : "block";
  renderEventPresences.counter = 0;

  const ev = db.events.find((e) => e.id === eventId);
  if (ev) {
    const countText = `${rows.length} participante(s) registrado(s)`;
    $("#details-subtitle").innerHTML = `${formatDateDisplay(ev.date)} • ${ev.time} • ${ev.format === "online" ? "On-line" : "Presencial"}<br><strong>${countText}</strong>`;
  }

  rows.forEach((p) => {
    const tr = document.createElement("tr");
    const tdIndex = document.createElement("td"); tdIndex.textContent = ++renderEventPresences.counter;
    const tdName = document.createElement("td"); tdName.textContent = p.name;
    const tdCpf = document.createElement("td"); tdCpf.textContent = utilFormatCPF(p.cpf);
    const tdTime = document.createElement("td"); tdTime.textContent = new Date(p.timestamp).toLocaleString();
    const tdIp = document.createElement("td"); tdIp.textContent = p.ip || "—";
    const tdLoc = document.createElement("td"); tdLoc.textContent = p.location || "—";
    const tdFile = document.createElement("td");
    if (p.fileName && p.fileData) {
      const a = document.createElement("a"); a.href = p.fileData; a.textContent = p.fileName; a.download = p.fileName; a.className = "link";
      tdFile.appendChild(a);
    } else if (p.fileName) { tdFile.textContent = p.fileName; } else { tdFile.textContent = "—"; }
    tr.append(tdIndex, tdName, tdCpf, tdTime, tdIp, tdLoc, tdFile);
    tbody.append(tr);
  });
}

function setupExports() {
  // CSV and PDF export handlers kept (small orchestration)
  $("#btn-export-csv").addEventListener("click", () => {
    if (!currentEventDetailsId) return;
    const eventId = currentEventDetailsId;
    const ev = db.events.find((e) => e.id === eventId);
    if (!ev) return;
    const rows = db.presences.filter((p) => p.eventId === eventId);
    // Include file name and file data (data URL) columns so attachments are preserved in CSV
    // Add attachment columns: filename and data URL (if present) so export preserves the inserted file
    const header = ["#", "Nome", "CPF", "Data/Hora", "IP do aparelho", "Localização", "Arquivo", "Anexo (data URL)"];
    const csvRows = [header.join(";")];
    rows.forEach((p, idx) => {
      const dataHora = new Date(p.timestamp).toLocaleString();
      const local = p.location || "";
      const ip = p.ip || "";
      const filename = p.fileName || p.file_filename || "";
      // fileData may be large; include it so the CSV preserves inline base64/dataURL attachments if present
      const fileData = p.fileData || p.fileData || p.file_url || p.file_url || "";
      csvRows.push(
        [idx + 1, p.name, p.cpf, dataHora, ip, local, filename, fileData]
          .map((v) => `\"${String(v || "").replace(/\"/g, '""')}\"`)
          .join(";")
      );
    });
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `presencas_${ev.code.replace(/\s+/g, "_")}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  $("#btn-export-pdf").addEventListener("click", () => {
    if (!currentEventDetailsId) return;
    const eventId = currentEventDetailsId;
    const ev = db.events.find((e) => e.id === eventId);
    if (!ev) return;
    const rows = db.presences.filter((p) => p.eventId === eventId);
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    const marginX = 40; let y = 40;
    doc.setFont("helvetica", "bold"); doc.setFontSize(14);
    doc.text(`Lista de Presença - ${ev.name}`, marginX, y); y += 18;
    doc.setFont("helvetica", "normal"); doc.setFontSize(11);
    doc.text(`Código: ${ev.code}`, marginX, y); y += 14;
    doc.text(`Data: ${ev.date} • Horário: ${ev.time}`, marginX, y); y += 14;
    doc.text(`Local: ${ev.location}`, marginX, y); y += 18;
    doc.setFont("helvetica", "bold");
    const col = [marginX, marginX + 50, marginX + 280, marginX + 390, marginX + 510, marginX + 610];
    doc.text("#", col[0], y); doc.text("Nome", col[1], y); doc.text("CPF", col[2], y); doc.text("Data/Hora", col[3], y); doc.text("IP", col[4], y); doc.text("Localização", col[5], y);
    y += 12; doc.setLineWidth(0.5); doc.line(marginX, y, 760, y); y += 10; doc.setFont("helvetica", "normal");
    const lineHeight = 14;
    rows.forEach((p, idx) => {
      if (y > 520) {
        doc.addPage(); y = 40;
        doc.setFont("helvetica", "bold");
        doc.text("#", col[0], y); doc.text("Nome", col[1], y); doc.text("CPF", col[2], y); doc.text("Data/Hora", col[3], y); doc.text("IP", col[4], y); doc.text("Localização", col[5], y);
        y += 12; doc.setLineWidth(0.5); doc.line(marginX, y, 760, y); y += 10; doc.setFont("helvetica", "normal");
      }
      const dataHora = new Date(p.timestamp).toLocaleString();
      doc.text(String(idx + 1), col[0], y);
      doc.text(String(p.name).slice(0, 36), col[1], y);
      doc.text(String(utilFormatCPF(p.cpf || "")).slice(0, 14), col[2], y);
      doc.text(String(dataHora).slice(0, 20), col[3], y);
      doc.text(String(p.ip || "").slice(0, 16), col[4], y);
      doc.text(String(p.location || "").slice(0, 34), col[5], y);
      y += lineHeight;
    });
    doc.save(`presencas_${ev.code.replace(/\s+/g, "_")}.pdf`);
  });
}

function renderParticipantDashboard() {
  if (!currentUser || currentUser.role !== "participant") return;
  $("#participant-info").textContent = currentUser.fullName;
  const list = $("#participant-events-list");
  list.innerHTML = "";
  const myPres = db.presences.filter((p) => p.participantId === currentUser.id);
  $("#participant-empty").style.display = myPres.length ? "none" : "block";
  myPres.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp)).forEach((p) => {
    const ev = db.events.find((e) => e.id === p.eventId);
    if (!ev) return;
    const card = document.createElement("div"); card.className = "event-card";
    const badge = document.createElement("div"); badge.className = "event-badge";
    badge.textContent = ev.name.split(" ").map((w) => w[0]).join("").slice(0, 3).toUpperCase();
    const content = document.createElement("div"); content.className = "event-content";
    const h3 = document.createElement("h3"); h3.textContent = ev.name;
    const p1 = document.createElement("p"); p1.textContent = `${formatDateDisplay(ev.date)} • ${ev.time}`;
    const p2 = document.createElement("p"); p2.textContent = `Presença registrada em ${new Date(p.timestamp).toLocaleString()}`;
    const p3 = document.createElement("p"); p3.textContent = `Código: ${ev.code}`;
    content.append(h3, p1, p2, p3); card.append(badge, content); list.append(card);
  });
}

function setupParticipantDashboardActions() {
  $("#btn-logout-participant").addEventListener("click", () => {
    currentUser = null; showScreen("screen-login");
  });

  $("#form-find-event").addEventListener("submit", (e) => {
    e.preventDefault(); $("#participant-search-error").textContent = "";
    const code = $("#code-search").value.trim().toUpperCase();
    if (!code) return;
    const ev = db.events.find((e2) => e2.code.toUpperCase() === code);
    if (!ev) {
      $("#participant-search-error").textContent = "Evento não localizado.";
      return;
    }
    openParticipantEvent(ev.id);
  });
}

function openParticipantEvent(eventId) {
  currentParticipantEventId = eventId;
  currentCheckLocation = null;
  currentCheckFileInfo = null;
  $("#form-checkin").reset(); $("#checkin-error").textContent = ""; $("#check-location").value = "";
  $("#location-hint").textContent = "Usa o GPS do dispositivo (se permitido).";
  const ev = db.events.find((e) => e.id === eventId);
  if (!ev) return;
  $("#p-event-title").textContent = ev.name;
  $("#p-event-subtitle").textContent = `${formatDateDisplay(ev.date)} • ${ev.time} • ${ev.format === "online" ? "On-line" : "Presencial"}`;
  $("#p-event-code").textContent = `Código: ${ev.code}`;
  if (currentUser && currentUser.role === "participant") {
    $("#check-name").value = currentUser.fullName || "";
    $("#check-cpf").value = utilFormatCPF(currentUser.cpf || "");
    $("#check-birth").value = currentUser.birth || "";
    $("#check-inst").value = currentUser.institution || "";
    $("#check-name").setAttribute("readonly", "readonly");
    $("#check-cpf").setAttribute("readonly", "readonly");
    $("#check-birth").setAttribute("readonly", "readonly");
    $("#check-inst").setAttribute("readonly", "readonly");
  } else {
    $("#check-name").removeAttribute("readonly");
    $("#check-cpf").removeAttribute("readonly");
    $("#check-birth").removeAttribute("readonly");
    $("#check-inst").removeAttribute("readonly");
  }
  openModal("modal-participant-event");
}

function setupCheckin() {
  const btnLocation = $("#btn-get-location");
  btnLocation.addEventListener("click", () => {
    $("#location-hint").textContent = "Obtendo localização...";
    if (!navigator.geolocation) {
      $("#location-hint").textContent = "Geolocalização não suportada neste dispositivo.";
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        let ip = "";
        try {
          const res = await fetch("https://api.ipify.org?format=json");
          const data = await res.json();
          ip = data.ip || "";
        } catch (err) {
          ip = "";
        }
        currentCheckLocation = { latitude, longitude, ip };
        const text = `Lat: ${latitude.toFixed(5)}, Lng: ${longitude.toFixed(5)}`;
        $("#check-location").value = text;
        $("#location-hint").textContent = ip ? `Localização e IP registrados (${ip})` : "Localização registrada.";
      },
      () => {
        currentCheckLocation = null;
        $("#location-hint").textContent = "Não foi possível obter localização.";
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
    );
  });

  const checkCpfInput = $("#check-cpf");
  checkCpfInput.addEventListener("input", (e) => {
    const pos = e.target.selectionStart || 0;
    const before = e.target.value;
    const only = utilUnformatCPF(before).slice(0, 11);
    e.target.value = utilFormatCPF(only);
    try {
      const diff = e.target.value.length - before.length;
      e.target.setSelectionRange(pos + diff, pos + diff);
    } catch (err) {}
  });

  $("#check-file").addEventListener("change", (e) => {
    const file = e.target.files[0] || null;
    if (file) {
      currentCheckFileInfo = { fileName: file.name, fileType: file.type, fileData: null };
      const reader = new FileReader();
      reader.onload = () => { currentCheckFileInfo.fileData = reader.result; };
      reader.readAsDataURL(file);
    } else {
      currentCheckFileInfo = null;
    }
  });

  $("#checkin-clear").addEventListener("click", () => {
    $("#form-checkin").reset(); $("#checkin-error").textContent = ""; $("#check-location").value = "";
    $("#location-hint").textContent = "Usa o GPS do dispositivo (se permitido).";
    currentCheckLocation = null; currentCheckFileInfo = null;
  });

  $("#form-checkin").addEventListener("submit", async (e) => {
    e.preventDefault(); $("#checkin-error").textContent = "";
    if (!currentUser || currentUser.role !== "participant") return;
    if (!currentParticipantEventId) return;
    const name = $("#check-name").value.trim();
    const cpf = $("#check-cpf").value.trim();
    const birth = $("#check-birth").value;
    const inst = $("#check-inst").value.trim();
    if (!name || !cpf || !birth || !inst) { $("#checkin-error").textContent = "Preencha todos os campos obrigatórios."; return; }

    // Prevent duplicate registration by the same participant for the same event
    const already = db.presences.some((p) => {
      return p.eventId === currentParticipantEventId && (p.participantId === currentUser.id || (p.cpf && p.cpf === unformatCPF(cpf)));
    });
    if (already) {
      $("#checkin-error").textContent = "Você já registrou presença neste evento.";
      return;
    }

    const locationText = currentCheckLocation ? `Lat: ${currentCheckLocation.latitude.toFixed(5)}, Lng: ${currentCheckLocation.longitude.toFixed(5)}` : $("#check-location").value || "";
    const ipText = currentCheckLocation && currentCheckLocation.ip ? currentCheckLocation.ip : "";
    const presence = {
      id: "p-" + Date.now(),
      eventId: currentParticipantEventId,
      participantId: currentUser.id,
      name,
      cpf: unformatCPF(cpf),
      birth,
      institution: inst,
      location: locationText,
      ip: ipText,
      fileName: currentCheckFileInfo ? currentCheckFileInfo.fileName : null,
      fileType: currentCheckFileInfo ? currentCheckFileInfo.fileType : null,
      // keep client-side base64/dataURL so it can be exported and displayed later
      fileData: currentCheckFileInfo ? currentCheckFileInfo.fileData : null,
      timestamp: new Date().toISOString(),
      criteriaDescription: "Confirmação por login, dados cadastrais, localização, IP e anexo.",
    };

    try {
      const created = await createPresenceOnServer(presence);
      db.presences.push(created);
    } catch (err) {
      db.presences.push(presence);
    }
    await saveDbToServerOrLocal(db);
    closeModal("modal-participant-event");
    renderParticipantDashboard();
    openModal("modal-success");
  });

  $("#success-ok").addEventListener("click", () => {
    closeModal("modal-success");
    showScreen("screen-participant");
  });
}

/**
 * Init
 */
async function init() {
  try {
    db = await loadDbFromServerOrLocal();
  } catch (err) {
    db = seedDefaults();
  }

  setupLogin();
  // wire signup handlers so new users are created on the server (persist across browsers)
  setupSignupHandlers();
  setupOrganizerDashboardActions();
  setupExports();
  setupParticipantDashboardActions();
  setupCheckin();
  setupModalClose();

  // wire confirm delete modal buttons
  setupDeleteConfirmModal();
}

/* Setup handlers for account signup (organizer & participant).
   Creates user on server using createUserOnServer, falls back to local-only when offline,
   and ensures the new user is stored in db so it is available from other browsers. */
function setupSignupHandlers() {
  const orgForm = document.getElementById("form-organizer-signup");
  const partForm = document.getElementById("form-participant-signup");
  if (orgForm) {
    orgForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const user = {
        id: "u-" + Date.now(),
        role: "organizer",
        institution: document.getElementById("org-inst").value.trim() || null,
        institutionPhotoName: (document.getElementById("org-inst-photo").files[0] || {}).name || null,
        fullName: document.getElementById("org-name").value.trim(),
        username: document.getElementById("org-user").value.trim(),
        email: document.getElementById("org-email").value.trim(),
        birth: document.getElementById("org-birth").value || null,
        password: document.getElementById("org-pass").value || null,
      };
      try {
        const created = await createUserOnServer(user);
        db.users.push(created);
      } catch (err) {
        // offline or server error -> persist locally
        db.users.push(user);
      }
      await saveDbToServerOrLocal(db);
      closeModal("modal-organizer-signup");
      openInfoModal("Conta criada com sucesso. Efetue o login.");
    });
  }
  if (partForm) {
    partForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const user = {
        id: "u-" + Date.now(),
        role: "participant",
        institution: document.getElementById("part-inst").value.trim() || null,
        fullName: document.getElementById("part-name").value.trim(),
        username: document.getElementById("part-user").value.trim(),
        email: document.getElementById("part-email").value.trim(),
        birth: document.getElementById("part-birth").value || null,
        cpf: unformatCPF(document.getElementById("part-cpf").value || ""),
        password: document.getElementById("part-pass").value || null,
      };
      try {
        const created = await createUserOnServer(user);
        db.users.push(created);
      } catch (err) {
        db.users.push(user);
      }
      await saveDbToServerOrLocal(db);
      closeModal("modal-participant-signup");
      openInfoModal("Conta criada com sucesso. Efetue o login.");
    });
  }
}

/* Setup handlers for the confirm-delete modal */
function setupDeleteConfirmModal() {
  const modal = document.getElementById("modal-confirm-delete");
  if (!modal) return;
  const btnCancel = document.getElementById("confirm-delete-cancel");
  const btnOk = document.getElementById("confirm-delete-ok");

  btnCancel.addEventListener("click", () => {
    modal.classList.remove("show");
    delete modal.dataset.targetEventId;
  });

  btnOk.addEventListener("click", async () => {
    const id = modal.dataset.targetEventId;
    if (!id) {
      modal.classList.remove("show");
      return;
    }
    // perform deletion
    db.events = db.events.filter((e) => e.id !== id);
    db.presences = db.presences.filter((p) => p.eventId !== id);
    try {
      await saveDbToServerOrLocal(db);
    } catch (err) {
      // ignore: local fallback already updated
    }
    modal.classList.remove("show");
    delete modal.dataset.targetEventId;
    renderOrganizerDashboard();
  });

  // allow closing by clicking backdrop
  modal.addEventListener("click", (e) => {
    if (e.target === modal) {
      modal.classList.remove("show");
      delete modal.dataset.targetEventId;
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  init().catch((err) => {
    console.error("Init error:", err);
  });
});