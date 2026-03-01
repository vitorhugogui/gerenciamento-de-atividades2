/* utils.js - extracted utilities and persistence helpers used by app.js */

export const STORAGE_KEY = "confirma-evento-data-v1";
export const FORGOT_STATE_KEY = "confirma-evento-forgot-state-v1";

export const defaultData = {
  users: [],
  events: [],
  presences: [],
};

export async function tryFetchJson(url, opts = {}) {
  try {
    const res = await fetch(url, opts);
    if (!res.ok) throw new Error("Network error");
    return await res.json();
  } catch (err) {
    throw err;
  }
}

export async function loadData() {
  // Try server first
  try {
    const serverData = await tryFetchJson("/api/data");
    if (serverData && typeof serverData === "object") {
      // Normalize keys to expected client shape if necessary
      return serverData;
    }
  } catch (err) {
    // ignore and fallback
  }

  // Fallback to localStorage
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedDefaults();
    const parsed = JSON.parse(raw);
    return parsed;
  } catch {
    return seedDefaults();
  }
}

export async function saveData(db) {
  // Try to persist to server and ensure we honor non-OK responses
  try {
    const res = await fetch("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(db),
    });
    if (!res.ok) throw new Error("Server rejected save");
    // if server accepted, also update local copy
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    return;
  } catch (err) {
    // fallback: save locally only
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {}
  }
}

export function seedDefaults() {
  const seeded = structuredClone(defaultData);

  seeded.users.push({
    id: "u-org-nando1",
    role: "organizer",
    institution: "Nandotecno",
    institutionPhotoName: null,
    fullName: "Fernando Cruz",
    username: "Nando1",
    email: "nandotecno.soltions@gmail.com",
    birth: "1985-05-16",
    password: "Fer1234@",
  });

  const eventId = "ev-fer-fer-fer-fer";
  seeded.events.push({
    id: eventId,
    organizerId: "u-org-nando1",
    name: "Evento Prefeitura de Santos",
    date: new Date().toISOString().slice(0, 10),
    time: "19:00",
    format: "presencial",
    location: "Prefeitura de Santos - Praça Mauá, nº 10, Santos - São Paulo",
    eventPhotoName: null,
    code: "FER FER FER FER",
    createdAt: new Date().toISOString(),
  });

  seeded.users.push({
    id: "u-part-benicio",
    role: "participant",
    fullName: "Benicio Nascimento",
    username: "Benibeni",
    email: "benicio.nascimento@gmail.com",
    birth: "1985-10-06",
    password: "Ben1234@",
  });

  localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

/* Server-side create helpers (single-resource endpoints) */
export async function createUserOnServer(user) {
  const res = await fetch("/api/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(user),
  });
  if (!res.ok) throw new Error("Failed to create user on server");
  return await res.json();
}

export async function createEventOnServer(ev) {
  const res = await fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ev),
  });
  if (!res.ok) throw new Error("Failed to create event on server");
  return await res.json();
}

export async function createPresenceOnServer(pres) {
  const res = await fetch("/api/presences", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(pres),
  });
  if (!res.ok) throw new Error("Failed to create presence on server");
  return await res.json();
}

/* Forgot state persistence */
export function loadForgotState() {
  try {
    const raw = localStorage.getItem(FORGOT_STATE_KEY);
    if (!raw) {
      return { attempts: 0, lockedUntil: null };
    }
    const parsed = JSON.parse(raw);
    return {
      attempts: typeof parsed.attempts === "number" ? parsed.attempts : 0,
      lockedUntil: parsed.lockedUntil || null,
    };
  } catch {
    return { attempts: 0, lockedUntil: null };
  }
}

export function saveForgotState(state) {
  localStorage.setItem(FORGOT_STATE_KEY, JSON.stringify(state));
}

/* Password generator / validation */
export function generateRandomPassword(length = 10) {
  const letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const numbers = "0123456789";
  const specials = "!@#$%&*?";

  const all = letters + numbers + specials;

  let pwd = "";
  pwd += letters[Math.floor(Math.random() * letters.length)];
  pwd += numbers[Math.floor(Math.random() * numbers.length)];
  pwd += specials[Math.floor(Math.random() * specials.length)];

  for (let i = pwd.length; i < length; i++) {
    pwd += all[Math.floor(Math.random() * all.length)];
  }

  return pwd.split("").sort(() => Math.random() - 0.5).join("");
}

export function isValidPassword(pwd) {
  if (!pwd || pwd.length < 8) return false;
  const hasLetter = /[A-Za-z]/.test(pwd);
  const hasNumber = /\d/.test(pwd);
  const hasSpecial = /[^A-Za-z0-9]/.test(pwd);
  return hasLetter && hasNumber && hasSpecial;
}

/* Event code generation */
export function generateEventCode() {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const digits = "0123456789";
  const randLetters = (n) =>
    Array.from({ length: n }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  const randDigit = () => digits[Math.floor(Math.random() * digits.length)];
  const blocks = [randLetters(3), randLetters(3), randLetters(3), randDigit() + randLetters(2)];
  return blocks.join(" ");
}

/* CPF validators and formatters */
export function isValidCPFRaw(cpf) {
  if (!cpf) return false;
  const onlyNumbers = cpf.replace(/\D/g, "");
  if (onlyNumbers.length !== 11) return false;
  if (/^(\d)\1+$/.test(onlyNumbers)) return false;

  const calc = (t) => {
    let sum = 0;
    for (let i = 0; i < t; i++) sum += parseInt(onlyNumbers.charAt(i)) * (t + 1 - i);
    let d = 11 - (sum % 11);
    return d >= 10 ? 0 : d;
  };
  const dv1 = calc(9);
  const dv2 = calc(10);
  return dv1 === parseInt(onlyNumbers.charAt(9)) && dv2 === parseInt(onlyNumbers.charAt(10));
}

export function unformatCPF(cpf) {
  if (!cpf) return "";
  return String(cpf).replace(/\D/g, "");
}

export function formatCPF(cpf) {
  if (!cpf) return "";
  const digits = String(cpf).replace(/\D/g, "").padStart(0, "0").slice(0, 11);
  const d = digits.slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3-$4");
}

/* Date display helper */
export function formatDateDisplay(isoDate) {
  if (!isoDate) return "";
  if (typeof isoDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, d] = isoDate.split("-");
    return `${d}/${m}/${y}`;
  }
  const dt = new Date(isoDate);
  if (isNaN(dt.getTime())) return String(isoDate);
  const dd = String(dt.getDate()).padStart(2, "0");
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const yyyy = dt.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}           