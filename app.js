
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";

import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  collection,
  addDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  getDocs,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

import { firebaseConfig } from "./firebase-config.js";

const $ = id => document.getElementById(id);

let auth, db, user, ownerId;
let isOwner = false;
let mode = "login";
let stopRead = null;
let stopMembers = null;
let records = [];

// Show messages
function say(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");

  clearTimeout(say.timer);

  say.timer = setTimeout(() => {
    $("toast").classList.remove("show");
  }, 3000);
}

// Handle errors
function err(e) {
  console.error(e);

  const messages = {
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/email-already-in-use": "This email already has an account.",
    "auth/weak-password": "Use at least 8 characters.",
    "permission-denied": "Access denied. Check sharing permissions."
  };

  say(messages[e.code] || e.message || "Something went wrong.");
}

// BP category
function category(s, d) {
  if (s >= 180 || d >= 120) {
    return ["Severely high — recheck and seek urgent guidance", "red"];
  }

  if (s >= 140 || d >= 90) {
    return ["High BP range (Stage 2)", "red"];
  }

  if (s >= 130 || d >= 80) {
    return ["High BP range (Stage 1)", "amber"];
  }

  if (s >= 120 && d < 80) {
    return ["Elevated BP range", "amber"];
  }

  if (s < 90 || d < 60) {
    return ["Below usual adult range", "amber"];
  }

  return ["Within usual adult range", "green"];
}

