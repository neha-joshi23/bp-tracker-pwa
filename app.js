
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

// Toast messages
function say(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");

  clearTimeout(say.timer);

  say.timer = setTimeout(() => {
    $("toast").classList.remove("show");
  }, 3000);
}

// Error messages
function err(e) {
  console.error(e);

  const messages = {
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/email-already-in-use": "This email already has an account.",
    "auth/weak-password": "Use at least 8 characters.",
    "auth/unauthorized-domain": "This website is not authorised in Firebase.",
    "permission-denied": "Access denied. Check sharing permissions."
  };

  say(messages[e.code] || e.message || "Something went wrong.");
}

// BP category (informational only)
function category(s, d) {
  if (s >= 180 || d >= 120) {
    return ["Very high reading — repeat and seek urgent guidance", "red"];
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

// Find owner profile for a viewer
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

// Draw dashboard and history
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

  if (r) {
    const c = category(r.systolic, r.diastolic);

    $("status").className = "status " + c[1];
    $("status").textContent =
      c[0] + ". This category is informational, not a diagnosis.";

    $("last-updated").textContent =
      "Last recorded: " + dateText(r.createdAt);
  } else {
    $("status").className = "status";
    $("status").textContent =
      "No reading yet. Add your first reading below.";

    $("last-updated").textContent = "No reading recorded yet";
  }

  // History list
  $("history").innerHTML = records.length
    ? records.map(r => {
        const c = category(r.systolic, r.diastolic);

        const tag = c[1] === "green"
          ? "Usual range"
          : c[1] === "amber"
            ? "Review"
            : "High";

        return `
          <div class="history-row">
            <div>
              <b>${r.systolic}/${r.diastolic} <small>mmHg</small></b>
              <small>
                ${dateText(r.createdAt)}
                ${r.note ? " · " + esc(r.note) : ""}
              </small>
            </div>
            <span class="tag">${tag}</span>
          </div>
        `;
      }).join("")
    : "No readings yet. Your saved readings will appear here.";

  // Trend chart: last 7 readings
  const recent = records.slice(0, 7).reverse();

  $("trend").innerHTML = recent.length
    ? recent.map(r => `
        <div class="trend-col">
          <div class="trend-bars">
            <i class="bar s"
              style="height:${Math.max(5, Math.min(70, r.systolic / 2))}px">
            </i>
            <i class="bar d"
              style="height:${Math.max(5, Math.min(70, r.diastolic / 2))}px">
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

// Open app after authentication
async function openApp(u) {
  user = u;

  $("auth").hidden = true;
  $("app").hidden = false;
  $("logout").hidden = false;
  $("uid").textContent = u.uid;


try {
  ownerId = await ownerFor(u.uid);
  isOwner = ownerId === u.uid;

  // Show or hide owner-only sections safely
  const readingSection = $("reading-section");
  const sharingSection = $("sharing");

  if (readingSection) {
    readingSection.hidden = !isOwner;
  }

  if (sharingSection) {
    sharingSection.hidden = !isOwner;
  }

  const prof = await getDoc(doc(db, "users", ownerId));
  const name = prof.data()?.displayName || "Amar";

  $("greeting").textContent = `Hello, ${name}! 👋`;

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
            <button type="button" class="secondary-btn revoke"
              data-id="${esc(x.id)}">
              Remove access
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
    $("members").textContent = "Read-only access is enabled.";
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

// Signup tab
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
      await signInWithEmailAndPassword(auth, email, password);
    }

  } catch (e) {
    err(e);
  }
};

// Save BP reading — no pulse field
$("reading-form").onsubmit = async e => {
  e.preventDefault();

  if (!isOwner) {
    return say("Only the account owner can add readings.");
  }

  const s = Number($("systolic").value);
  const d = Number($("diastolic").value);

  if (!Number.isInteger(s) || s < 50 || s > 300) {
    return say("Enter a systolic value between 50 and 300.");
  }

  if (!Number.isInteger(d) || d < 30 || d > 200 || d >= s) {
    return say("Check the diastolic value. It must be 30–200 and lower than systolic.");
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
        note: $("note").value.trim(),
        createdAt: serverTimestamp(),
        createdBy: user.uid
      }
    );

    $("reading-form").reset();
    say("Your reading has been saved.");

  } catch (e) {
    err(e);

  } finally {
    b.disabled = false;
    b.innerHTML = 'Save reading <span>→</span>';
  }
};


// Share access with viewer
$("share-form").onsubmit = async e => {
  e.preventDefault();

  const uid = $("viewer").value.trim();

  if (!isOwner) return;

  if (!uid || uid === user.uid) {
    return say("Enter a valid UID belonging to another account.");
  }

  try {
    // First grant membership on the owner's profile.
    await setDoc(
      doc(db, "users", ownerId, "members", uid),
      { createdAt: serverTimestamp() }
    );

    // Then register the owner's profile in the viewer's account.
    await setDoc(
      doc(db, "users", uid, "sharedWithMe", ownerId),
      { createdAt: serverTimestamp() }
    );

    $("share-form").reset();
    say("Read-only access granted successfully.");

  } catch (e) {
    console.error("Sharing error:", e);
    err(e);
  }
};


// Copy account UID
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(user.uid);
    say("Account UID copied.");
  } catch {
    say("Select and copy your account UID.");
  }
};

// Export CSV without pulse
$("csv").onclick = () => {
  if (!records.length) {
    return say("No readings to export.");
  }

  const rows = [
    ["Date/time", "Systolic", "Diastolic", "Note"],
    ...records.map(r => [
      dateText(r.createdAt),
      r.systolic,
      r.diastolic,
      r.note ?? ""
    ])
  ];

  const csv = rows.map(row =>
    row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")
  ).join("\r\n");

  const a = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8;" })
  );

  a.href = url;
  a.download = "bp-history.csv";
  a.click();

  URL.revokeObjectURL(url);
};

// Print / save PDF without pulse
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
      <td>${esc(r.note || "")}</td>
    </tr>
  `).join("");

  w.document.write(`
    <!doctype html>
    <html>
    <head>
      <title>BP History Report</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 25px; color: #193c39; }
        h1 { color: #087f75; }
        table { width: 100%; border-collapse: collapse; margin-top: 20px; }
        th, td { border: 1px solid #ddd; padding: 10px; text-align: left; }
        th { background: #e5f4ef; }
      </style>
    </head>
    <body>
      <h1>BP Tracker — Reading History</h1>
      <p>Personal blood pressure tracking record.</p>
      <table>
        <tr>
          <th>Date & time</th>
          <th>Systolic</th>
          <th>Diastolic</th>
          <th>Note</th>
        </tr>
        ${rows}
      </table>
      <p>Tracking record only; not a medical diagnosis.</p>
      <script>window.onload = () => window.print();<\/script>
    </body>
    </html>
  `);

  w.document.close();
};

// Logout
$("logout").onclick = async () => {
  if (stopRead) stopRead();
  if (stopMembers) stopMembers();

  await signOut(auth);
};

// Service worker
if ("serviceWorker" in navigator) {
  addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(console.warn);
  });
}

// Firebase initialization
try {
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey === "PASTE_API_KEY") {
    throw Error("Firebase setup is required. Check firebase-config.js.");
  }

  const app = initializeApp(firebaseConfig);

  auth = getAuth(app);
  db = getFirestore(app);

  onAuthStateChanged(auth, u => {
    if (u) {
      openApp(u);
    } else {
      if (stopRead) stopRead();
      if (stopMembers) stopMembers();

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
