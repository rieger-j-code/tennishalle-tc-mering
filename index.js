const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = 3010;

// ====== Admin PIN (hier ändern) ======
const ADMIN_PIN = "4711";

// ====== einfache DB als JSON ======
const DATA_FILE = path.join(__dirname, "bookings.json");
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, "[]", "utf8");

function loadBookings() {
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}
function saveBookings(rows) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(rows, null, 2), "utf8");
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Frontend (StackBlitz Express Starter nutzt häufig /pages)
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "pages", "index.html")));

// Optional: Static assets (falls du später Bilder/CSS auslagerst)
app.use("/static", express.static(path.join(__dirname, "static")));

// Helpers
function startOfDay(ymd) {
  return new Date(ymd + "T00:00:00");
}
function endOfDay(ymd) {
  return new Date(ymd + "T23:59:59.999");
}

// ====== API: Buchungen pro Tag ======
app.get("/api/bookings", (req, res) => {
  const date = req.query.date; // YYYY-MM-DD
  if (!date) return res.status(400).json({ error: "Missing date" });

  const sDay = startOfDay(date);
  const eDay = endOfDay(date);

  const all = loadBookings();
  const bookings = all
    .filter((b) => {
      const s = new Date(b.start);
      return s >= sDay && s <= eDay;
    })
    .sort((a, b) => new Date(a.start) - new Date(b.start));

  res.json({ bookings });
});

// ====== API: Buchung erstellen ======
app.post("/api/bookings", (req, res) => {
  const { court, name, startAt, durationHours } = req.body;

  const courtNum = Number(court);
  const duration = Number(durationHours);
  const cleanName = String(name || "").trim();
  const parts = cleanName.split(/\s+/).filter(Boolean);

  if (!(courtNum === 1 || courtNum === 2)) {
    return res.status(400).json({ error: "Ungültiger Platz" });
  }
  if (parts.length < 2) {
    return res.status(400).json({ error: "Bitte Vor- und Nachnamen angeben" });
  }
  if (!Number.isInteger(duration) || duration < 1) {
    return res.status(400).json({ error: "Dauer muss mindestens 1h und ganzzahlig sein" });
  }

  const start = new Date(startAt);
  if (isNaN(start.getTime())) return res.status(400).json({ error: "Ungültige Startzeit" });

  // Startzeit nur :00 oder :30
  const mins = start.getMinutes();
  if (!(mins === 0 || mins === 30)) {
    return res.status(400).json({ error: "Startzeit muss :00 oder :30 sein" });
  }

  // Zeitfenster 07:00 bis 24:00 (Ende darf 24:00 sein)
  const startMinutes = start.getHours() * 60 + start.getMinutes();
  if (startMinutes < 7 * 60) {
    return res.status(400).json({ error: "Zu früh (ab 07:00)" });
  }

  const end = new Date(start);
  end.setHours(end.getHours() + duration);

  const latestEnd = new Date(start);
  latestEnd.setHours(24, 0, 0, 0);
  if (end > latestEnd) {
    return res.status(400).json({ error: "Zu spät (bis 24:00)" });
  }

  // Overlap check (same court): existing.start < newEnd AND existing.end > newStart
  const rows = loadBookings();
  const overlap = rows.find((b) => {
    if (b.court !== courtNum) return false;
    const bs = new Date(b.start);
    const be = new Date(b.end);
    return bs < end && be > start;
  });

  if (overlap) return res.status(409).json({ error: "Zeit ist bereits belegt" });

  const booking = {
    id: Date.now().toString(),
    court: courtNum,
    name: cleanName,
    start: start.toISOString(),
    end: end.toISOString(),
    createdAt: new Date().toISOString(),
  };

  rows.push(booking);
  saveBookings(rows);

  res.json({ booking });
});

// ====== API: Löschen (Admin-PIN) ======
app.post("/api/delete", (req, res) => {
  const { id, pin } = req.body;

  if (String(pin || "") !== ADMIN_PIN) {
    return res.status(401).json({ error: "Falscher PIN" });
  }

  let rows = loadBookings();
  const before = rows.length;
  rows = rows.filter((b) => b.id !== String(id));
  saveBookings(rows);

  res.json({ success: true, deleted: before - rows.length });
});

app.listen(PORT, () => console.log("Server läuft auf Port", PORT));
