const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const requiredFiles = [
  "index.html",
  "src/main.jsx",
  "src/App.jsx",
  "src/styles.css",
  "samples/scholarship-students.csv"
];

const missing = requiredFiles.filter((file) => !fs.existsSync(path.join(root, file)));
if (missing.length) {
  console.error(`Missing required files:\n${missing.join("\n")}`);
  process.exit(1);
}

const app = fs.readFileSync(path.join(root, "src/App.jsx"), "utf8");
const markers = [
  "CSV Import",
  "PU Bursary",
  "COPCEF",
  "Area",
  "District",
  "Issue Letters",
  "Send SMS",
  "Send Email",
  "Logout",
  "RecipientPicker",
  "ActionCard",
  "CommunicationLog",
  "Migrate Scholarship Level",
  "Scholarship History"
];

const missingMarkers = markers.filter((marker) => !app.includes(marker));
if (missingMarkers.length) {
  console.error(`Missing system features:\n${missingMarkers.join("\n")}`);
  process.exit(1);
}

console.log("Scholarship secretary system check passed.");