// Format date and time
function dateText(t) {
  if (!t) return "Saving time…";

  const d = t.toDate ? t.toDate() : new Date(t);

  return d.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

// Escape HTML
function esc(x) {
  return String(x ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

// Find the owner's profile for a viewer
async function ownerFor(uid) {
  const shared = await getDocs(
    collection(db, "users", uid, "sharedWithMe")
  );

  if (shared.size > 1) {
    throw Error("This version supports one shared profile per viewer account.");
  }

  if (!shared.empty) {
    return shared.docs[0].id;
  }

  const own = await getDoc(doc(db, "users", uid));

  if (own.exists()) {
    return uid;
  }

  throw Error("No shared BP profile found.");
}

// Draw readings, history and chart
function draw(snap) {
  records = snap.docs
    .map(x => ({ id: x.id, ...x.data() }))
    .sort((a, b) =>
      (b.createdAt?.toMillis?.() || 0) -
      (a.createdAt?.toMillis?.() || 0)
    );

  const r = records[0];

  $("sys-now").textContent = r?.systolic ?? "—";
  $("dia-now").textContent = r?.diastolic ?? "—";
  $("pulse-now").textContent = r?.pulse ?? "—";

  if (r) {
    const c = category(r.systolic, r.diastolic);

    $("status").className = "status " + c[1];

    // FIXED: the original string was split across two lines.
    $("status").textContent =
      c[0] + ". A reading category is not a diagnosis.";
  } else {
    $("status").className = "status";
    $("status").textContent =
      "No reading yet. Add your first reading below.";
  }

  // Reading history
  $("history").innerHTML = records.length
    ? records.map(r => {
        const c = category(r.systolic, r.diastolic);

        return `
          <div class="history-row">
            <div>
              <b>${r.systolic}/${r.diastolic} mmHg</b>
              ${r.pulse ? ` · ${r.pulse} BPM` : ""}
              <small>
                ${dateText(r.createdAt)}
                ${r.note ? " · " + esc(r.note) : ""}
              </small>
            </div>

            <span class="tag">
              ${
                c[1] === "green"
                  ? "Usual range"
                  : c[1] === "amber"
                    ? "Review"
                    : "High"
              }
            </span>
          </div>
        `;
      }).join("")
    : "No readings yet.";

  // Recent readings chart
  const recent = records.slice(0, 7).reverse();

  $("trend").innerHTML = recent.length
    ? recent.map(r => `
        <div class="trend-col">
          <div class="trend-bars">
            <i class="bar s"
              style="height:${Math.max(5, r.systolic / 2)}px">
            </i>

            <i class="bar d"
              style="height:${Math.max(5, r.diastolic / 2)}px">
            </i>
          </div>

          ${r.systolic}/${r.diastolic}
          <br>

          ${
            r.createdAt?.toDate?.().toLocaleDateString([], {
              day: "numeric",
              month: "short"
            }) || ""
          }
        </div>
      `).join("")
    : "Your chart will appear here after you add readings.";
}

// Open the application after login
async function openApp(u) {
  user = u;

  $("auth").hidden = true;
  $("app").hidden = false;
  $("logout").hidden = false;
  $("uid").textContent = u.uid;

  try {
    ownerId = await ownerFor(u.uid);
    isOwner = ownerId === u.uid;

    const prof = await getDoc(doc(db, "users", ownerId));

    const name = prof.data()?.displayName || "Amar";

    $("greeting").textContent = `Hii! ${name} 👋`;

    $("sharing").hidden = !isOwner;

    if (stopRead) stopRead();

    stopRead = onSnapshot(
      query(
        collection(db, "users", ownerId, "readings"),
        orderBy("createdAt", "desc")
      ),
      draw,
      err
    );

    if (stopMembers) stopMembers();

    if (isOwner) {
      stopMembers = onSnapshot(
        collection(db, "users", ownerId, "members"),
        snap => {
          $("members").innerHTML = snap.docs.map(x => `
            <div class="history-row">
              <span>${esc(x.id)}</span>
              <button class="secondary revoke"
                data-id="${esc(x.id)}">
                Remove
              </button>
            </div>
          `).join("");

          document.querySelectorAll(".revoke").forEach(b => {
            b.onclick = () => removeViewer(b.dataset.id);
          });
        },
        err
      );
    } else {
      $("members").innerHTML = "Read-only access enabled.";
    }

  } catch (e) {
    err(e);
    await signOut(auth);
  }
}

// Remove viewer access
async function removeViewer(uid) {
  if (!confirm("Remove this person's access?")) return;

  try {
    await deleteDoc(
      doc(db, "users", uid, "sharedWithMe", ownerId)
    );

    await deleteDoc(
      doc(db, "users", ownerId, "members", uid)
    );

    say("Access removed.");
  } catch (e) {
    err(e);
  }
}

// Login tab
$("login-tab").onclick = () => {
  mode = "login";

  $("login-tab").classList.add("active");
  $("signup-tab").classList.remove("active");

  $("auth-submit").textContent = "Sign in";
};

// Create account tab
$("signup-tab").onclick = () => {
  mode = "signup";

  $("signup-tab").classList.add("active");
  $("login-tab").classList.remove("active");

  $("auth-submit").textContent = "Create account";
};

// Login and registration
$("auth-form").onsubmit = async e => {
  e.preventDefault();

  try {
    const email = $("email").value.trim();
    const password = $("password").value;

    if (mode === "signup") {
      const c = await createUserWithEmailAndPassword(
        auth,
        email,
        password
      );

      await setDoc(doc(db, "users", c.user.uid), {
        email,
        displayName: "Amar",
        createdAt: serverTimestamp()
      });

    } else {
      await signInWithEmailAndPassword(
        auth,
        email,
        password
      );
    }

  } catch (e) {
    err(e);
  }
};

// Save BP reading
$("reading-form").onsubmit = async e => {
  e.preventDefault();

  if (!isOwner) {
    return say("Only Amar can add readings.");
  }

  const s = Number($("systolic").value);
  const d = Number($("diastolic").value);

  const p = $("pulse").value.trim()
    ? Number($("pulse").value)
    : null;

  if (!Number.isInteger(s) || s < 50 || s > 300) {
    return say("Enter systolic from 50 to 300.");
  }

  if (
    !Number.isInteger(d) ||
    d < 30 ||
    d > 200 ||
    d >= s
  ) {
    return say(
      "Check the diastolic value; it must be 30–200 and lower than systolic."
    );
  }

  if (
    p !== null &&
    (!Number.isInteger(p) || p < 30 || p > 220)
  ) {
    return say("Enter a pulse from 30 to 220.");
  }

  const b = $("save");

  b.disabled = true;
  b.textContent = "Saving…";

  try {
    await addDoc(
      collection(db, "users", ownerId, "readings"),
      {
        systolic: s,
        diastolic: d,
        pulse: p,
        note: $("note").value.trim(),
        createdAt: serverTimestamp(),
        createdBy: user.uid
      }
    );

    $("reading-form").reset();
    say("Reading saved.");

  } catch (e) {
    err(e);

  } finally {
    b.disabled = false;
    b.textContent = "SAVE MY BP";
  }
};

// Share access with viewer
$("share-form").onsubmit = async e => {
  e.preventDefault();

  const uid = $("viewer").value.trim();

  if (!isOwner) return;

  if (uid === user.uid) {
    return say("You cannot share with yourself.");
  }

  try {
    const v = await getDoc(doc(db, "users", uid));

    if (!v.exists()) {
      return say("Ask the person to create an account first.");
    }

    await setDoc(
      doc(db, "users", ownerId, "members", uid),
      { createdAt: serverTimestamp() }
    );

    await setDoc(
      doc(db, "users", uid, "sharedWithMe", ownerId),
      { createdAt: serverTimestamp() }
    );

    $("share-form").reset();
    say("View access granted.");

  } catch (e) {
    err(e);
  }
};

// Copy user ID
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(user.uid);
    say("UID copied.");
  } catch {
    say("Select and copy your UID.");
  }
};

// Export CSV
$("csv").onclick = () => {
  if (!records.length) {
    return say("No readings to export.");
  }

  const rows = [
    ["Date/time", "Systolic", "Diastolic", "Pulse", "Note"],
    ...records.map(r => [
      dateText(r.createdAt),
      r.systolic,
      r.diastolic,
      r.pulse ?? "",
      r.note ?? ""
    ])
  ];

  const csv = rows.map(row =>
    row.map(v =>
      `"${String(v).replace(/"/g, '""')}"`
    ).join(",")
  ).join("\r\n");

  const a = document.createElement("a");

  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv" })
  );

  a.href = url;
  a.download = "amar-bp-history.csv";
  a.click();

  URL.revokeObjectURL(url);
};

// Print / save as PDF
$("pdf").onclick = () => {
  if (!records.length) {
    return say("No readings to print.");
  }

  const w = window.open("", "_blank");

  if (!w) {
    return say("Allow pop-ups to print the report.");
  }

  const rows = records.map(r => `
    <tr>
      <td>${esc(dateText(r.createdAt))}</td>
      <td>${r.systolic}</td>
      <td>${r.diastolic}</td>
      <td>${r.pulse ?? "—"}</td>
      <td>${esc(r.note || "")}</td>
    </tr>
  `).join("");

  w.document.write(`
    <title>Amar BP Report</title>
    <h1>Amar BP Tracker</h1>

    <table border="1" cellpadding="8">
      <tr>
        <th>Date & time</th>
        <th>Systolic</th>
        <th>Diastolic</th>
        <th>Pulse</th>
        <th>Note</th>
      </tr>

      ${rows}
    </table>

    <p>Tracking record only; not a diagnosis.</p>

    <script>
      onload = () => print()
    <\/script>
  `);

  w.document.close();
};

// Logout
$("logout").onclick = async () => {
  if (stopRead) stopRead();
  if (stopMembers) stopMembers();

  await signOut(auth);
};

// Register service worker
if ("serviceWorker" in navigator) {
  addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(console.warn);
  });
}

// Initialize Firebase
try {
  if (firebaseConfig.apiKey === "PASTE_API_KEY") {
    throw Error("Firebase setup is required. Follow SETUP.md.");
  }

  const app = initializeApp(firebaseConfig);

  auth = getAuth(app);
  db = getFirestore(app);

  onAuthStateChanged(auth, u => {
    if (u) {
      openApp(u);
    } else {
      $("auth").hidden = false;
      $("app").hidden = true;
      $("logout").hidden = true;
    }
  });

} catch (e) {
  console.error(e);
  say(e.message);
  $("auth-submit").disabled = true;
}
